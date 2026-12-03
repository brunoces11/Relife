"""Populate a local RELIFE demonstration database with synthetic records."""

import argparse
import asyncio
import json
from datetime import datetime
from pathlib import Path

from backend.config import Settings
from backend.contracts import InitialSubmission, OperatorCreate, submission_fingerprint
from backend.repository import create_operator, create_submission
from backend.storage import Storage

DATASET = Path(__file__).resolve().parents[1] / "conform/src/demo-data.json"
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


def seed(conn, dataset):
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
        create_submission(conn, payload, f"relife-demo-v22-{item['id']}", submission_fingerprint(payload))


async def run(path):
    dataset = json.loads(DATASET.read_text(encoding="utf-8"))
    storage = Storage(path)
    await storage.start()
    try:
        await storage.run(lambda conn: seed(conn, dataset))
    finally:
        await storage.close()
    print(f"Demo ready: {len(dataset['cases'])} missing-person reports, "
          f"{len(dataset['records'])} field records and {len(dataset['sites'])} sites.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path, help="Path to the local demo .rl file")
    args = parser.parse_args()
    path = args.database.resolve()
    if path.name != "relife-demo.rl":
        parser.error("Use a dedicated database named relife-demo.rl")
    path.parent.mkdir(parents=True, exist_ok=True)
    settings = Settings(database_path=path, _env_file=None)
    asyncio.run(run(settings.database_path))
