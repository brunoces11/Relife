"""Busca operacional e decisões de vínculo sobre pessoas e ações do Relate."""

from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import math
import unicodedata
from uuid import UUID, uuid4

from backend import repository as repo
from backend.contracts import ActionDecisionInput, ActionInput, Contract, ObservedTraits, Record, ShortText, Source, Text


class MatchDecisionInput(Contract):
    operator_id: UUID
    reason: Text
    source: ShortText


class ApplyMatchInput(MatchDecisionInput):
    candidate_id: UUID


def _normalize(value):
    return " ".join("".join(
        char for char in unicodedata.normalize("NFKD", value.casefold().strip())
        if not unicodedata.combining(char)
    ).split())


def synthetic_person_ids(conn):
    return {
        UUID(row["person"]) for row in conn.execute(
            "MATCH (s:Submission) WHERE s.idempotency_key STARTS WITH 'relife-school-' "
            "OR s.idempotency_key STARTS WITH 'relife-demo-' RETURN s.person_id AS person"
        ).data()
    }


def _snapshot(conn):
    synthetic = synthetic_person_ids(conn)
    people = [p for p in repo.list_people(conn) if p.id not in synthetic]
    actions = defaultdict(list)
    records = defaultdict(list)
    for entry in repo.all_actions(conn):
        actions[entry["action"].person_id].append(entry)
    for row in conn.execute("MATCH (r:Record) RETURN properties(r) AS props").data():
        record = repo._model(Record, row["props"])
        records[record.person_id].append(record)
    locations = {loc.id: loc.description for loc in repo.list_locations(conn)}
    profiles = {}
    for person in people:
        history = records[person.id]
        situations = repo.situations_for_person(person, actions[person.id], history)
        # Correções substituem a observação na busca, mantendo o original no histórico.
        corrected = {record.corrects_record_id for record in history}
        observations = sorted((r for r in history if r.id not in corrected),
                              key=lambda r: (r.occurred_at or r.received_at, r.received_at, str(r.id)), reverse=True)
        latest = next((r for r in observations if r.location_id), None)
        values = {}
        provenance = {}
        for record in observations:
            if record.traits is None:
                continue
            for key, value in record.traits.model_dump(exclude_none=True).items():
                if key in values:
                    continue
                values[key] = value
                provenance[key] = {"record_id": record.id, "observed_at": record.occurred_at,
                                   "source": record.source, "location_context": record.location_context}
        current_name = person.identification.name if person.identification else person.initial.name
        for correction in person.corrections:
            if correction.field == "name":
                current_name = correction.value
        profiles[person.id] = {
            "id": person.id, "code": person.code, "image_filename": person.image_filename,
            "name": current_name,
            "age": person.current_age, "traits": person.initial.characteristics,
            "observations": ObservedTraits.model_validate(values) if values else None,
            "observation_sources": provenance,
            "record_id": latest.id if latest else None,
            "source": latest.source if latest else None,
            "observed_at": latest.occurred_at if latest else None,
            "location": locations.get(latest.location_id) if latest else None,
            "statuses": sorted({item.code for item in situations}),
            "searches": [item for item in situations if item.code == "MISS"],
        }
    return profiles


def _decisions(conn):
    return [{**{key: value for key, value in row["match"].items()
                if key not in {"fingerprint", "request_key"}}, "state": row["state"]}
            for row in conn.execute(
        "MATCH (m:PersonMatch)-[:CLOSED_WITH]->(a:Action) "
        "RETURN properties(m) AS match, a.confirmation AS state"
    ).data()]


def cases(conn):
    profiles = _snapshot(conn)
    matches = _decisions(conn)
    for item in matches:
        target = profiles.get(UUID(item["person_id"]))
        candidate = profiles.get(UUID(item["candidate_id"]))
        item["person_code"] = target["code"] if target else item["person_id"]
        item["candidate_code"] = candidate["code"] if candidate else item["candidate_id"]
        item["decisions"] = repo.action_details(conn, item["closure_id"])["decisions"]
    return {
        "searches": [{"id": search.action_id, "personId": person["id"],
                      "name": person["name"], "code": person["code"], "source": search.source,
                      "occurredAt": search.occurred_at}
                     for person in profiles.values() for search in person["searches"]],
        "confirmed": [item for item in matches if item["state"] == "confirmed"],
        "history": matches,
        "missing": sum(bool(person["searches"]) for person in profiles.values()),
        "located": len({item["person_id"] for item in matches if item["state"] == "confirmed"}),
        "revision": repo.data_revision(conn),
    }


def _interval(age):
    return (age.informed, age.informed) if age.informed is not None else (age.estimated_min, age.estimated_max)


HIGH_RELEVANCE_THRESHOLD = 20
MATCH_SCORE_MIN = -26
MATCH_SCORE_MAX = 48
MATCH_ALERT_PERCENT = 80


def _score_display(score):
    # Arredondar antes da comparação mantém o alerta coerente com o número mostrado.
    percent = round(max(0, min(100, (score - MATCH_SCORE_MIN) * 100 / (MATCH_SCORE_MAX - MATCH_SCORE_MIN))), 2)
    return {"score_percent": percent, "score_alert": percent > MATCH_ALERT_PERCENT}


def _compare(target, candidate):
    evidence = []
    signals = set()
    score = 0

    def compare(label, first, second, group, points):
        nonlocal score
        if any(value is None or (isinstance(value, str) and _normalize(value) in {"", "unknown", "desconhecido"})
               for value in (first, second)):
            evidence.append({"field": label, "state": "missing", "points": 0})
            return
        change = points(first, second)
        score += change
        evidence.append({"field": label, "state": "similar" if change > 0 else "different" if change < 0 else "neutral",
                         "points": round(change, 2), "target": first, "candidate": second,
                         "candidate_source": candidate["observation_sources"].get(label)})
        if change > 0:
            signals.add(group)

    def name(left, right):
        first, second = _normalize(left).split(), _normalize(right).split()
        if first == second:
            return 10 if len(first) >= 2 else 8
        if min(len(first), len(second)) == 1 and first[0] == second[0]:
            return 8
        return -2

    def interval(left, right, tolerance, weight):
        gap = max(left[0] - right[1], right[0] - left[1], 0)
        midpoint = abs(sum(left) - sum(right)) / 2
        points = weight * max(-2, 1 - (gap + midpoint / 2) / tolerance)
        width = max(left[1] - left[0], right[1] - right[0])
        if width > 4 * tolerance:
            points = min(points, 0)
        elif width > 2 * tolerance:
            points = min(points, weight / 2)
        return round(points, 2)

    def measurement(left, right, ratio, maximum):
        first = (left.minimum + left.maximum) / 2
        second = (right.minimum + right.maximum) / 2
        uncertainty = (left.maximum - left.minimum + right.maximum - right.minimum) / 4
        tolerance = min(15, ratio * (first + second) / 2)
        if tolerance == 0:
            return maximum if first == second and uncertainty == 0 else 0
        return maximum * max(0, 1 - (abs(first - second) + uncertainty) / tolerance)

    compare("name", target["name"], candidate["name"], "name", name)
    compare("age", _interval(target["age"]), _interval(candidate["age"]), "age",
            lambda a, b: interval(a, b, 8, 6))
    left, right = target["observations"], candidate["observations"]
    for field in ("hair", "eyes", "glass", "build", "clothing", "sex", "gender", "height_cm", "weight_kg"):
        first = getattr(left, field, None)
        second = getattr(right, field, None)
        if field in ("height_cm", "weight_kg"):
            ratio, maximum = (0.10, 5) if field == "height_cm" else (0.30, 4)
            compare(field, first, second, field,
                    lambda a, b: measurement(a, b, ratio, maximum))
        elif field == "sex":
            compare(field, first, second, field,
                    lambda a, b: (6 if a == b else -8) if a in ("female", "male") and b in ("female", "male") else 0)
        elif field == "gender":
            compare(field, first, second, field, lambda _a, _b: 0)
        elif field == "glass":
            compare(field, first, second, "appearance", lambda a, b: 3 if a and b else 0)
        else:
            weight = {"hair": 4, "eyes": 5, "build": 2, "clothing": 2}[field]
            compare(field, first, second, "appearance",
                    lambda a, b: weight if _normalize(a) == _normalize(b) else -1)
    compare("location", target["location"], candidate["location"], "location",
            lambda a, b: 1 if _normalize(a) == _normalize(b) else 0)
    # Registros sem informação independente continuam disponíveis na consulta manual.
    return {"score": round(score, 2), "high_relevance": score >= HIGH_RELEVANCE_THRESHOLD,
            "eligible": len(signals) >= 2, "evidence": evidence}


def _compare_with_history(target, candidate, confirmed):
    comparison = _compare(target, candidate)
    if str(candidate["id"]) in confirmed:
        comparison["eligible"] = True
        comparison["score"] += 8
        comparison["evidence"].append({"field": "verified_match", "state": "similar", "points": 8,
                                       "target": target["code"], "candidate": candidate["code"]})
    comparison.update(_score_display(comparison["score"]))
    return comparison


def score_notifications(conn):
    """Alertas derivados de buscas ativas, sem criar decisões ou alterar o grafo."""
    profiles = _snapshot(conn)
    confirmed_by_person = defaultdict(set)
    for item in _decisions(conn):
        if item["state"] == "confirmed":
            confirmed_by_person[item["person_id"]].add(item["candidate_id"])
    entries = []
    for target in profiles.values():
        if not target["searches"]:
            continue
        for other in profiles.values():
            if other["id"] == target["id"]:
                continue
            comparison = _compare_with_history(target, other, confirmed_by_person[str(target["id"])])
            if not comparison["eligible"] or not comparison["score_alert"]:
                continue
            for search in target["searches"]:
                entries.append({"id": f"match-score:{search.action_id}:{other['id']}", "area": "match",
                                "label": target["code"],
                                "detail": f"{other['name'] or 'Sem nome identificado'} ({other['code']}) · Match Score: {comparison['score_percent']:.2f}% · Review",
                                "created_at": search.received_at.isoformat(), "target": str(search.action_id)})
    return entries


def _trait_matches(observation, trait, value):
    observed = getattr(observation, trait, None)
    if observed is None:
        return False
    if trait in ("height_cm", "weight_kg"):
        try:
            number = float(value.replace(",", "."))
        except ValueError:
            raise repo.DomainError("invalid_measure", 422) from None
        return math.isfinite(number) and observed.minimum <= number <= observed.maximum
    if trait == "glass":
        return (value in ("sim", "yes") and observed is True
                or value in ("não", "nao", "no") and observed is False)
    return _normalize(value) in _normalize(observed)


EVIDENCE_GROUPS = {
    "name": {"name"}, "age": {"age"}, "appearance": {"hair", "eyes", "glass", "build", "clothing"},
    "measurements": {"height_cm", "weight_kg"}, "location": {"location"}, "verified_match": {"verified_match"},
}


def candidates(conn, search_id, auto, status, query, locality, trait, value, min_age, max_age, page, limit,
               age_match="", evidence=""):
    profiles = _snapshot(conn)
    target = next((person for person in profiles.values()
                   if any(search.action_id == search_id for search in person["searches"])), None)
    if target is None:
        raise repo.DomainError("inactive_search", 404)
    universe = [other for other in profiles.values() if other["id"] != target["id"]]
    confirmed = {item["candidate_id"] for item in _decisions(conn)
                 if item["state"] == "confirmed" and item["person_id"] == str(target["id"])}
    items = []
    target_min_age, target_max_age = _interval(target["age"])
    for other in universe:
        if status and status not in other["statuses"]:
            continue
        if query and _normalize(query) not in _normalize(
            " ".join(filter(None, (other["name"], other["code"], *other["traits"])))
        ):
            continue
        if locality and _normalize(locality) not in _normalize(other["location"] or ""):
            continue
        if trait and value and not _trait_matches(other["observations"], trait, value):
            continue
        low, high = _interval(other["age"])
        if (min_age is not None and high < min_age) or (max_age is not None and low > max_age):
            continue
        overlapping_age = low <= target_max_age and target_min_age <= high
        if (age_match == "unknown" or (age_match == "compatible" and not overlapping_age)
                or (age_match == "different" and overlapping_age)):
            continue
        comparison = _compare_with_history(target, other, confirmed)
        if evidence and not any(item["field"] in EVIDENCE_GROUPS[evidence] and item["state"] != "missing"
                                for item in comparison["evidence"]):
            continue
        if not auto or comparison["eligible"]:
            items.append({**other, **comparison})
    items.sort(key=lambda item: (-(item["score"] if auto else 0), item["code"], str(item["id"])))
    start = (page - 1) * limit
    current = items[start:start + limit]
    for profile in [target, *current]:
        photos = [item for item in repo.person_attachments(conn, profile["id"])
                  if item.status == "completed" and item.content_type in {"image/png", "image/jpeg"}]
        if photos:
            profile["photo_attachment_id"] = photos[-1].id
    return {"target": target, "items": current, "count": len(items),
            "total": len(universe), "page": page, "limit": limit}


def _fingerprint(search_id, body):
    return hashlib.sha256(f"{search_id}:{body.model_dump_json()}".encode()).hexdigest()


def apply(conn, search_id, body, key):
    fingerprint = _fingerprint(search_id, body)

    def work():
        previous = conn.execute(
            "MATCH (m:PersonMatch {request_key: $key}) RETURN properties(m) AS match", {"key": key}
        ).data()
        if previous:
            if previous[0]["match"]["fingerprint"] != fingerprint:
                raise repo.DomainError("idempotency_conflict", 409)
            return previous[0]["match"]["id"]
        profiles = _snapshot(conn)
        target = next((p for p in profiles.values() if any(s.action_id == search_id for s in p["searches"])), None)
        if target is None:
            raise repo.DomainError("inactive_search", 409)
        if body.candidate_id == target["id"] or body.candidate_id not in profiles:
            raise repo.DomainError("invalid_match_candidate", 422)

        source = Source(supplied_by=body.source)
        closure = repo._create_action(
            conn, target["id"], body.operator_id,
            ActionInput(type="SEARCH_CLOSED", related_action_id=search_id, source=source),
        )
        repo._save_action_decision(conn, closure.id, ActionDecisionInput(
            expected_revision=closure.revision, status="confirmed", operator_id=body.operator_id,
            reason=body.reason, source=source,
        ))
        identifier = str(uuid4())
        repo._create(conn, "PersonMatch", {
            "id": identifier, "search_id": str(search_id), "person_id": str(target["id"]),
            "candidate_id": str(body.candidate_id), "closure_id": str(closure.id),
            "operator_id": str(body.operator_id), "reason": body.reason, "source": body.source,
            "confirmed_at": datetime.now(timezone.utc).isoformat(),
            "request_key": key, "fingerprint": fingerprint,
        })
        repo._link(conn, "PersonMatch", identifier, "CLOSED_WITH", "Action", closure.id)
        repo._link(conn, "PersonMatch", identifier, "MATCHES_SEARCH", "Action", search_id)
        repo._link(conn, "PersonMatch", identifier, "MATCHES_PERSON", "Person", target["id"])
        repo._link(conn, "PersonMatch", identifier, "MATCHES_CANDIDATE", "Person", body.candidate_id)
        return identifier

    return {"id": repo._transaction(conn, work)}


def reconsider(conn, match_id, body, status):
    def work():
        match = repo._get(conn, "PersonMatch", match_id)
        closure = repo._action(conn, match["closure_id"])
        if closure.confirmation == status:
            return {"id": str(match_id)}
        if closure.confirmation == "retracted":
            raise repo.DomainError("match_already_reversed", 409)
        repo._save_action_decision(conn, closure.id, ActionDecisionInput(
            expected_revision=closure.revision, status=status, operator_id=body.operator_id,
            reason=body.reason, source=Source(supplied_by=body.source),
        ))
        return {"id": str(match_id)}
    return repo._transaction(conn, work)
