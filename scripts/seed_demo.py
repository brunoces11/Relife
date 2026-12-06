"""Populate a dedicated local RELIFE demonstration database with synthetic records."""

import argparse
import asyncio
import hashlib
import json
from datetime import datetime
from pathlib import Path

from backend.config import Settings
from backend.contracts import (
    ActionDecisionInput,
    ActionInput,
    InitialSubmission,
    LocationInput,
    OperatorCreate,
    submission_fingerprint,
)
from backend.repository import (
    action_details,
    create_action,
    create_location,
    create_operator,
    create_submission,
    decide_action,
    ensure_schema,
)
from backend.storage import Storage

ROOT = Path(__file__).resolve().parents[1]
DATASETS = {
    "conform": ROOT / "conform" / "src" / "demo-data.json",
    "graph-operations": ROOT / "datasets" / "graph-operations.json",
}
EXERCISE_DATE = "2026-12-03"


def operator_id(conn, source):
    name = f"Demo · {source}"
    rows = conn.execute(
        "MATCH (o:Operator {declared_name: $name}) RETURN o.id AS id", {"name": name}
    ).data()
    if len(rows) > 1:
        raise RuntimeError(f"More than one demo operator named {name}")
    if rows:
        return rows[0]["id"]
    return create_operator(conn, OperatorCreate(declared_name=name)).id


def seed_conform(conn, dataset):
    if dataset.get("dataset", {}).get("synthetic") is not True:
        raise ValueError("The Conform dataset must be marked synthetic")
    sites = {item["id"]: item for item in dataset["sites"]}
    evidence = {item["id"]: item["label"] for item in dataset["signals"]}
    clues = {}
    for item_id, signal in dataset["reports"] + dataset["observations"]:
        clues.setdefault(item_id, []).append(evidence[signal])
    for item in dataset["cases"] + dataset["records"]:
        is_missing = "kind" not in item
        if is_missing:
            age = {"informed": int(item["age"].split()[0])}
            person = {"name": item["name"]}
            category = "Missing-person report"
        else:
            low, high = map(int, item["age"].split()[0].split("–"))
            age = {"estimated_min": low, "estimated_max": high}
            person = {"characteristics": [item["name"]]}
            category = "Forensic referral" if item["kind"] == "Forensic" else "Located-person report"

        site = sites[item["site"]]
        details = "; ".join(clues.get(item["id"], [])) or "Awaiting corroborating evidence"
        payload = InitialSubmission.model_validate({
            "operator_id": operator_id(conn, item["source"]),
            "person": {**person, "age": age},
            "record": {
                "content": f"[Demo {item['id']}] {category}. {details}.",
                "occurred_at": datetime.fromisoformat(f"{EXERCISE_DATE}T{item['time']}:00-03:00"),
                "time_precision": "approximate",
                "location": {
                    "description": site["name"],
                    "latitude": site["lat"],
                    "longitude": site["lng"],
                },
                "location_context": site["type"],
                "source": {"supplied_by": item["source"], "classification": category,
                           "note": "Synthetic data for a training exercise."},
            },
        })
        create_submission(
            conn, payload, f"relife-demo-v22-{item['id']}", submission_fingerprint(payload)
        )


def seed_graph_operations(conn, dataset):
    if dataset.get("synthetic") is not True:
        raise ValueError("The graph-operations dataset must be marked synthetic")
    operators = {
        item["id"]: operator_id(conn, item["name"]) for item in dataset["operators"]
    }
    locations = {}
    for item in dataset["locations"]:
        location, _ = create_location(conn, LocationInput.model_validate({
            key: value for key, value in item.items() if key != "id"
        }))
        locations[item["id"]] = str(location.id)

    people = {}
    for item in dataset["people"]:
        record = dict(item["record"])
        record["location_id"] = locations[record.pop("location")]
        payload = InitialSubmission.model_validate({
            "operator_id": operators[item["operator"]],
            "person": item["person"],
            "record": record,
        })
        submission = create_submission(
            conn, payload, f"relife-demo-{dataset['id']}-{item['id']}",
            submission_fingerprint(payload),
        )
        people[item["id"]] = str(submission.person_id)

    actions = {}
    for item in dataset["actions"]:
        action_data = {
            key: value for key, value in item.items()
            if key not in {"id", "person", "operator", "location", "origin_location",
                           "destination_location", "related_action"}
        }
        for field, source_field in (
            ("location_id", "location"),
            ("origin_location_id", "origin_location"),
            ("destination_location_id", "destination_location"),
        ):
            if source_field in item:
                action_data[field] = locations[item[source_field]]
        if "related_action" in item:
            action_data["related_action_id"] = actions[item["related_action"]].id
        payload = ActionInput.model_validate(action_data)
        person_id = people[item["person"]]
        recorded_by = operators[item["operator"]]
        key = f"relife-demo-{dataset['id']}-{item['id']}"
        canonical = json.dumps(
            {"person_id": str(person_id), "operator_id": str(recorded_by),
             "payload": payload.model_dump(mode="json")},
            sort_keys=True, separators=(",", ":"), ensure_ascii=False,
        ).encode("utf-8")
        actions[item["id"]] = create_action(
            conn, person_id, recorded_by, payload, key, hashlib.sha256(canonical).hexdigest()
        )

    for item in dataset.get("decisions", []):
        action = action_details(conn, actions[item["action"]].id)
        marker = item["source"]["note"]
        if any(decision.source.note == marker for decision in action["decisions"]):
            continue
        decide_action(conn, actions[item["action"]].id, ActionDecisionInput.model_validate({
            "expected_revision": action["action"].revision,
            "status": item["status"],
            "reason": item["reason"],
            "source": item["source"],
            "operator_id": operators[item["operator"]],
        }))


async def run(path, dataset_name):
    dataset_path = DATASETS[dataset_name]
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))
    storage = Storage(path)
    await storage.start()
    try:
        await storage.run(ensure_schema)
        seeder = seed_conform if dataset_name == "conform" else seed_graph_operations
        await storage.run(lambda conn: seeder(conn, dataset))
    finally:
        await storage.close()
    print(f"Synthetic dataset ready: {dataset_name} in {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path, help="Path to the local demo .rl file")
    parser.add_argument("--dataset", choices=DATASETS, default="conform",
                        help="Synthetic dataset to load (default: conform)")
    args = parser.parse_args()
    path = args.database.resolve()
    if path.name != "relife-demo.rl":
        parser.error("Use a dedicated database named relife-demo.rl; never seed the operational database")
    path.parent.mkdir(parents=True, exist_ok=True)
    settings = Settings(database_path=path, _env_file=None)
    asyncio.run(run(settings.database_path, args.dataset))
