"""Approved, read-only Cypher queries for local graph retrieval."""

import re

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr

from backend import repository
from backend.contracts import ActionDecision, Person, Record


RESULT_LIMIT = 50
PERSON_CODE = re.compile(r"^[A-Z]{5}-(?:[0-9]{3}|[1-9][0-9]{3,})$")


class GraphQueryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    parameters: dict[str, StrictStr | StrictInt] = Field(default_factory=dict)


def _source_text(source):
    if source is None:
        return "Not informed"
    return " · ".join(value for value in (
        source.supplied_by, source.classification, source.note,
    ) if value) or "Not informed"


def _person(props):
    return repository._model(Person, props)


def _person_fields(person):
    return {
        "Person": person.reference,
        "Code": person.code,
        "Person ID": str(person.id),
    }


def _record_row(person, record, location=None):
    return {
        **_person_fields(person),
        "Record ID": str(record.id),
        "Report": record.content,
        "Reported location": location.description if location else "Not informed",
        "Received": record.received_at.isoformat(),
        "Source": _source_text(record.source),
    }


def _action_row(person, action):
    return {
        **_person_fields(person),
        "Action ID": str(action.id),
        "Action": action.type,
        "Confirmation": action.confirmation,
        "Occurred": action.occurred_at.isoformat() if action.occurred_at else "Not informed",
        "Received": action.received_at.isoformat(),
        "Source": _source_text(action.source),
    }


def _bounded(rows, limit):
    return rows[:limit], len(rows) > limit


def _people_count(conn, _parameters, _limit):
    total = conn.execute("MATCH (p:Person) RETURN count(p) AS total").single()["total"]
    return {
        "answer": f"{total} person record(s) are stored in the operational graph.",
        "rows": [{"People": total}],
        "truncated": False,
    }


def _unidentified_people(conn, _parameters, limit):
    rows = conn.execute(
        "MATCH (p:Person) "
        "WHERE p.initial__name IS NULL AND p.identification__name IS NULL "
        "RETURN properties(p) AS person ORDER BY p.code LIMIT $limit",
        {"limit": limit},
    ).data()
    result, truncated = _bounded(rows, RESULT_LIMIT)
    people = [_person(row["person"]) for row in result]
    return {
        "answer": f"{len(people)} unidentified person record(s) in this result.",
        "rows": [{
            **_person_fields(person),
            "Age": person.current_age.display,
            "Characteristics": ", ".join(person.initial.characteristics) or "Not informed",
        } for person in people],
        "truncated": truncated,
    }


def _active_situations(conn, parameters, limit, codes, query_id):
    statement = next(item["cypher"] for item in QUERIES if item["id"] == query_id)
    rows = conn.execute(
        statement,
        {"limit": limit},
    ).data()
    person_ids = list(dict.fromkeys(row["person_id"] for row in rows))
    result = []
    for person_id in person_ids:
        details = repository.person_details(conn, person_id)
        actions = {str(item["action"].id): item["action"] for item in details["actions"]}
        for situation in details["situations"]:
            if situation.code not in codes:
                continue
            action = actions.get(str(situation.action_id))
            result.append({
                **_person_fields(details["person"]),
                "Situation": situation.code,
                "State": situation.state,
                "Action ID": str(situation.action_id) if situation.action_id else "Not informed",
                "Source": _source_text(action.source if action else situation.source),
            })
    result.sort(key=lambda item: (item["Code"], item["Situation"], item["Action ID"]))
    result, truncated = _bounded(result, RESULT_LIMIT)
    return {
        "answer": f"{len(result)} active situation(s) in this result.",
        "rows": result,
        "truncated": truncated or len(rows) > RESULT_LIMIT,
    }


def _active_missing(conn, parameters, limit):
    return _active_situations(conn, parameters, limit, {"MISS"}, "active-searches")


def _active_care_shelter(conn, parameters, limit):
    return _active_situations(
        conn, parameters, limit, {"CARE", "INTA", "HOME"}, "active-care-shelter"
    )


def _recent_records(conn, parameters, limit):
    rows = conn.execute(
        "MATCH (p:Person)-[:HAS_RECORD]->(r:Record) "
        "OPTIONAL MATCH (r)-[:AT_LOCATION]->(l:Location) "
        "RETURN properties(p) AS person, properties(r) AS record, "
        "properties(l) AS location ORDER BY r.received_at DESC LIMIT $limit",
        {"limit": limit},
    ).data()
    rows, truncated = _bounded(rows, RESULT_LIMIT)
    result = []
    for row in rows:
        record = repository._model(Record, row["record"])
        location = repository._location_from_props(row["location"]) if row["location"] else None
        result.append(_record_row(_person(row["person"]), record, location))
    return {
        "answer": f"{len(result)} recent report(s) in this result.",
        "rows": result,
        "truncated": truncated,
    }


def _records_by_location(conn, parameters, limit):
    rows = conn.execute(
        "MATCH (p:Person)-[:HAS_RECORD]->(r:Record)-[:AT_LOCATION]->(l:Location) "
        "WHERE l.description = $location "
        "RETURN properties(p) AS person, properties(r) AS record, "
        "properties(l) AS location ORDER BY r.received_at DESC LIMIT $limit",
        {"location": parameters["location"], "limit": limit},
    ).data()
    rows, truncated = _bounded(rows, RESULT_LIMIT)
    result = []
    for row in rows:
        record = repository._model(Record, row["record"])
        location = repository._location_from_props(row["location"])
        result.append(_record_row(_person(row["person"]), record, location))
    return {
        "answer": f"{len(result)} report(s) recorded at the exact location name supplied.",
        "rows": result,
        "truncated": truncated,
    }


def _actions_to_review(conn, _parameters, limit):
    rows = conn.execute(
        "MATCH (a:Action)-[:CONCERNS]->(p:Person) "
        "WHERE a.confirmation = 'reported' OR a.confirmation = 'contested' "
        "RETURN a.id AS action_id, properties(p) AS person "
        "ORDER BY a.received_at DESC LIMIT $limit",
        {"limit": limit},
    ).data()
    result = [
        _action_row(_person(row["person"]), repository._action(conn, row["action_id"]))
        for row in rows[:RESULT_LIMIT]
    ]
    return {
        "answer": f"{len(result)} reported or contested action(s) need review in this result.",
        "rows": result,
        "truncated": len(rows) > RESULT_LIMIT,
    }


def _transfers_awaiting_arrival(conn, _parameters, limit):
    rows = conn.execute(TRANSFER_QUERIES[0], {"limit": limit}).data()
    transfer_ids = [row["transfer"]["id"] for row in rows]
    confirmed_arrivals = set()
    if transfer_ids:
        confirmed_arrivals = {
            row["transfer_id"] for row in conn.execute(
                TRANSFER_QUERIES[1],
                {"transfer_ids": transfer_ids, "limit": limit},
            ).data()
        }
    result = [
        _action_row(_person(row["person"]), repository._action(conn, row["transfer"]["id"]))
        for row in rows if row["transfer"]["id"] not in confirmed_arrivals
    ]
    result, truncated = _bounded(result, RESULT_LIMIT)
    return {
        "answer": f"{len(result)} transfer(s) have no confirmed arrival in this result; a destination is not proof of arrival.",
        "rows": result,
        "truncated": truncated or len(rows) > RESULT_LIMIT,
    }


TRANSFER_QUERIES = (
    "MATCH (t:Action)-[:CONCERNS]->(p:Person) "
    "WHERE t.type = 'TRANSFERRED' AND t.confirmation <> 'retracted' "
    "RETURN properties(p) AS person, properties(t) AS transfer "
    "ORDER BY t.received_at DESC LIMIT $limit",
    "MATCH (arrival:Action)-[:CONFIRMS_ARRIVAL_FOR]->(t:Action) "
    "WHERE t.id IN $transfer_ids AND arrival.confirmation = 'confirmed' "
    "RETURN t.id AS transfer_id LIMIT $limit",
)


PERSON_TIMELINE_QUERIES = (
    "MATCH (p:Person {code: $code}) "
    "OPTIONAL MATCH (p)-[:HAS_RECORD]->(r:Record) "
    "RETURN properties(p) AS person, properties(r) AS record "
    "ORDER BY r.received_at DESC LIMIT $limit",
    "MATCH (a:Action)-[:CONCERNS]->(p:Person {code: $code}) "
    "RETURN a.id AS id ORDER BY a.received_at DESC LIMIT $limit",
)


def _person_timeline(conn, parameters, limit):
    rows = conn.execute(
        PERSON_TIMELINE_QUERIES[0],
        {"code": parameters["person_code"], "limit": limit},
    ).data()
    if not rows:
        return {"answer": "No person with that exact code was found.", "rows": [], "truncated": False}
    action_rows = conn.execute(
        PERSON_TIMELINE_QUERIES[1],
        {"code": parameters["person_code"], "limit": limit},
    ).data()
    person = _person(rows[0]["person"])
    result = []
    seen_records = set()
    for row in rows:
        if row["record"] is None or row["record"]["id"] in seen_records:
            continue
        seen_records.add(row["record"]["id"])
        record = repository._model(Record, row["record"])
        result.append({
            "Type": "Record",
            "Person ID": str(person.id),
            "Received": record.received_at.isoformat(),
            "Record ID": str(record.id),
            "Summary": record.content,
            "Source": _source_text(record.source),
        })
    for item in action_rows:
        action = repository._action(conn, item["id"])
        result.append({
            "Type": "Action",
            "Person ID": str(person.id),
            "Received": action.received_at.isoformat(),
            "Action ID": str(action.id),
            "Summary": f"{action.type} · {action.confirmation}",
            "Source": _source_text(action.source),
        })
    result.sort(key=lambda item: item["Received"], reverse=True)
    result, truncated = _bounded(result, RESULT_LIMIT)
    return {
        "answer": f"{len(result)} event(s) in the timeline for {person.reference}.",
        "rows": result,
        "truncated": truncated or len(rows) > RESULT_LIMIT,
    }


def _query_graph(conn, rows):
    person_ids = {
        row["Person ID"] for row in rows
        if isinstance(row.get("Person ID"), str) and row["Person ID"]
    }
    record_ids = {
        row["Record ID"] for row in rows
        if isinstance(row.get("Record ID"), str) and row["Record ID"]
    }
    action_ids = {
        row["Action ID"] for row in rows
        if isinstance(row.get("Action ID"), str) and row["Action ID"] and row["Action ID"] != "Not informed"
    }
    focus_ids = {
        row[key] for row in rows
        for key in ("Record ID", "Action ID", "Decision ID")
        if isinstance(row.get(key), str) and row[key] and row[key] != "Not informed"
    }
    if not person_ids:
        return repository.graph_projection(conn, person_ids=[])

    projection = repository.graph_projection(
        conn,
        person_ids=sorted(person_ids),
        record_ids=sorted(record_ids) if record_ids else None,
        action_ids=sorted(action_ids),
    )
    nodes_by_id = {node["id"]: node for node in projection["nodes"]}
    core_ids = person_ids | focus_ids
    allowed_ids = set(core_ids)
    for edge in projection["edges"]:
        source = edge["source"]
        target = edge["target"]
        if source in core_ids and target in nodes_by_id and nodes_by_id[target]["type"] in {"operator", "location"}:
            allowed_ids.add(target)
        if target in core_ids and source in nodes_by_id and nodes_by_id[source]["type"] in {"operator", "location"}:
            allowed_ids.add(source)
    projection["nodes"] = [
        node for node in projection["nodes"] if node["id"] in allowed_ids
    ]
    projection["edges"] = [
        edge for edge in projection["edges"]
        if edge["source"] in allowed_ids and edge["target"] in allowed_ids
        and (
            edge["source"] in core_ids and edge["target"] in core_ids
            or edge["source"] in core_ids and nodes_by_id[edge["target"]]["type"] in {"operator", "location"}
            or edge["target"] in core_ids and nodes_by_id[edge["source"]]["type"] in {"operator", "location"}
        )
    ]
    return projection


def _decision_history(conn, _parameters, limit):
    rows = conn.execute(
        "MATCH (a:Action)-[:CONCERNS]->(p:Person), (a)-[:HAS_DECISION]->(d:ActionDecision) "
        "RETURN a.id AS action_id, properties(p) AS person, properties(d) AS decision "
        "ORDER BY d.decided_at DESC LIMIT $limit",
        {"limit": limit},
    ).data()
    result = []
    for row in rows[:RESULT_LIMIT]:
        action = repository._action(conn, row["action_id"])
        person = _person(row["person"])
        decision = repository._model(ActionDecision, row["decision"])
        result.append({
            **_person_fields(person),
            "Action": action.type,
            "Action ID": str(action.id),
            "Decision": decision.status,
            "Reason": decision.reason,
            "Decided": decision.decided_at.isoformat(),
            "Decision source": _source_text(decision.source),
            "Decision ID": str(decision.id),
        })
    return {
        "answer": f"{len(result)} review decision(s) in this result.",
        "rows": result,
        "truncated": len(rows) > RESULT_LIMIT,
    }


QUERIES = (
    {
        "id": "people-count",
        "question": "How many people are registered?",
        "description": "Counts operational Person nodes; synthetic dashboard examples are not included.",
        "cypher": "MATCH (p:Person) RETURN count(p) AS total",
        "parameters": [],
        "run": _people_count,
    },
    {
        "id": "unidentified-people",
        "question": "Which people have not been identified?",
        "description": "Lists records without an initial or later identification.",
        "cypher": (
            "MATCH (p:Person) WHERE p.initial__name IS NULL AND p.identification__name IS NULL "
            "RETURN properties(p) AS person ORDER BY p.code LIMIT $limit"
        ),
        "parameters": [],
        "run": _unidentified_people,
    },
    {
        "id": "active-searches",
        "question": "Which missing-person searches are still active?",
        "description": "Applies the ontology's confirmed-closure and retraction rules to structured actions.",
        "cypher": (
            "MATCH (a:Action)-[:CONCERNS]->(p:Person) "
            "WHERE a.type = 'MISSING_REPORTED' AND a.confirmation <> 'retracted' "
            "RETURN p.id AS person_id ORDER BY p.code LIMIT $limit"
        ),
        "parameters": [],
        "run": _active_missing,
    },
    {
        "id": "active-care-shelter",
        "question": "Who has an active care, intake, or housing situation?",
        "description": "Uses structured actions and the same deterministic situation projection as the operational API.",
        "cypher": (
            "MATCH (a:Action)-[:CONCERNS]->(p:Person) "
            "WHERE a.type = 'CARE_STARTED' OR a.type = 'INTAKE_STARTED' "
            "OR a.type = 'HOMELESS_REPORTED' "
            "RETURN p.id AS person_id ORDER BY p.code LIMIT $limit"
        ),
        "parameters": [],
        "run": _active_care_shelter,
    },
    {
        "id": "recent-reports",
        "question": "What are the latest reports and their sources?",
        "description": "Returns reports with the linked person, reported location, receipt time, and source.",
        "cypher": (
            "MATCH (p:Person)-[:HAS_RECORD]->(r:Record) "
            "OPTIONAL MATCH (r)-[:AT_LOCATION]->(l:Location) "
            "RETURN properties(p) AS person, properties(r) AS record, "
            "properties(l) AS location ORDER BY r.received_at DESC LIMIT $limit"
        ),
        "parameters": [],
        "run": _recent_records,
    },
    {
        "id": "reports-at-location",
        "question": "Which reports mention a specific location?",
        "description": "Matches the exact catalog/location description; it does not assert current presence.",
        "cypher": (
            "MATCH (p:Person)-[:HAS_RECORD]->(r:Record)-[:AT_LOCATION]->(l:Location) "
            "WHERE l.description = $location "
            "RETURN properties(p) AS person, properties(r) AS record, "
            "properties(l) AS location ORDER BY r.received_at DESC LIMIT $limit"
        ),
        "parameters": [{"name": "location", "label": "Exact location name", "required": True}],
        "run": _records_by_location,
    },
    {
        "id": "actions-to-review",
        "question": "Which reported or contested actions need review?",
        "description": "Returns action state and source without treating a report as a confirmed fact.",
        "cypher": (
            "MATCH (a:Action)-[:CONCERNS]->(p:Person) "
            "WHERE a.confirmation = 'reported' OR a.confirmation = 'contested' "
            "RETURN a.id AS action_id, properties(p) AS person "
            "ORDER BY a.received_at DESC LIMIT $limit"
        ),
        "parameters": [],
        "run": _actions_to_review,
    },
    {
        "id": "transfers-awaiting-arrival",
        "question": "Which transfers have no confirmed arrival?",
        "description": "A transfer destination is not treated as proof of arrival.",
        "cypher": "\n\n".join(TRANSFER_QUERIES),
        "parameters": [],
        "run": _transfers_awaiting_arrival,
    },
    {
        "id": "person-timeline",
        "question": "What is the history of a person?",
        "description": "Retrieves the exact person's reports and structured actions by fixed person code.",
        "cypher": "\n\n".join(PERSON_TIMELINE_QUERIES),
        "parameters": [{"name": "person_code", "label": "Exact person code", "required": True}],
        "run": _person_timeline,
    },
    {
        "id": "review-decisions",
        "question": "What review decisions were recorded, and why?",
        "description": "Lists append-only decisions with the person, action, reason, time, and decision source.",
        "cypher": (
            "MATCH (a:Action)-[:CONCERNS]->(p:Person), (a)-[:HAS_DECISION]->(d:ActionDecision) "
            "RETURN a.id AS action_id, properties(p) AS person, properties(d) AS decision "
            "ORDER BY d.decided_at DESC LIMIT $limit"
        ),
        "parameters": [],
        "run": _decision_history,
    },
)


def catalog():
    return [{
        key: item[key] for key in ("id", "question", "description", "cypher", "parameters")
    } for item in QUERIES]


def execute(conn, query_id, parameters):
    query = next((item for item in QUERIES if item["id"] == query_id), None)
    if query is None:
        raise repository.DomainError("graph_query_not_found", 404)

    expected = {item["name"] for item in query["parameters"]}
    if set(parameters) != expected:
        raise repository.DomainError("invalid_graph_query_parameters", 422)

    normalized = {}
    for name in expected:
        value = parameters[name]
        if not isinstance(value, str) or not value.strip() or len(value) > 100:
            raise repository.DomainError("invalid_graph_query_parameters", 422)
        value = value.strip()
        if name == "person_code":
            value = value.upper()
            if not PERSON_CODE.fullmatch(value):
                raise repository.DomainError("invalid_graph_query_parameters", 422)
        normalized[name] = value

    limit = RESULT_LIMIT + 1
    result = query["run"](conn, normalized, limit)
    return {
        "id": query_id,
        "question": query["question"],
        "cypher": query["cypher"],
        "parameters": normalized,
        "answer": result["answer"],
        "rows": result["rows"],
        "graph": _query_graph(conn, result["rows"]),
        "count": len(result["rows"]),
        "truncated": result["truncated"],
        "local_only": True,
    }
