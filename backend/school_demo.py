"""Versioned school exercise. Applied packages are independent of operational submissions."""
import json
from collections import defaultdict
from uuid import NAMESPACE_URL, uuid5

from . import demo_store, interaction, repository

CASE_ID = "RL-2001"
KEY = "school-match-v1"
PREFIX = "relife-school-v1-"
SUPPLY_BY_PACKAGE = {"package-1": (0,), "package-2": (1,), "package-3": (2,)}


def definition(conn):
    return demo_store.dataset(conn, KEY)


def groups(dataset):
    return [{"id": "school", "title": "Escola Ipê Azul", "records": dataset["people"]}, *dataset["packages"]]


def _saved(conn):
    saved = {
        row["key"].removeprefix(PREFIX): row
        for row in conn.execute(
            "MATCH (s:Submission {status:'completed'}) WHERE s.idempotency_key STARTS WITH $prefix "
            "RETURN s.idempotency_key AS key, s.person_id AS person, s.record_id AS record",
            {"prefix": PREFIX},
        ).data()
    }
    for row in conn.execute(
        "MATCH (n:RelifeAppImport {dataset:$dataset, version:1}) RETURN n.payload AS payload",
        {"dataset": KEY},
    ).data():
        saved.update(json.loads(row["payload"]))
    return saved


def _groups(saved, dataset):
    school_ready = all(item["id"] in saved for item in dataset["people"])
    return [{
        "id": group["id"], "title": group["title"],
        "created": sum("person" not in item for item in group["records"]),
        "updated": sum("person" in item for item in group["records"]),
        "leads": sum("person" in item and bool(item["evidence"]) for item in group["records"]),
        "applied": all(item["id"] in saved for item in group["records"]),
        "available": group["id"] == "school" or school_ready,
    } for group in groups(dataset)]


def batches(conn):
    return _groups(_saved(conn), definition(conn))


def apply(conn, batch_id):
    dataset = definition(conn)
    group = next((item for item in groups(dataset) if item["id"] == batch_id), None)
    if group is None:
        raise repository.DomainError("unknown_school_batch", 404)

    def store():
        saved = _saved(conn)
        if batch_id != "school" and not all(item["id"] in saved for item in dataset["people"]):
            raise repository.DomainError("school_dataset_required", 409)
        if all(item["id"] in saved for item in group["records"]):
            return _groups(saved, dataset)
        applied = {}
        for item in group["records"]:
            person = saved.get(item.get("person"), {}).get("person")
            applied[item["id"]] = saved.get(item["id"], {
                "record": str(uuid5(NAMESPACE_URL, f"relife:{KEY}:record:{item['id']}")),
                "person": person or str(uuid5(NAMESPACE_URL, f"relife:{KEY}:person:{item['id']}")),
            })
        conn.execute(
            "CREATE (:RelifeAppImport {dataset:$dataset, version:1, id:$id, sha256:$hash, payload:$payload})",
            {"dataset": KEY, "id": batch_id, "hash": demo_store.digest(group),
             "payload": demo_store.canonical(applied)},
        )
        if batch_id in SUPPLY_BY_PACKAGE:
            interaction.insert_demo_supplies(conn, SUPPLY_BY_PACKAGE[batch_id])
        return _groups({**saved, **applied}, dataset)
    return demo_store.transaction(conn, store)


def match_snapshot(conn):
    dataset = definition(conn)
    saved = _saved(conn)
    applied = {group["id"] for group in _groups(saved, dataset) if group["applied"]}
    if "school" not in applied:
        return {"case": None, "records": [], "signals": [], "links": []}

    updates = defaultdict(list)
    people = list(dataset["people"])
    for package in dataset["packages"]:
        if package["id"] in applied:
            for item in package["records"]:
                if "person" in item:
                    updates[item["person"]].append(item)
                else:
                    people.append(item)
    signals = [{"id": f"school-{key}", "label": label, "type": category, "points": points}
               for key, (label, category, points) in dataset["evidence"].items()]
    links = [[CASE_ID, signal["id"], "REPORTS"] for signal in signals]
    records = []
    for item in people[1:]:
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
            "history": [{"action": entry["action"], "source": entry["source"], "time": entry["time"],
                         "location": entry["location"], "recordId": saved[entry["id"]]["record"]}
                        for entry in history],
        }
        if "portrait" in item:
            record["photoPath"] = f"/conform-demo/school-portraits/{item['portrait']}.webp"
        records.append(record)
        links.extend([record_id, f"school-{key}", "OBSERVES"] for key in sorted(evidence))
    target = dataset["people"][0]
    case = {
        "id": CASE_ID, "name": target["name"], "age": f"{target['age']} years",
        "source": target["source"], "time": target["time"], "location": target["location"],
        "description": "Exercício da Escola Ipê Azul · turma B.",
        "hair": "Brown", "clothing": "Blue school uniform",
        "photoPath": "school-portraits/7.webp", "color": "blue",
    }
    return {"case": case, "records": records, "signals": signals, "links": links,
            "synthetic": True, "personCount": len(people)}
