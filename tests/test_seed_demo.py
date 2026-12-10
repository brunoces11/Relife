import asyncio
import json

from fastapi.testclient import TestClient

from backend.main import app
from scripts.seed_demo import DATASETS, run


def test_offline_graph_dataset_is_explicit_synthetic_and_idempotent(monkeypatch, tmp_path):
    database = tmp_path / "relife-demo.rl"
    asyncio.run(run(database, "graph-operations"))
    asyncio.run(run(database, "graph-operations"))
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(database))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")

    assert all(
        json.loads(path.read_text(encoding="utf-8")).get("synthetic") is True
        if name == "graph-operations"
        else json.loads(path.read_text(encoding="utf-8"))["dataset"]["synthetic"] is True
        for name, path in DATASETS.items()
    )

    with TestClient(app) as client:
        assert client.get("/api/people").status_code == 200
        assert len(client.get("/api/people").json()) == 5
        assert len(client.get("/api/dashboard/people").json()["people"]) == 22
        assert client.get("/api/graph/queries").json()

        def run_query(query_id):
            response = client.post(
                f"/api/graph/queries/{query_id}", json={"parameters": {}}
            )
            assert response.status_code == 200, response.text
            return response.json()

        assert run_query("people-count")["rows"] == [{"People": 5}]
        assert run_query("active-searches")["count"] == 1
        active = run_query("active-care-shelter")
        assert active["count"] == 1
        assert [row["Situation"] for row in active["rows"]] == ["CARE"]
        assert run_query("transfers-awaiting-arrival")["count"] == 1
        assert run_query("review-decisions")["count"] == 2
        assert run_query("unidentified-people")["count"] == 3
