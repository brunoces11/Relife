import json

from fastapi.testclient import TestClient

from backend.main import app


def test_requests_and_missing_reports_feed_notifications(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "interaction.rl"))
    monkeypatch.setenv("RELIFE_SCHOOL_DEMO_ENABLED", "true")
    with TestClient(app) as client:
        assert client.get("/api/notifications").json() == []
        assert client.post("/api/demo/supply-requests").json() == {"inserted": 3}
        assert client.post("/api/demo/supply-requests").json() == {"inserted": 0}
        supplies = client.get("/api/supplies").json()
        assert len(supplies) == 3
        location_id = supplies[0]["location_id"]
        assert location_id and all(item["requested"] and item["location_id"] == location_id for item in supplies)

        request = {"item": "Soro fictício", "quantity": 3, "unit": "un", "location": supplies[0]["location"],
                   "location_id": location_id, "requested": True}
        created = client.post("/api/supplies", json=request)
        assert created.status_code == 201, created.text
        assert client.post("/api/supplies", json={**request, "location_id": None}).status_code == 422

        operator = client.post("/api/operators", json={"declared_name": "Operador Fictício"}).json()["id"]
        source = {"supplied_by": "Field data"}
        payload = {"operator_id": operator, "person": {"name": "Joana Ribeiro", "age": {"informed": 23}},
                   "record": {"content": "Relato fictício", "location_id": location_id, "source": source},
                   "action": {"type": "MISSING_REPORTED", "source": source}}
        report = client.post("/api/submissions", files={"payload": (None, json.dumps(payload))},
                             headers={"Idempotency-Key": "interaction-quick-search-01"})
        assert report.status_code == 201, report.text
        search = next(item for item in client.get("/api/match/searches").json()["searches"]
                      if item["personId"] == report.json()["person_id"])
        notices = client.get("/api/notifications").json()
        assert {"supply", "map", "match"} == {item["area"] for item in notices}
        assert any(item["target"] == search["id"] for item in notices)
        assert any(item["target"] == report.json()["record_id"] for item in notices)
        assert any(item["target"] == created.json()["id"] for item in notices)
        assert len(notices) == len({item["id"] for item in notices})
