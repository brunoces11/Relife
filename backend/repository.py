"""Operações do grafo executadas integralmente na thread proprietária do Relate."""

import hashlib
import json
import re
import secrets
import string
import unicodedata
from datetime import datetime, timezone
from uuid import uuid4

from backend.contracts import (Action, ActionDecision, ActionDecisionInput, ActionInput,
                               AgeChange, Attachment, IdentifyPerson,
                               InitialSubmission, Location, LocationInput, MapAnchorInput, Operator, Person,
                               Record, Situation, Submission, Supply, SupplyInput,
                               identify_person)


class DomainError(Exception):
    def __init__(self, code, status):
        self.code, self.status = code, status
        super().__init__(code)


SCHEMA_VERSION = 2
MAP_ANCHOR_SET = "BZR-B1-B2"
SITUATION_STARTS = {
    "CARE_STARTED": "CARE",
    "INTAKE_STARTED": "INTA",
    "HOMELESS_REPORTED": "HOME",
    "MISSING_REPORTED": "MISS",
}
SITUATION_CLOSURES = {
    "CARE_ENDED": "CARE_STARTED",
    "INTAKE_ENDED": "INTAKE_STARTED",
    "HOUSING_RESTORED": "HOMELESS_REPORTED",
    "DISCHARGED": "CARE_STARTED",
    "SEARCH_CLOSED": "MISSING_REPORTED",
}
RELATED_ACTION_RELATIONSHIPS = {
    "CARE_ENDED": "ENDS_CARE_FOR",
    "INTAKE_ENDED": "ENDS_INTAKE_FOR",
    "HOUSING_RESTORED": "RESTORES_HOUSING_FROM",
    "DISCHARGED": "DISCHARGES_FROM",
    "ARRIVED": "CONFIRMS_ARRIVAL_FOR",
    "SEARCH_CLOSED": "CLOSES_SEARCH_FOR",
}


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
        if parts[-1] in ("characteristics", "age_history", "corrections", "accompanied_by"):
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


def _location_from_props(props):
    data = dict(props)
    data.pop("catalog_key", None)
    return _model(Location, data)


def _location(conn, identifier):
    return _location_from_props(_get(conn, "Location", identifier))


def _link(conn, left_label, left_id, relationship, right_label, right_id):
    conn.execute(f"MATCH (a:{left_label} {{id: $left}}), (b:{right_label} {{id: $right}}) "
                 f"CREATE (a)-[:{relationship}]->(b)",
                 {"left": str(left_id), "right": str(right_id)}).consume()


def ensure_schema(conn):
    """Adds an explicit schema marker without converting or deleting legacy facts."""
    conn.autocommit = False
    try:
        rows = conn.execute(
            "MATCH (s:RelifeState {key: $key}) RETURN properties(s) AS props",
            {"key": "schema"},
        ).data()
        if len(rows) > 1:
            raise RuntimeError("Marcadores de esquema duplicados")
        if not rows:
            _create(conn, "RelifeState", {"key": "schema", "schema_version": 1, "revision": 0})
            version = 1
        else:
            version = rows[0]["props"].get("schema_version", 0)
        if not isinstance(version, int) or version > SCHEMA_VERSION:
            raise RuntimeError("Versão de esquema incompatível")
        while version < SCHEMA_VERSION:
            if version == 0:
                conn.execute(
                    "MATCH (s:RelifeState {key: $key}) SET s.schema_version = $version",
                    {"key": "schema", "version": 1},
                ).consume()
                version = 1
            elif version == 1:
                # Actions are additive; legacy records are never interpreted as actions.
                conn.execute(
                    "MATCH (s:RelifeState {key: $key}) SET s.schema_version = $version",
                    {"key": "schema", "version": version + 1},
                ).consume()
                version += 1
            else:
                raise RuntimeError("Migração de esquema indisponível")
        conn.commit()
    except BaseException:
        try:
            conn.rollback()
        except BaseException:
            conn.close()
            raise
        raise
    finally:
        if not getattr(conn, "closed", False):
            conn.autocommit = True


def _bump_revision(conn):
    rows = conn.execute(
        "MATCH (s:RelifeState {key: $key}) RETURN s.revision AS revision",
        {"key": "schema"},
    ).data()
    if len(rows) > 1:
        raise RuntimeError("Marcadores de revisão duplicados")
    if rows:
        conn.execute(
            "MATCH (s:RelifeState {key: $key}) SET s.revision = $revision",
            {"key": "schema", "revision": rows[0]["revision"] + 1},
        ).consume()


def data_revision(conn):
    rows = conn.execute(
        "MATCH (s:RelifeState {key: $key}) RETURN s.revision AS revision",
        {"key": "schema"},
    ).data()
    if len(rows) != 1:
        raise RuntimeError("Marcador de revisão indisponível")
    return rows[0]["revision"]


def _transaction(conn, operation):
    conn.autocommit = False
    try:
        result = operation()
        _bump_revision(conn)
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
    location_id = record_input.location_id
    if location_id is not None:
        if not _location(conn, location_id).is_catalog:
            raise DomainError("location_not_reusable", 422)
    if record_input.location:
        location = Location(id=uuid4(), is_catalog=False, **record_input.location.model_dump())
        _create(conn, "Location", _props(location))
        location_id = location.id
    record = Record(id=submission.record_id, person_id=submission.person_id,
                    operator_id=submission.operator_id, submission_id=submission.id,
                    received_at=submission.received_at, location_id=location_id,
                    corrects_record_id=corrects_record_id,
                    **record_input.model_dump(exclude={"location", "location_id"}))
    _create(conn, "Record", _props(record))
    _link(conn, "Person", record.person_id, "HAS_RECORD", "Record", record.id)
    _link(conn, "Operator", record.operator_id, "AUTHORED", "Record", record.id)
    _link(conn, "Submission", submission.id, "CONTAINS", "Record", record.id)
    if location_id:
        _link(conn, "Record", record.id, "AT_LOCATION", "Location", location_id)
    if corrects_record_id:
        _link(conn, "Record", record.id, "CORRECTS", "Record", corrects_record_id)
    return record


def _action(conn, identifier):
    props = dict(_get(conn, "Action", identifier))
    for key in ("idempotency_key", "fingerprint", "latest_decision_id"):
        props.pop(key, None)
    return _model(Action, props)


def _validate_action_references(conn, person_id, recorded_by, payload):
    person = _model(Person, _get(conn, "Person", person_id))
    _operator(conn, recorded_by)
    for operator_id in (payload.performed_by, *payload.accompanied_by):
        if operator_id is not None:
            _operator(conn, operator_id)
    for location_id in (payload.location_id, payload.origin_location_id, payload.destination_location_id):
        if location_id is not None:
            if not _location(conn, location_id).is_catalog:
                raise DomainError("location_not_reusable", 422)
    if payload.related_action_id is not None:
        related = _action(conn, payload.related_action_id)
        expected_type = SITUATION_CLOSURES.get(payload.type)
        if payload.type == "ARRIVED":
            expected_type = "TRANSFERRED"
        if related.person_id != person.id or related.type != expected_type:
            raise DomainError("related_action_invalid", 422)
        if payload.type == "ARRIVED" and related.destination_location_id != payload.location_id:
            raise DomainError("arrival_location_mismatch", 422)
        if payload.occurred_at and related.occurred_at and payload.occurred_at < related.occurred_at:
            raise DomainError("action_precedes_related_action", 422)
        existing_closures = conn.execute(
            "MATCH (a:Action {related_action_id: $id, confirmation: 'confirmed'}) "
            "RETURN a.id AS id LIMIT 1",
            {"id": str(related.id)},
        ).data()
        if existing_closures:
            raise DomainError("action_already_closed", 409)
    return person


def _create_action(conn, person_id, recorded_by, payload, record_id=None,
                   idempotency_key=None, fingerprint=None):
    if idempotency_key is not None:
        rows = conn.execute(
            "MATCH (a:Action {idempotency_key: $key}) RETURN properties(a) AS props",
            {"key": idempotency_key},
        ).data()
        if rows:
            if len(rows) != 1 or rows[0]["props"].get("fingerprint") != fingerprint:
                raise DomainError("idempotency_conflict", 409)
            return _action(conn, rows[0]["props"]["id"])

    _validate_action_references(conn, person_id, recorded_by, payload)
    action = Action(id=uuid4(), person_id=person_id, recorded_by=recorded_by,
                    received_at=datetime.now(timezone.utc), **payload.model_dump())
    props = _props(action)
    if idempotency_key is not None:
        props.update(idempotency_key=idempotency_key, fingerprint=fingerprint)
    _create(conn, "Action", props)
    _link(conn, "Action", action.id, "CONCERNS", "Person", person_id)
    _link(conn, "Operator", recorded_by, "RECORDED", "Action", action.id)
    if action.performed_by:
        _link(conn, "Operator", action.performed_by, "PERFORMED", "Action", action.id)
    for operator_id in action.accompanied_by:
        _link(conn, "Operator", operator_id, "ACCOMPANIED", "Action", action.id)
    for location_id, relationship in (
        (action.location_id, "AT_LOCATION"),
        (action.origin_location_id, "FROM_LOCATION"),
        (action.destination_location_id, "TO_LOCATION"),
    ):
        if location_id:
            _link(conn, "Action", action.id, relationship, "Location", location_id)
    if action.related_action_id:
        _link(conn, "Action", action.id, RELATED_ACTION_RELATIONSHIPS[action.type],
              "Action", action.related_action_id)
    if record_id is not None:
        _link(conn, "Action", action.id, "DESCRIBED_IN", "Record", record_id)
    return action


def _action_decisions(conn, action_id):
    rows = conn.execute(
        "MATCH (a:Action {id: $id})-[:HAS_DECISION]->(d:ActionDecision) "
        "RETURN properties(d) AS props ORDER BY d.revision",
        {"id": str(action_id)},
    ).data()
    return [_model(ActionDecision, row["props"]) for row in rows]


def action_details(conn, action_id):
    action = _action(conn, action_id)
    return {"action": action, "decisions": _action_decisions(conn, action_id)}


def actions_for_person(conn, person_id):
    _get(conn, "Person", person_id)
    rows = conn.execute(
        "MATCH (a:Action)-[:CONCERNS]->(p:Person {id: $id}) "
        "RETURN a.id AS id ORDER BY a.received_at, a.id",
        {"id": str(person_id)},
    ).data()
    return [action_details(conn, row["id"]) for row in rows]


def all_actions(conn):
    rows = conn.execute(
        "MATCH (a:Action) RETURN a.id AS id ORDER BY a.received_at, a.id"
    ).data()
    return [action_details(conn, row["id"]) for row in rows]


def create_location(conn, request: LocationInput):
    def work():
        key_data = {
            "description": unicodedata.normalize(
                "NFC", " ".join(request.description.casefold().split())
            ),
            "kind": request.kind, "operational_role": request.operational_role,
            "latitude": request.latitude, "longitude": request.longitude,
        }
        catalog_key = hashlib.sha256(json.dumps(
            key_data, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
        ).encode("utf-8")).hexdigest()
        rows = conn.execute(
            "MATCH (l:Location {catalog_key: $key}) RETURN properties(l) AS props",
            {"key": catalog_key},
        ).data()
        if len(rows) > 1:
            raise RuntimeError("Local reutilizável duplicado no grafo")
        if rows:
            return _location_from_props(rows[0]["props"]), False
        location = Location(id=uuid4(), is_catalog=True, **request.model_dump())
        _create(conn, "Location", {**_props(location), "catalog_key": catalog_key})
        return location, True
    return _transaction(conn, work)


def create_action(conn, person_id, operator_id, request: ActionInput, key, fingerprint):
    def work():
        return _create_action(conn, person_id, operator_id, request,
                              idempotency_key=key, fingerprint=fingerprint)
    return _transaction(conn, work)


def decide_action(conn, action_id, request: ActionDecisionInput):
    return _transaction(conn, lambda: _save_action_decision(conn, action_id, request))


def _save_action_decision(conn, action_id, request):
    props = _get(conn, "Action", action_id)
    current = _action(conn, action_id)
    if current.revision != request.expected_revision:
        raise DomainError("revision_conflict", 409)
    _operator(conn, request.operator_id)
    if current.related_action_id and request.status == "confirmed":
        competing = conn.execute(
            "MATCH (a:Action {related_action_id: $related, confirmation: 'confirmed'}) "
            "WHERE a.id <> $id RETURN a.id AS id LIMIT 1",
            {"related": str(current.related_action_id), "id": str(current.id)},
        ).data()
        if competing:
            raise DomainError("action_already_closed", 409)
    decision = ActionDecision(
        id=uuid4(), action_id=action_id, revision=current.revision + 1,
        status=request.status, reason=request.reason, source=request.source,
        operator_id=request.operator_id, decided_at=datetime.now(timezone.utc),
    )
    _create(conn, "ActionDecision", _props(decision))
    _link(conn, "Action", action_id, "HAS_DECISION", "ActionDecision", decision.id)
    _link(conn, "Operator", request.operator_id, "DECIDED", "ActionDecision", decision.id)
    latest_id = props.get("latest_decision_id")
    if latest_id:
        _link(conn, "ActionDecision", decision.id, "SUPERSEDES",
              "ActionDecision", latest_id)
    conn.execute(
        "MATCH (a:Action {id: $id}) "
        "SET a.confirmation = $status, a.revision = $revision, a.latest_decision_id = $decision",
        {"id": str(action_id), "status": decision.status,
         "revision": decision.revision, "decision": str(decision.id)},
    ).consume()
    return action_details(conn, action_id)


def situations_for_person(person, actions, records=()):
    active_actions = [item["action"] for item in actions]
    closures = {
        item.related_action_id
        for item in active_actions
        if item.confirmation == "confirmed" and item.related_action_id is not None
    }
    situations = []
    for action in active_actions:
        code = SITUATION_STARTS.get(action.type)
        if code and action.confirmation != "retracted" and action.id not in closures:
            situations.append(Situation(
                code=code, state=action.confirmation, action_id=action.id,
                occurred_at=action.occurred_at, received_at=action.received_at,
                source=action.source,
            ))
        if action.type == "DEATH_REPORTED" and action.confirmation != "retracted":
            situations.append(Situation(
                code="DECE", state=action.confirmation, action_id=action.id,
                occurred_at=action.occurred_at, received_at=action.received_at,
                source=action.source,
            ))
        if action.type == "DISCHARGED" and action.confirmation != "retracted":
            situations.append(Situation(
                code="DISC", state=action.confirmation, action_id=action.id,
                occurred_at=action.occurred_at, received_at=action.received_at,
                source=action.source,
            ))
    if person.initial.name is None and person.identification is None:
        original = min(records, key=lambda item: (item.received_at, str(item.id)), default=None)
        situations.append(Situation(
            code="UNID", state="unknown",
            received_at=original.received_at if original else None,
            source=original.source if original else None,
        ))
    # Acolhimento atual significa ausência de atendimento médico em andamento.
    # A precedência altera somente a projeção; ações, fontes e decisões são preservadas.
    if any(item.code == "CARE" for item in situations):
        situations = [item for item in situations if item.code != "INTA"]
    return sorted(situations, key=lambda item: (item.code, item.received_at or datetime.min.replace(tzinfo=timezone.utc)))


def create_submission(conn, payload, key, fingerprint, person_id=None, attachments=()):
    return _transaction(conn, lambda: _save_submission(conn, payload, key, fingerprint, person_id, attachments))


def create_submission_batch(conn, submissions):
    return _transaction(conn, lambda: [
        _save_submission(conn, payload, key, fingerprint, person_id, ())
        for payload, key, fingerprint, person_id in submissions
    ])


def _save_submission(conn, payload, key, fingerprint, person_id, attachments):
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
    record = _record(conn, submission, payload.record, getattr(payload, "corrects_record_id", None))
    if payload.action is not None:
        if payload.action.type == "IDENTIFIED":
            raise DomainError("use_person_identification", 422)
        _create_action(conn, person.id, operator.id, payload.action, record_id=record.id)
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


def graph_projection(conn, person_ids=None, record_ids=None, action_ids=None):
    """Projeção limitada das relações persistidas, sem armazenar uma cópia do grafo."""
    row_limit, edge_limit = 100, 600
    if person_ids is not None and not person_ids:
        return {
            "nodes": [],
            "edges": [],
            "truncated": False,
            "limits": {"records_or_people": row_limit, "nodes": row_limit * 10, "edges": edge_limit},
        }
    query = "MATCH (p:Person) "
    parameters = {"limit": row_limit + 1}
    if person_ids is not None:
        query += "WHERE p.id IN $person_ids "
        parameters["person_ids"] = person_ids
    query += "OPTIONAL MATCH (p)-[:HAS_RECORD]->(r:Record) "
    if record_ids is not None:
        query += "WHERE r.id IN $record_ids "
        parameters["record_ids"] = record_ids
    query += (
        "OPTIONAL MATCH (r)-[:AT_LOCATION]->(l:Location) "
        "RETURN properties(p) AS person, properties(r) AS record, properties(l) AS location "
        "ORDER BY p.code, p.id, r.id LIMIT $limit"
    )
    rows = conn.execute(query, parameters).data()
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
                            "details": {"Relato": record.content,
                                        "Ocorreu": record.occurred_at.isoformat() if record.occurred_at else None,
                                        "Precisão": record.time_precision,
                                        "Recebido": record.received_at.isoformat(),
                                        "Contexto do local": record.location_context,
                                        "Fonte": record.source.model_dump(mode="json") if record.source else None}}
        edges.append({"id": f"HAS_RECORD:{person_id}:{record_id}", "source": person_id,
                      "target": record_id, "type": "HAS_RECORD"})
        if row["location"] is not None:
            location = _location_from_props(row["location"])
            location_id = str(location.id)
            nodes[location_id] = {"id": location_id, "type": "location", "label": location.description,
                                  "details": {"Local": location.description}}
            edges.append({"id": f"AT_LOCATION:{record_id}:{location_id}", "source": record_id,
                          "target": location_id, "type": "AT_LOCATION"})
    projected_person_ids = [identifier for identifier, node in nodes.items() if node["type"] == "person"]
    for target_label, relationship, ids in (("Person", "REGISTERED", projected_person_ids),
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
    node_limit = row_limit * 10
    projected_people = [identifier for identifier, node in nodes.items() if node["type"] == "person"]
    action_match = "WHERE p.id IN $ids "
    action_parameters = {"ids": projected_people, "limit": 101}
    if action_ids is not None:
        if not action_ids:
            action_rows = []
        else:
            action_match += "AND a.id IN $action_ids "
            action_parameters["action_ids"] = action_ids
    if action_ids is None or action_ids:
        action_rows = conn.execute(
            "MATCH (a:Action)-[:CONCERNS]->(p:Person) " + action_match +
            "RETURN a.id AS id ORDER BY a.received_at, a.id LIMIT $limit",
            action_parameters,
        ).data() if projected_people else []
    if len(action_rows) > 100:
        truncated = True
    action_models = {}
    for row in action_rows[:100]:
        if len(nodes) >= node_limit:
            truncated = True
            break
        action = _action(conn, row["id"])
        action_id = str(action.id)
        action_models[action_id] = action
        nodes[action_id] = {
            "id": action_id, "type": "action", "label": action.type,
            "details": {
                "Ação": action.type, "Confirmação": action.confirmation,
                "Ocorreu": action.occurred_at.isoformat() if action.occurred_at else None,
                "Recebido": action.received_at.isoformat(),
                "Precisão": action.time_precision, "Fonte": action.source.model_dump(mode="json"),
                "Descrição": action.description, "Registrada por": str(action.recorded_by),
            },
        }
    projected_actions = set(action_models)
    edge_keys = {edge["id"] for edge in edges}

    def add_node(identifier, node):
        nonlocal truncated
        if identifier in nodes:
            return True
        if len(nodes) >= node_limit:
            truncated = True
            return False
        nodes[identifier] = node
        return True

    def add_edge(source, target, relationship):
        nonlocal truncated
        if source not in nodes or target not in nodes:
            return
        identifier = f"{relationship}:{source}:{target}"
        if identifier in edge_keys:
            return
        if len(edges) >= edge_limit:
            truncated = True
            return
        edge_keys.add(identifier)
        edges.append({"id": identifier, "source": source, "target": target, "type": relationship})

    for action_id, action in action_models.items():
        action_id, person_id = str(action.id), str(action.person_id)
        add_edge(action_id, person_id, "CONCERNS")
        if action.related_action_id and str(action.related_action_id) in projected_actions:
            add_edge(action_id, str(action.related_action_id),
                     RELATED_ACTION_RELATIONSHIPS[action.type])
        operator_id = str(action.recorded_by)
        if operator_id not in nodes:
            operator, _ = _operator(conn, action.recorded_by)
            add_node(operator_id, {"id": operator_id, "type": "operator", "label": operator.declared_name,
                                   "details": {"Código": operator.code, "Nome": operator.declared_name}})
        add_edge(operator_id, action_id, "RECORDED")
        for location_id, relationship in (
            (action.location_id, "AT_LOCATION"),
            (action.origin_location_id, "FROM_LOCATION"),
            (action.destination_location_id, "TO_LOCATION"),
        ):
            if location_id is None:
                continue
            location_key = str(location_id)
            if location_key not in nodes:
                location = _location(conn, location_id)
                if not add_node(location_key, {
                    "id": location_key, "type": "location", "label": location.description,
                    "details": {"Local": location.description, "Tipo": location.kind},
                }):
                    continue
            add_edge(action_id, location_key, relationship)
        if action.performed_by:
            operator_id = str(action.performed_by)
            if operator_id not in nodes:
                operator, _ = _operator(conn, action.performed_by)
                if not add_node(operator_id, {"id": operator_id, "type": "operator", "label": operator.declared_name,
                                              "details": {"Código": operator.code, "Nome": operator.declared_name}}):
                    continue
            add_edge(operator_id, action_id, "PERFORMED")
        for operator_id_value in action.accompanied_by:
            operator_id = str(operator_id_value)
            if operator_id not in nodes:
                operator, _ = _operator(conn, operator_id_value)
                if not add_node(operator_id, {"id": operator_id, "type": "operator", "label": operator.declared_name,
                                              "details": {"Código": operator.code, "Nome": operator.declared_name}}):
                    continue
            add_edge(operator_id, action_id, "ACCOMPANIED")
        for decision in _action_decisions(conn, action.id):
            decision_id = str(decision.id)
            if not add_node(decision_id, {
                "id": decision_id, "type": "decision", "label": decision.status,
                "details": {"Decisão": decision.status, "Motivo": decision.reason,
                            "Revisão": decision.revision,
                            "Decidido em": decision.decided_at.isoformat(),
                            "Fonte": decision.source.model_dump(mode="json")},
            }):
                continue
            add_edge(action_id, decision_id, "HAS_DECISION")
            operator_id = str(decision.operator_id)
            if operator_id not in nodes:
                operator, _ = _operator(conn, decision.operator_id)
                add_node(operator_id, {"id": operator_id, "type": "operator", "label": operator.declared_name,
                                       "details": {"Código": operator.code, "Nome": operator.declared_name}})
            add_edge(operator_id, decision_id, "DECIDED")
    if projected_actions and record_ids:
        links = conn.execute(
            "MATCH (a:Action)-[:DESCRIBED_IN]->(r:Record) "
            "WHERE a.id IN $actions AND r.id IN $records "
            "RETURN a.id AS action, r.id AS record",
            {"actions": list(projected_actions), "records": record_ids},
        ).data()
        for row in links:
            add_edge(row["action"], row["record"], "DESCRIBED_IN")
    return {"nodes": list(nodes.values()), "edges": edges, "truncated": truncated,
            "limits": {"records_or_people": row_limit, "nodes": node_limit, "edges": edge_limit}}


def location_neighborhood(conn, location_id):
    """Projeção local limitada aos vínculos persistidos diretamente no local."""
    location = _location(conn, location_id)
    center = str(location.id)
    nodes = {center: {"id": center, "type": "location", "label": location.description,
                      "details": {"Local": location.description}}}
    edges = []
    limit = 500
    truncated = False
    for label, relationship in (("Record", "AT_LOCATION"), ("Action", "AT_LOCATION"),
                                ("Action", "FROM_LOCATION"), ("Action", "TO_LOCATION"),
                                ("Supply", "AT_LOCATION")):
        rows = conn.execute(
            f"MATCH (n:{label})-[:{relationship}]->(l:Location {{id: $location}}) "
            "RETURN properties(n) AS props ORDER BY n.id LIMIT $limit",
            {"location": center, "limit": limit + 1},
        ).data()
        remaining = max(0, limit - len(edges))
        truncated |= len(rows) > remaining
        for row in rows[:remaining]:
            props = row["props"]
            identifier = str(props["id"])
            name = props.get("content") if label == "Record" else props.get("type") if label == "Action" else props.get("item")
            nodes[identifier] = {"id": identifier, "type": label.lower(), "label": name or label,
                                 "details": {"ID": identifier}}
            edges.append({"id": f"{relationship}:{identifier}:{center}", "source": identifier,
                          "target": center, "type": relationship})
    return {"nodes": list(nodes.values()), "edges": edges, "truncated": truncated,
            "limits": {"records_or_people": limit, "nodes": limit + 1, "edges": limit}}


def map_records(conn, focused_record_id=None):
    """Retorna relatos georreferenciados, com vínculos e sem inferir localização atual."""
    limit = 500
    located_records = (
        "MATCH (p:Person)-[:HAS_RECORD]->(r:Record)-[:AT_LOCATION]->(l:Location) "
        "WHERE l.latitude IS NOT NULL AND l.longitude IS NOT NULL "
    )
    projection = "RETURN properties(p) AS person, properties(r) AS record, properties(l) AS location "
    rows = conn.execute(located_records + projection + "ORDER BY r.received_at DESC, r.id LIMIT $limit",
                        {"limit": limit + 1}).data()
    if focused_record_id and not any(row["record"]["id"] == str(focused_record_id) for row in rows[:limit]):
        focused = conn.execute(located_records + "AND r.id = $record_id " + projection,
                               {"record_id": str(focused_record_id)}).data()
        rows = focused + rows
    items = []
    for row in rows[:limit]:
        person, record, location = (_model(Person, row["person"]), _model(Record, row["record"]),
                                    _location_from_props(row["location"]))
        items.append({"person_id": str(person.id), "reference": person.reference,
                      "record": record, "location": location})
    action_items = []
    for relationship, role in (("AT_LOCATION", "at"), ("FROM_LOCATION", "origin"),
                               ("TO_LOCATION", "destination")):
        action_rows = conn.execute(
            f"MATCH (a:Action)-[:CONCERNS]->(p:Person), (a)-[:{relationship}]->(l:Location) "
            "WHERE l.latitude IS NOT NULL AND l.longitude IS NOT NULL "
            "RETURN a.id AS action_id, properties(p) AS person, properties(l) AS location "
            "ORDER BY p.code, p.id, a.received_at, a.id LIMIT $limit",
            {"limit": limit + 1},
        ).data()
        if len(action_items) >= limit:
            break
        for row in action_rows[:limit - len(action_items)]:
            person = _model(Person, row["person"])
            location = _location_from_props(row["location"])
            action = _action(conn, row["action_id"])
            action_items.append({
                "person_id": str(person.id), "reference": person.reference,
                "action": action, "location": location, "location_role": role,
            })
    return {"items": items, "actions": action_items,
            "truncated": len(rows) > limit or len(action_items) >= limit, "limit": limit}


def table_people(conn, query, identity, location, page, limit, situation=None,
                 action_type=None, from_date=None, to_date=None, min_age=None,
                 max_age=None, characteristic=None):
    """Filtra por fatos e situações derivadas; localização não é posição atual."""
    people = sorted(list_people(conn), key=lambda person: (person.code, str(person.id)))
    locations = {item.id: item for item in list_locations(conn)}
    rows = conn.execute("MATCH (r:Record) RETURN properties(r) AS props").data()
    records_by_person = {}
    for row in rows:
        record = _model(Record, row["props"])
        records_by_person.setdefault(record.person_id, []).append(record)
    action_groups = {}
    for item in all_actions(conn):
        action_groups.setdefault(item["action"].person_id, []).append(item)
    result = []
    for person in people:
        state = "identified_later" if person.identification else ("known" if person.initial.name else "unknown")
        if identity and state != identity:
            continue
        if query and query.casefold() not in person.reference.casefold():
            continue
        age_min = person.current_age.informed if person.current_age.informed is not None else person.current_age.estimated_min
        age_max = person.current_age.informed if person.current_age.informed is not None else person.current_age.estimated_max
        if min_age is not None and age_max < min_age:
            continue
        if max_age is not None and age_min > max_age:
            continue
        current_characteristics = person.initial.characteristics
        for correction in person.corrections:
            if correction.field == "characteristics":
                current_characteristics = correction.value
        if characteristic and not any(characteristic.casefold() in item.casefold()
                                      for item in current_characteristics):
            continue
        records = records_by_person.get(person.id, [])
        actions = action_groups.get(person.id, [])
        if location:
            location_query = location.casefold()
            record_match = any(
                location_query in locations[item.location_id].description.casefold()
                for item in records if item.location_id in locations
            )
            action_match = any(
                location_query in locations[location_id].description.casefold()
                for entry in actions
                for location_id in (entry["action"].location_id,
                                    entry["action"].origin_location_id,
                                    entry["action"].destination_location_id)
                if location_id in locations
            )
            if not (record_match or action_match):
                continue
        if action_type or from_date or to_date:
            matching_actions = []
            for entry in actions:
                action = entry["action"]
                action_time = action.occurred_at or action.received_at
                if action_type and action.type != action_type:
                    continue
                if from_date and action_time < from_date:
                    continue
                if to_date and action_time > to_date:
                    continue
                matching_actions.append(action)
            if not matching_actions:
                continue
        situations = situations_for_person(person, actions, records)
        if situation and not any(item.code == situation for item in situations):
            continue
        located = [r for r in records if r.location_id in locations]
        latest = max(located, key=lambda r: (r.received_at, str(r.id))) if located else None
        result.append({"person": person, "identity": state, "location_record": latest,
                       "location": locations.get(latest.location_id) if latest else None,
                       "actions": actions, "situations": situations})
    start = (page - 1) * limit
    return {"items": result[start:start + limit], "total": len(result), "page": page, "limit": limit}


def list_locations(conn):
    rows = conn.execute("MATCH (l:Location) RETURN properties(l) AS props").data()
    return [_location_from_props(row["props"]) for row in rows]


def list_map_anchors(conn):
    rows = conn.execute(
        "MATCH (a:RelifeAppMapAnchor {map_id: $map_id}) "
        "RETURN properties(a) AS props ORDER BY a.site_id",
        {"map_id": MAP_ANCHOR_SET},
    ).data()
    anchors = []
    seen = set()
    for row in rows:
        props = row["props"]
        site_id = props.get("site_id")
        if not isinstance(site_id, str) or site_id in seen:
            raise RuntimeError("Identificador de ponto de atendimento duplicado ou inválido")
        seen.add(site_id)
        position = MapAnchorInput(x=props.get("x"), y=props.get("y"))
        anchors.append({"site_id": site_id, **position.model_dump(),
                        "revision": props.get("revision", 1),
                        "updated_at": props.get("updated_at")})
    return {"items": anchors, "coordinate_system": "normalized-image"}


def _save_map_anchor(conn, site_id, request: MapAnchorInput):
    _location(conn, site_id)
    key = {"map_id": MAP_ANCHOR_SET, "site_id": str(site_id)}
    rows = conn.execute(
        "MATCH (a:RelifeAppMapAnchor {map_id: $map_id, site_id: $site_id}) "
        "RETURN properties(a) AS props",
        key,
    ).data()
    if len(rows) > 1:
        raise RuntimeError("Posição de mapa duplicada para o mesmo ponto")
    timestamp = datetime.now(timezone.utc).isoformat()
    if rows:
        revision = rows[0]["props"].get("revision", 1)
        if not isinstance(revision, int) or revision < 1:
            raise RuntimeError("Revisão de posição inválida")
        revision += 1
        conn.execute(
            "MATCH (a:RelifeAppMapAnchor {map_id: $map_id, site_id: $site_id}) "
            "SET a.x = $x, a.y = $y, a.revision = $revision, a.updated_at = $updated_at",
            {**key, **request.model_dump(), "revision": revision, "updated_at": timestamp},
        ).consume()
    else:
        revision = 1
        _create(conn, "RelifeAppMapAnchor", {
            **key, **request.model_dump(), "revision": revision, "updated_at": timestamp,
        })
    return {"site_id": str(site_id), **request.model_dump(),
            "revision": revision, "updated_at": timestamp}


def save_map_anchor(conn, site_id, request: MapAnchorInput):
    return _transaction(conn, lambda: _save_map_anchor(conn, site_id, request))


def save_map_anchors(conn, batch):
    return _transaction(conn, lambda: {"items": [
        _save_map_anchor(conn, item.site_id, MapAnchorInput(x=item.x, y=item.y))
        for item in batch.items
    ]})


def situation_dashboard(conn):
    people = list_people(conn)
    records_by_person = {}
    for row in conn.execute("MATCH (r:Record) RETURN properties(r) AS props").data():
        record = _model(Record, row["props"])
        records_by_person.setdefault(record.person_id, []).append(record)
    actions_by_person = {}
    for item in all_actions(conn):
        actions_by_person.setdefault(item["action"].person_id, []).append(item)
    people_by_situation = {}
    for person in people:
        situations = situations_for_person(person, actions_by_person.get(person.id, ()),
                                            records_by_person.get(person.id, ()))
        latest_by_code = {}
        for item in situations:
            previous = latest_by_code.get(item.code)
            timestamp = item.received_at or item.occurred_at or datetime.min.replace(tzinfo=timezone.utc)
            previous_timestamp = ((previous.received_at or previous.occurred_at)
                                  if previous else None) or datetime.min.replace(tzinfo=timezone.utc)
            if previous is None or timestamp > previous_timestamp:
                latest_by_code[item.code] = item
        for item in latest_by_code.values():
            people_by_situation.setdefault((item.code, item.state), set()).add(person.id)
    counts = {}
    for (code, state), person_ids in people_by_situation.items():
        counts.setdefault(code, {})[state] = len(person_ids)
    return {"revision": data_revision(conn), "people": len(people), "counts": counts}


def list_supplies(conn):
    rows = conn.execute("MATCH (s:Supply) RETURN properties(s) AS props").data()
    items = [_model(Supply, row["props"]) for row in rows]
    return sorted(items, key=lambda item: (item.created_at, str(item.id)), reverse=True)


def create_supply(conn, request: SupplyInput):
    def work():
        values = request.model_dump()
        if request.requested and not request.location_id:
            raise DomainError("supply_request_location_required", 422)
        if request.location_id:
            location = _location(conn, request.location_id)
            if request.requested and (location.latitude is None or location.longitude is None):
                raise DomainError("supply_request_coordinates_required", 422)
            values["location"] = location.description
        item = Supply(id=uuid4(), created_at=datetime.now(timezone.utc), **values)
        _create(conn, "Supply", _props(item))
        if item.location_id:
            _link(conn, "Supply", item.id, "AT_LOCATION", "Location", item.location_id)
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
    actions = actions_for_person(conn, person_id)
    situations = situations_for_person(person, actions, records)
    return {"person": person, "records": records, "previous_revisions": sorted(revisions, key=lambda p: p.revision),
            "actions": actions, "situations": situations}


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
            _create_action(conn, old.id, request.identification.operator_id,
                           ActionInput(type="IDENTIFIED", occurred_at=request.identification.identified_at,
                                       time_precision="exact", source=request.identification.source,
                                       description=f"Identificação registrada como {request.identification.name}"))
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
