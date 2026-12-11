import json

import pytest
from fastapi.testclient import TestClient

from backend import demo_store
from backend.main import app


def test_conform_review_import_is_durable_and_scoped(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "combined.rl"))
    path = "/api/demo/conform"
    headers = {"X-Relife-Demo-Review-Key": "a" * 64}
    with TestClient(app) as client:
        graph = client.get(path).json()
        assert graph["synthetic"]
        case_id = graph["cases"][0]["id"]
        ranks = client.get(f"{path}/rank/{case_id}").json()
        for case in graph["cases"]:
            response = client.get(f"{path}/rank/{case['id']}")
            assert response.status_code == 200
            assert response.json() == demo_store.ranks(graph, case["id"])
        assert ranks and all(item["score"] == sum(row["weight"] for row in item["evidence"]) for item in ranks)
        entry = {"caseId": case_id, "recordId": ranks[0]["id"], "decision": "Under review",
                 "reason": "Check the original source", "at": "2026-12-08T12:00:00Z"}
        invalid = {**entry, "recordId": "unknown"}
        response = client.post(f"{path}/reviews", json=[entry, invalid, entry], headers=headers).json()
        assert response == {"audit": [entry], "pending": [1]}
        assert client.get("/api/graph").json()["nodes"] == []
        stats = client.get("/api/demo/stats").json()
        assert [item["value"] for item in stats] == [100, 33, 22, 19, 15, 7, 6, 8]
        assert len(client.get("/api/demo/stats/people-discharged").json()) == 22
    with TestClient(app) as client:
        assert client.get(f"{path}/reviews", headers=headers).json() == [entry]
        assert client.get(f"{path}/reviews", headers={"X-Relife-Demo-Review-Key": "b" * 64}).json() == []
        assert client.get(path).json() == graph


def test_migration_rolls_back_then_refuses_content_conflicts(tmp_path, monkeypatch):
    import relate

    conn = relate.connect(str(tmp_path / "combined.rl"))
    fixture = tmp_path / "conform.json"
    fixture.write_bytes((demo_store.ROOT / demo_store.SOURCES[demo_store.KEY]).read_bytes())
    monkeypatch.setitem(demo_store.SOURCES, demo_store.KEY, str(fixture))
    original = demo_store.load_conform

    def fail(conn, document):
        original(conn, document)
        raise RuntimeError("interrupted")

    monkeypatch.setattr(demo_store, "load_conform", fail)
    with pytest.raises(RuntimeError, match="interrupted"):
        demo_store.migration(conn)
    assert demo_store.items(conn, "people") == []
    monkeypatch.setattr(demo_store, "load_conform", original)
    demo_store.migration(conn)
    demo_store.migration(conn)
    document = json.loads(fixture.read_text())
    document["people"][0]["name"] = "conflicting version"
    fixture.write_text(json.dumps(document))
    with pytest.raises(RuntimeError, match="Conflicting demonstration dataset"):
        demo_store.migration(conn)
    assert len(demo_store.items(conn, "people")) == 100
    conn.close()
