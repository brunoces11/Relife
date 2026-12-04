"""Operações do grafo executadas integralmente na thread proprietária do Relate."""

import json
import re
import secrets
import string
import unicodedata
from datetime import datetime, timezone
from uuid import uuid4

from backend.contracts import (AgeChange, Attachment, IdentifyPerson,
                               InitialSubmission, Location, Operator, Person, Record,
                               Submission, Supply, SupplyInput, identify_person)


class DomainError(Exception):
    def __init__(self, code, status):
        self.code, self.status = code, status
        super().__init__(code)


def _props(model):
    """Propriedades escalares consultáveis; coleções de domínio ficam codificadas no nó."""
    result = {}

    def visit(prefix, value):
        if isinstance(value, dict):
            for key, child in value.items():
                visit(f"{prefix}__{key}" if prefix else key, child)
        elif isinstance(value, list):
            result[prefix] = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        elif value is not None:
            result[prefix] = value

    visit("", model.model_dump(mode="json"))
    return result


def _model(model_type, props):
    data = {}
    for key, value in props.items():
        parts = key.split("__")
        target = data
        for part in parts[:-1]:
            target = target.setdefault(part, {})
        if parts[-1] in ("characteristics", "age_history", "corrections"):
            value = json.loads(value)
        target[parts[-1]] = value
    return model_type.model_validate(data)


def _create(conn, label, props):
    # Labels vêm apenas dos literais internos abaixo; valores são parametrizados.
    conn.execute(f"CREATE (n:{label}) SET n += $props", {"props": props}).consume()


def _get(conn, label, identifier):
    rows = conn.execute(f"MATCH (n:{label} {{id: $id}}) RETURN properties(n) AS props",
                        {"id": str(identifier)}).data()
    if not rows:
        raise DomainError("not_found", 404)
    if len(rows) != 1:
        raise RuntimeError("Identificador duplicado no grafo")
    return rows[0]["props"]


def _link(conn, left_label, left_id, relationship, right_label, right_id):
    conn.execute(f"MATCH (a:{left_label} {{id: $left}}), (b:{right_label} {{id: $right}}) "
                 f"CREATE (a)-[:{relationship}]->(b)",
                 {"left": str(left_id), "right": str(right_id)}).consume()


def _transaction(conn, operation):
    conn.autocommit = False
    try:
        result = operation()
        conn.commit()
    except BaseException:
        try:
            conn.rollback()
        except BaseException:
            # Nunca habilitar autocommit após rollback falho: isso pode confirmar
            # uma transação ainda aberta. Fechar impede reutilizar a conexão.
            conn.close()
            raise
        conn.autocommit = True
        raise
    conn.autocommit = True
    return result


def create_operator(conn, request):
    def work():
        letters = re.sub(r"[^A-Z]", "", unicodedata.normalize("NFKD", request.declared_name).encode("ascii", "ignore").decode().upper())
        for attempt in range(1000):
            prefix = letters[:5] if attempt == 0 else letters[:min(3 if attempt < 30 else 1, len(letters))]
            code = prefix + "".join(secrets.choice(string.ascii_uppercase) for _ in range(5 - len(prefix)))
            rows = conn.execute("MATCH (n:Operator {code: $code}) RETURN n.id AS id", {"code": code}).data()
            if not rows:
                operator = Operator(id=uuid4(), code=code, **request.model_dump(), created_at=datetime.now(timezone.utc))
                _create(conn, "Operator", {**_props(operator), "next_sequence": 1})
                return operator
        raise DomainError("operator_code_unavailable", 503)
    return _transaction(conn, work)


def list_operators(conn):
    rows = conn.execute("MATCH (n:Operator) RETURN properties(n) AS props").data()
    result = []
    for row in rows:
        props = dict(row["props"])
        props.pop("next_sequence", None)
        result.append(_model(Operator, props))
    return sorted(result, key=lambda item: (item.declared_name.casefold(), item.code))


def _operator(conn, identifier):
    data = _get(conn, "Operator", identifier)
    next_sequence = data.pop("next_sequence")
    return _model(Operator, data), next_sequence


def _existing_submission(conn, key, fingerprint, allow_pending=False):
    rows = conn.execute("MATCH (s:Submission {idempotency_key: $key}) RETURN properties(s) AS props",
                        {"key": key}).data()
    if not rows:
        return None
    if len(rows) != 1:
        raise RuntimeError("Chave de envio duplicada no grafo")
    data = rows[0]["props"]
    if data.pop("fingerprint") != fingerprint:
        raise DomainError("idempotency_conflict", 409)
    data.pop("idempotency_key")
    submission = _model(Submission, data)
    if submission.status != "completed" and not (allow_pending and submission.status == "pending"):
        raise DomainError("submission_in_progress" if submission.status == "pending" else "submission_failed", 409)
    return submission


def _record(conn, submission, record_input, corrects_record_id=None):
    location_id = None
    if record_input.location:
        location = Location(id=uuid4(), **record_input.location.model_dump())
        _create(conn, "Location", _props(location))
        location_id = location.id
    record = Record(id=submission.record_id, person_id=submission.person_id,
                    operator_id=submission.operator_id, submission_id=submission.id,
                    received_at=submission.received_at, location_id=location_id,
                    corrects_record_id=corrects_record_id,
                    **record_input.model_dump(exclude={"location"}))
    _create(conn, "Record", _props(record))
    _link(conn, "Person", record.person_id, "HAS_RECORD", "Record", record.id)
    _link(conn, "Operator", record.operator_id, "AUTHORED", "Record", record.id)
    _link(conn, "Submission", submission.id, "CONTAINS", "Record", record.id)
    if location_id:
        _link(conn, "Record", record.id, "AT_LOCATION", "Location", location_id)
    if corrects_record_id:
        _link(conn, "Record", record.id, "CORRECTS", "Record", corrects_record_id)


def create_submission(conn, payload, key, fingerprint, person_id=None, attachments=()):
    def work():
        previous = _existing_submission(conn, key, fingerprint, allow_pending=bool(attachments))
        if previous:
            return previous
        operator, sequence = _operator(conn, payload.operator_id)
        if person_id is None:
            if not isinstance(payload, InitialSubmission):
                raise DomainError("invalid_submission", 422)
            person = Person(id=uuid4(), code=f"{operator.code}-{sequence:03d}",
                            operator_id=operator.id, sequence=sequence, initial=payload.person,
                            current_age=payload.person.age)
            _create(conn, "Person", _props(person))
            _link(conn, "Operator", operator.id, "REGISTERED", "Person", person.id)
            conn.execute("MATCH (o:Operator {id: $id}) SET o.next_sequence = $next",
                         {"id": str(operator.id), "next": sequence + 1}).consume()
        else:
            person = _model(Person, _get(conn, "Person", person_id))
            if payload.corrects_record_id:
                original = _model(Record, _get(conn, "Record", payload.corrects_record_id))
                if original.person_id != person.id:
                    raise DomainError("not_found", 404)
        submission = Submission(id=uuid4(), operator_id=operator.id, person_id=person.id,
                                record_id=uuid4(), received_at=datetime.now(timezone.utc),
                                status="pending" if attachments else "completed")
        _create(conn, "Submission", {**_props(submission), "idempotency_key": key, "fingerprint": fingerprint})
        _record(conn, submission, payload.record, getattr(payload, "corrects_record_id", None))
        rows = conn.execute("MATCH (p:Person {id: $id})-[:HAS_ATTACHMENT]->(a:Attachment) "
                            "RETURN a.stored_name AS name", {"id": str(person.id)}).data() if attachments else []
        sequences = []
        for row in rows:
            match = re.fullmatch(re.escape(person.code) + r"_([1-9][0-9]*)\.[a-z0-9]+", row["name"])
            if not match:
                raise RuntimeError("Nome de anexo inconsistente no grafo")
            sequences.append(int(match.group(1)))
        next_sequence = max(sequences, default=0) + 1
        for sequence, part in enumerate(attachments, next_sequence):
            attachment = Attachment(id=part["id"], submission_id=submission.id,
                                    person_id=person.id, record_id=submission.record_id,
                                    original_name=part["original_name"],
                                    stored_name=f'{person.code}_{sequence}{part["extension"]}',
                                    content_type=part["content_type"], size=part["size"],
                                    sha256=part["sha256"], status="pending")
            _create(conn, "Attachment", _props(attachment))
            _link(conn, "Submission", submission.id, "CONTAINS", "Attachment", attachment.id)
            _link(conn, "Person", person.id, "HAS_ATTACHMENT", "Attachment", attachment.id)
            _link(conn, "Record", submission.record_id, "HAS_ATTACHMENT", "Attachment", attachment.id)
        return submission
    return _transaction(conn, work)


def submission_attachments(conn, submission_id):
    rows = conn.execute("MATCH (s:Submission {id: $id})-[:CONTAINS]->(a:Attachment) "
                        "RETURN properties(a) AS props", {"id": str(submission_id)}).data()
    return [_model(Attachment, row["props"]) for row in rows]


def pending_submissions(conn):
    rows = conn.execute("MATCH (s:Submission {status: 'pending'}) RETURN properties(s) AS props").data()
    result = []
    for row in rows:
        data = row["props"]
        data.pop("idempotency_key")
        data.pop("fingerprint")
        result.append(_model(Submission, data))
    return result


def set_submission_status(conn, submission_id, status):
    def work():
        conn.execute("MATCH (s:Submission {id: $id}) SET s.status = $status",
                     {"id": str(submission_id), "status": status}).consume()
        conn.execute("MATCH (s:Submission {id: $id})-[:CONTAINS]->(a:Attachment) SET a.status = $status",
                     {"id": str(submission_id), "status": status}).consume()
    _transaction(conn, work)


def get_attachment(conn, attachment_id):
    return _model(Attachment, _get(conn, "Attachment", attachment_id))


def person_attachments(conn, person_id):
    _get(conn, "Person", person_id)
    rows = conn.execute("MATCH (p:Person {id: $id})-[:HAS_ATTACHMENT]->(a:Attachment) "
                        "RETURN properties(a) AS props", {"id": str(person_id)}).data()
    return [_model(Attachment, row["props"]) for row in rows]


def completed_attachments(conn):
    rows = conn.execute("MATCH (a:Attachment {status: 'completed'}) RETURN properties(a) AS props").data()
    return [_model(Attachment, row["props"]) for row in rows]


def list_people(conn):
    rows = conn.execute("MATCH (p:Person) RETURN properties(p) AS props").data()
    return [_model(Person, row["props"]) for row in rows]


def graph_projection(conn):
    """Projeção limitada das relações persistidas, sem armazenar uma cópia do grafo."""
    row_limit, edge_limit = 100, 600
    rows = conn.execute(
        "MATCH (p:Person) OPTIONAL MATCH (p)-[:HAS_RECORD]->(r:Record) "
        "OPTIONAL MATCH (r)-[:AT_LOCATION]->(l:Location) "
        "RETURN properties(p) AS person, properties(r) AS record, properties(l) AS location "
        "ORDER BY p.code, p.id, r.id LIMIT $limit", {"limit": row_limit + 1}).data()
    truncated = len(rows) > row_limit
    nodes, edges = {}, []
    record_ids = []
    for row in rows[:row_limit]:
        person = _model(Person, row["person"])
        person_id = str(person.id)
        nodes[person_id] = {"id": person_id, "type": "person", "label": person.reference,
                            "details": {"Código": person.code, "Referência": person.reference,
                                        "Revisão": person.revision}}
        if row["record"] is None:
            continue
        record = _model(Record, row["record"])
        record_id = str(record.id)
        record_ids.append(record_id)
        nodes[record_id] = {"id": record_id, "type": "record", "label": record.content,
                            "details": {"Relato": record.content, "Ocorreu": record.occurred_at,
                                        "Precisão": record.time_precision, "Recebido": record.received_at,
                                        "Contexto do local": record.location_context,
                                        "Fonte": record.source.model_dump(mode="json") if record.source else None}}
        edges.append({"id": f"HAS_RECORD:{person_id}:{record_id}", "source": person_id,
                      "target": record_id, "type": "HAS_RECORD"})
        if row["location"] is not None:
            location = _model(Location, row["location"])
            location_id = str(location.id)
            nodes[location_id] = {"id": location_id, "type": "location", "label": location.description,
                                  "details": {"Local": location.description}}
            edges.append({"id": f"AT_LOCATION:{record_id}:{location_id}", "source": record_id,
                          "target": location_id, "type": "AT_LOCATION"})
    person_ids = [identifier for identifier, node in nodes.items() if node["type"] == "person"]
    for target_label, relationship, ids in (("Person", "REGISTERED", person_ids),
                                            ("Record", "AUTHORED", record_ids)):
        if not ids:
            continue
        relationships = conn.execute(
            f"MATCH (o:Operator)-[:{relationship}]->(target:{target_label}) "
            "WHERE target.id IN $ids RETURN properties(o) AS operator, target.id AS target "
            "ORDER BY o.id, target.id LIMIT $limit",
            {"ids": ids, "limit": edge_limit - len(edges) + 1}).data()
        if len(relationships) > edge_limit - len(edges):
            truncated = True
        for row in relationships[:edge_limit - len(edges)]:
            operator_data = dict(row["operator"])
            operator_data.pop("next_sequence", None)
            operator = _model(Operator, operator_data)
            operator_id = str(operator.id)
            nodes[operator_id] = {"id": operator_id, "type": "operator", "label": operator.declared_name,
                                  "details": {"Código": operator.code, "Nome": operator.declared_name}}
            edges.append({"id": f"{relationship}:{operator_id}:{row['target']}", "source": operator_id,
                          "target": row["target"], "type": relationship})
    if record_ids:
        corrections = conn.execute(
            "MATCH (a:Record)-[:CORRECTS]->(b:Record) "
            "WHERE a.id IN $ids AND b.id IN $ids RETURN a.id AS source, b.id AS target "
            "ORDER BY source, target LIMIT $limit",
            {"ids": record_ids, "limit": edge_limit - len(edges) + 1}).data()
        if len(corrections) > edge_limit - len(edges):
            truncated = True
        for row in corrections[:edge_limit - len(edges)]:
            edges.append({"id": f"CORRECTS:{row['source']}:{row['target']}",
                          "source": row["source"], "target": row["target"], "type": "CORRECTS"})
    return {"nodes": list(nodes.values()), "edges": edges, "truncated": truncated,
            "limits": {"records_or_people": row_limit, "nodes": row_limit * 5, "edges": edge_limit}}


def map_records(conn):
    """Retorna relatos georreferenciados, com vínculos e sem inferir localização atual."""
    limit = 500
    rows = conn.execute(
        "MATCH (p:Person)-[:HAS_RECORD]->(r:Record)-[:AT_LOCATION]->(l:Location) "
        "WHERE l.latitude IS NOT NULL AND l.longitude IS NOT NULL "
        "RETURN properties(p) AS person, properties(r) AS record, properties(l) AS location "
        "ORDER BY p.code, p.id, r.id LIMIT $limit", {"limit": limit + 1}).data()
    items = []
    for row in rows[:limit]:
        person, record, location = (_model(Person, row["person"]), _model(Record, row["record"]),
                                    _model(Location, row["location"]))
        items.append({"person_id": str(person.id), "reference": person.reference,
                      "record": record, "location": location})
    return {"items": items, "truncated": len(rows) > limit, "limit": limit}


def table_people(conn, query, identity, location, page, limit):
    """Filtra no servidor; a localização é um relato, não a posição atual."""
    people = sorted(list_people(conn), key=lambda person: (person.code, str(person.id)))
    locations = {item.id: item for item in list_locations(conn)}
    rows = conn.execute("MATCH (r:Record) RETURN properties(r) AS props").data()
    records_by_person = {}
    for row in rows:
        record = _model(Record, row["props"])
        records_by_person.setdefault(record.person_id, []).append(record)
    result = []
    for person in people:
        state = "identified_later" if person.identification else ("known" if person.initial.name else "unknown")
        if identity and state != identity:
            continue
        if query and query.casefold() not in person.reference.casefold():
            continue
        records = records_by_person.get(person.id, [])
        if location and not any(location.casefold() in locations[r.location_id].description.casefold()
                                for r in records if r.location_id in locations):
            continue
        located = [r for r in records if r.location_id in locations]
        latest = max(located, key=lambda r: (r.received_at, str(r.id))) if located else None
        result.append({"person": person, "identity": state, "location_record": latest,
                       "location": locations.get(latest.location_id) if latest else None})
    start = (page - 1) * limit
    return {"items": result[start:start + limit], "total": len(result), "page": page, "limit": limit}


def list_locations(conn):
    rows = conn.execute("MATCH (l:Location) RETURN properties(l) AS props").data()
    return [_model(Location, row["props"]) for row in rows]


def list_supplies(conn):
    rows = conn.execute("MATCH (s:Supply) RETURN properties(s) AS props").data()
    items = [_model(Supply, row["props"]) for row in rows]
    return sorted(items, key=lambda item: (item.created_at, str(item.id)), reverse=True)


def create_supply(conn, request: SupplyInput):
    def work():
        item = Supply(id=uuid4(), created_at=datetime.now(timezone.utc), **request.model_dump())
        _create(conn, "Supply", _props(item))
        return item
    return _transaction(conn, work)


def person_details(conn, person_id):
    person = _model(Person, _get(conn, "Person", person_id))
    rows = conn.execute("MATCH (p:Person {id: $id})-[:HAS_RECORD]->(r:Record) "
                        "RETURN properties(r) AS props", {"id": str(person_id)}).data()
    records = [_model(Record, row["props"]) for row in rows]
    rows = conn.execute("MATCH (p:Person {id: $id})-[:HAS_REVISION]->(r:PersonRevision) "
                        "RETURN properties(r) AS props", {"id": str(person_id)}).data()
    revisions = []
    for row in rows:
        props = row["props"]
        props.pop("revision_id")
        revisions.append(_model(Person, props))
    return {"person": person, "records": records, "previous_revisions": sorted(revisions, key=lambda p: p.revision)}


def update_person(conn, person_id, request):
    def work():
        old = _model(Person, _get(conn, "Person", person_id))
        if old.revision != request.expected_revision:
            raise DomainError("revision_conflict", 409)
        actor = request.identification.operator_id if isinstance(request, IdentifyPerson) else request.correction.operator_id
        _operator(conn, actor)
        if isinstance(request, IdentifyPerson):
            try:
                new = identify_person(old, request)
            except ValueError as exc:
                raise DomainError(str(exc), 409) from None
        else:
            correction = request.correction
            if correction.field == "name" and old.initial.name is None and old.identification is None:
                raise DomainError("identification_required", 409)
            data = old.model_dump()
            data["corrections"] = old.corrections + (correction,)
            data["revision"] = old.revision + 1
            if correction.field == "age" and correction.value != old.current_age:
                data["age_history"] = old.age_history + (AgeChange(previous=old.current_age, current=correction.value,
                    changed_at=correction.changed_at, source=correction.source, operator_id=correction.operator_id),)
                data["current_age"] = correction.value
            new = Person.model_validate(data)
        revision_id = str(uuid4())
        _create(conn, "PersonRevision", {**_props(old), "revision_id": revision_id})
        conn.execute("MATCH (p:Person {id: $id}), (r:PersonRevision {revision_id: $revision_id}) "
                     "CREATE (p)-[:HAS_REVISION]->(r)",
                     {"id": str(person_id), "revision_id": revision_id}).consume()
        conn.execute("MATCH (p:Person {id: $id}) SET p = $props",
                     {"id": str(person_id), "props": _props(new)}).consume()
        return new
    return _transaction(conn, work)
