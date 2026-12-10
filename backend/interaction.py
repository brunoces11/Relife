"""Read-side activity feed and the opt-in supply demonstration dataset."""

import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from backend import person_match, repository
from backend.contracts import Location, Supply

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
        "RETURN r.id AS id, r.received_at AS time, l.description AS label "
        "ORDER BY r.received_at DESC LIMIT 100"
    ).data():
        entries.append({"id": f"map:{row['id']}", "area": "map", "label": row["label"],
                        "detail": "Registro de campo com localização", "created_at": row["time"],
                        "target": row["id"]})
    closed_searches = {row["id"] for row in conn.execute(
        "MATCH (c:Action {type: 'SEARCH_CLOSED', confirmation: 'confirmed'})-[:CLOSES_SEARCH_FOR]->(s:Action) "
        "RETURN s.id AS id"
    ).data()}
    for row in conn.execute(
        "MATCH (a:Action {type: 'MISSING_REPORTED'})-[:CONCERNS]->(p:Person) "
        "WHERE a.confirmation <> 'retracted' "
        "RETURN a.id AS id, a.received_at AS time, p.code AS label "
        "ORDER BY a.received_at DESC LIMIT 100"
    ).data():
        if row["id"] in closed_searches:
            continue
        entries.append({"id": f"match:{row['id']}", "area": "match", "label": row["label"],
                        "detail": "Desaparecimento informado", "created_at": row["time"],
                        "target": row["id"]})
    entries.extend(match_alerts.get(conn) if match_alerts is not None else person_match.score_notifications(conn))
    return sorted(entries, key=lambda item: (datetime.fromisoformat(item["created_at"]), item["id"]), reverse=True)


def import_supply_demo(conn):
    dataset = json.loads(DATASET.read_text(encoding="utf-8"))

    def insert():
        location = Location(
            id=uuid5(NAMESPACE_URL, "relife/demo/supply/location-v1"),
            operational_role="shelter", is_catalog=True, **dataset["location"],
        )
        if not conn.execute("MATCH (l:Location {id: $id}) RETURN l.id AS id",
                            {"id": str(location.id)}).data():
            repository._create(conn, "Location", repository._props(location))
        inserted = 0
        for index, data in enumerate(dataset["requests"]):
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

    return repository._transaction(conn, insert)
