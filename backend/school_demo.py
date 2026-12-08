"""Synthetic school exercise shared by Field Data and the Match graph."""
import hashlib
import json
from collections import defaultdict
from pathlib import Path

from . import repository
from .contracts import ExistingPersonRecord, InitialSubmission, OperatorCreate, submission_payload

DATASET = json.loads(
    (Path(__file__).resolve().parents[1] / "datasets" / "school-match.json").read_text(encoding="utf-8")
)
CASE_ID = "RL-2001"
GROUPS = [{"id": "school", "title": "Escola Ipê Azul", "records": DATASET["people"]}, *DATASET["packages"]]
OPERATOR = "Demo · Escola Ipê Azul"
PREFIX = "relife-school-v1-"


def _saved(conn):
    return {
        row["key"].removeprefix(PREFIX): row
        for row in conn.execute(
            "MATCH (s:Submission {status: 'completed'}) WHERE s.idempotency_key STARTS WITH $prefix "
            "RETURN s.idempotency_key AS key, s.person_id AS person, s.record_id AS record",
            {"prefix": PREFIX},
        ).data()
    }


def _groups(saved):
    school_ready = all(item["id"] in saved for item in DATASET["people"])
    return [{
        "id": group["id"], "title": group["title"],
        "created": sum("person" not in item for item in group["records"]),
        "updated": sum("person" in item for item in group["records"]),
        "leads": sum("person" in item and bool(item["evidence"]) for item in group["records"]),
        "applied": all(item["id"] in saved for item in group["records"]),
        "available": group["id"] == "school" or school_ready,
    } for group in GROUPS]


def batches(conn):
    return _groups(_saved(conn))


def apply(conn, batch_id):
    group = next((group for group in GROUPS if group["id"] == batch_id), None)
    if group is None:
        raise repository.DomainError("unknown_school_batch", 404)
    saved = _saved(conn)
    if batch_id != "school" and not all(item["id"] in saved for item in DATASET["people"]):
        raise repository.DomainError("school_dataset_required", 409)
    operators = conn.execute(
        "MATCH (o:Operator {declared_name: $name}) RETURN o.id AS id", {"name": OPERATOR}
    ).data()
    operator_id = operators[0]["id"] if operators else repository.create_operator(
        conn, OperatorCreate(declared_name=OPERATOR)
    ).id

    if all(item["id"] in saved for item in group["records"]):
        return _groups(saved)

    submissions = []
    for item in group["records"]:
        source = {"supplied_by": item["source"], "classification": "Exercício sintético"}
        occurred_at = f"2026-12-03T{item['time']}:00-03:00"
        payload = {
            "operator_id": operator_id,
            "record": {
                "content": item["description"], "source": source, "occurred_at": occurred_at,
                "time_precision": "approximate", "location": {"description": item["location"]},
            },
            "action": {"type": item["action"], "source": source, "occurred_at": occurred_at,
                       "time_precision": "approximate"},
        }
        person_id = None
        if "person" in item:
            person_id = saved[item["person"]]["person"]
            submission = ExistingPersonRecord.model_validate(payload)
        else:
            payload["person"] = {"age": {"informed": item["age"]},
                                 "characteristics": [DATASET["evidence"][key][0] for key in item["evidence"] if key != "age"]}
            if item["name"]:
                payload["person"]["name"] = item["name"]
            submission = InitialSubmission.model_validate(payload)
        canonical = json.dumps([person_id, submission_payload(submission)], sort_keys=True).encode()
        submissions.append((submission, PREFIX + item["id"], hashlib.sha256(canonical).hexdigest(), person_id))
    repository.create_submission_batch(conn, submissions)
    return batches(conn)


def match_snapshot(conn):
    saved = _saved(conn)
    applied = {group["id"] for group in _groups(saved) if group["applied"]}
    if "school" not in applied:
        return {"case": None, "records": [], "signals": [], "links": []}

    updates = defaultdict(list)
    for package in DATASET["packages"]:
        if package["id"] in applied:
            for item in package["records"]:
                if "person" in item:
                    updates[item["person"]].append(item)
    signals = [{"id": f"school-{key}", "label": label, "type": category, "points": points}
               for key, (label, category, points) in DATASET["evidence"].items()]
    links = [[CASE_ID, signal["id"], "REPORTS"] for signal in signals]
    records = []
    for item in DATASET["people"][1:]:
        if not item["evidence"]:
            continue
        history = [item, *updates[item["id"]]]
        latest = history[-1]
        evidence = {key for entry in history for key in entry["evidence"]}
        record_id = saved[item["id"]]["record"]
        record = {
            "id": record_id, "name": item["name"] or "Aluna em identificação", "age": f"{item['age']} years",
            "kind": "Field report", "source": latest["source"], "time": latest["time"],
            "description": latest["description"], "location": latest["location"],
            "status": latest["action"], "personId": saved[item["id"]]["person"],
        }
        if "portrait" in item:
            record["photoPath"] = f"/conform-demo/school-portraits/{item['portrait']}.webp"
        records.append(record)
        links.extend([record_id, f"school-{key}", "OBSERVES"] for key in sorted(evidence))
    target = DATASET["people"][0]
    case = {
        "id": CASE_ID, "name": target["name"], "age": f"{target['age']} years",
        "source": target["source"], "time": target["time"], "location": target["location"],
        "description": "Exercício da Escola Ipê Azul · turma B.",
        "hair": "Brown", "clothing": "Blue school uniform",
        "photoPath": "school-portraits/7.webp", "color": "blue",
    }
    return {"case": case, "records": records, "signals": signals, "links": links}
