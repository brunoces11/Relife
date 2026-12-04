"""Exemplos do Dashboard persistidos no Relate, separados dos cadastros da operação."""

import json
from pathlib import Path

from backend.repository import _create, _get, _link, _transaction


DATASET_ID = "people-v44-latest22"
SOURCE = Path(__file__).with_name("dashboard_demo.json")


def ensure_dataset(conn):
    """Importa uma única vez; reiniciar não sobrescreve os dados persistidos."""
    def work():
        existing = conn.execute(
            "MATCH (d:DashboardDataset {id: $id}) RETURN d.id AS id", {"id": DATASET_ID}
        ).data()
        if existing:
            if len(existing) != 1:
                raise RuntimeError("Conjunto demonstrativo duplicado")
            return
        people = json.loads(SOURCE.read_text(encoding="utf-8"))
        _create(conn, "DashboardDataset", {"id": DATASET_ID, "synthetic": True, "count": len(people)})
        for person in people:
            _create(conn, "DashboardExample", person)
            _link(conn, "DashboardDataset", DATASET_ID, "HAS_EXAMPLE", "DashboardExample", person["id"])
    _transaction(conn, work)


def read_dataset(conn):
    dataset = _get(conn, "DashboardDataset", DATASET_ID)
    rows = conn.execute(
        "MATCH (d:DashboardDataset {id: $id})-[:HAS_EXAMPLE]->(p:DashboardExample) "
        "RETURN properties(p) AS props ORDER BY p.position DESC", {"id": DATASET_ID}
    ).data()
    return {"dataset": DATASET_ID, "synthetic": dataset["synthetic"],
            "people": [{**row["props"], "image": row["props"].get("image")} for row in rows]}
