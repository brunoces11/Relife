"""Read-side activity feed and the opt-in supply demonstration dataset."""

import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5

from backend import person_match, repository
from backend.contracts import InitialSubmission, Location, LocationInput, OperatorCreate, Supply, submission_fingerprint

DATASET = Path(__file__).resolve().parent.parent / "datasets" / "supply-requests-demo.json"


class MatchAlertCache:
    def __init__(self):
        self.revision = None
        self.entries = []

    def get(self, conn):
        revision = repository.data_revision(conn)
        if self.revision != revision:
            entries = person_match.score_notifications(conn)
            self.entries = entries
            self.revision = revision
        return self.entries


def notifications(conn, match_alerts=None):
    entries = []
    for entry in repository.list_supplies(conn):
        if entry.requested:
            entries.append({"id": f"supply:{entry.id}", "area": "supply",
                            "label": entry.item, "detail": entry.location,
                            "created_at": entry.created_at.isoformat(), "target": str(entry.id)})
    for row in conn.execute(
        "MATCH (r:Record)-[:AT_LOCATION]->(l:Location) "
        "WHERE l.latitude IS NOT NULL AND l.longitude IS NOT NULL "
        "RETURN r.id AS id, r.received_at AS time, l.description AS label, l.id AS location_id "
        "ORDER BY r.received_at DESC, r.id LIMIT 100"
    ).data():
        entries.append({"id": f"map:{row['id']}", "area": "map", "label": row["label"],
                        "detail": "Registro de campo com localização", "created_at": row["time"],
                        "target": row["id"], "location_id": row["location_id"]})
    excluded_people = person_match.synthetic_person_ids(conn)
    closed_searches = {row["id"] for row in conn.execute(
        "MATCH (c:Action {type: 'SEARCH_CLOSED', confirmation: 'confirmed'})-[:CLOSES_SEARCH_FOR]->(s:Action) "
        "RETURN s.id AS id"
    ).data()}
    for row in conn.execute(
        "MATCH (a:Action {type: 'MISSING_REPORTED'})-[:CONCERNS]->(p:Person) "
        "WHERE a.confirmation <> 'retracted' "
        "RETURN a.id AS id, a.received_at AS time, p.code AS label, p.id AS person_id "
        "ORDER BY a.received_at DESC LIMIT 100"
    ).data():
        if row["id"] in closed_searches or UUID(row["person_id"]) in excluded_people:
            continue
        entries.append({"id": f"match:{row['id']}", "area": "match", "label": row["label"],
                        "detail": "Desaparecimento informado", "created_at": row["time"],
                        "target": row["id"]})
    entries.extend(match_alerts.get(conn) if match_alerts is not None else person_match.score_notifications(conn))
    return sorted(entries, key=lambda item: (datetime.fromisoformat(item["created_at"]), item["id"]), reverse=True)


def insert_demo_supplies(conn, indexes=None):
    dataset = json.loads(DATASET.read_text(encoding="utf-8"))
    location = Location(
        id=uuid5(NAMESPACE_URL, "relife/demo/supply/location-v1"),
        operational_role="shelter", is_catalog=True, **dataset["location"],
    )
    if not conn.execute("MATCH (l:Location {id: $id}) RETURN l.id AS id",
                        {"id": str(location.id)}).data():
        repository._create(conn, "Location", repository._props(location))
    inserted = 0
    for index, data in enumerate(dataset["requests"]):
        if indexes is not None and index not in indexes:
            continue
        item_id = uuid5(NAMESPACE_URL, f"relife/demo/supply/v1/{index}")
        if conn.execute("MATCH (s:Supply {id: $id}) RETURN s.id AS id",
                        {"id": str(item_id)}).data():
            continue
        item = Supply(id=item_id, created_at=datetime.now(timezone.utc),
                      location=location.description, location_id=location.id, requested=True, **data)
        repository._create(conn, "Supply", repository._props(item))
        repository._link(conn, "Supply", item.id, "AT_LOCATION", "Location", location.id)
        inserted += 1
    return {"inserted": inserted}


def import_supply_demo(conn):
    return repository._transaction(conn, lambda: insert_demo_supplies(conn))


def rescue_exercise(conn):
    """Create the same fictional case on retry, with no identity decisions."""
    operator_name = "Equipe fictícia · exercício de resgate"
    operator = next((item for item in repository.list_operators(conn)
                     if item.declared_name == operator_name), None)
    if operator is None:
        operator = repository.create_operator(conn, OperatorCreate(declared_name=operator_name))
    location, _ = repository.create_location(conn, LocationInput(
        description="Posto de resgate fictício · ReLife", kind="rescue_area",
        latitude=-29.771, longitude=-51.142,
    ))
    submissions = []
    for marker, action, description in (
        ("report", "MISSING_REPORTED", "Exercício fictício: família procura Marina Duarte."),
        ("sighting", "SIGHTED", "Exercício fictício: equipe registra possível avistamento de Marina Duarte."),
    ):
        source = {"supplied_by": "Família fictícia" if marker == "report" else "Equipe fictícia",
                  "classification": "Synthetic exercise"}
        payload = InitialSubmission.model_validate({
            "operator_id": operator.id,
            "person": {"name": "Marina Duarte (demo)", "age": {"informed": 29}},
            "record": {"content": description, "location_id": location.id, "source": source,
                       "traits": {"hair": "brown", "eyes": "brown", "clothing": "jaqueta azul",
                                  "height_cm": {"minimum": 165, "maximum": 165}}},
            "action": {"type": action, "location_id": location.id, "source": source},
        })
        submissions.append((payload, f"relife-rescue-exercise-v1-{marker}", submission_fingerprint(payload), None))
    report, sighting = repository.create_submission_batch(conn, submissions)
    detail = repository.person_details(conn, report.person_id)
    search = next(entry["action"] for entry in detail["actions"] if entry["action"].type == "MISSING_REPORTED")
    return {"person_code": detail["person"].code, "search_id": str(search.id),
            "report_id": str(sighting.record_id), "candidate_id": str(sighting.person_id)}
