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
        demo_report = client.post(
            "/api/submissions", files={"payload": (None, json.dumps(payload))},
            headers={"Idempotency-Key": "relife-school-notification-regression"},
        )
        assert demo_report.status_code == 201
        operational = client.get("/api/match/searches").json()["searches"]
        assert all(item["personId"] != demo_report.json()["person_id"] for item in operational)
        notices = client.get("/api/notifications").json()
        assert {item["target"] for item in notices if item["id"].startswith("match:")} == {item["id"] for item in operational}
        assert {"supply", "map", "match"} == {item["area"] for item in notices}
        assert any(item["target"] == search["id"] for item in notices)
        assert any(item["target"] == report.json()["record_id"] and item["location_id"] == location_id for item in notices)
        assert any(item["target"] == created.json()["id"] for item in notices)
        assert len(notices) == len({item["id"] for item in notices})


def test_match_score_notification_tracks_candidates_and_closed_search(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "score-notification.rl"))
    with TestClient(app) as client:
        operator = client.post("/api/operators", json={"declared_name": "Operador"}).json()["id"]
        traits = {"sex": "female", "hair": "castanho", "eyes": "castanhos", "glass": True,
                  "build": "media", "clothing": "azul", "height_cm": {"minimum": 130, "maximum": 130},
                  "weight_kg": {"minimum": 30, "maximum": 30}}

        def submit(key, missing):
            payload = {"operator_id": operator, "person": {"name": "Ana Silva", "age": {"informed": 9}},
                       "record": {"content": "Relato", "traits": traits}}
            if missing:
                payload["action"] = {"type": "MISSING_REPORTED", "source": {"supplied_by": "Ficha"}}
            response = client.post("/api/submissions", files={"payload": (None, json.dumps(payload))},
                                   headers={"Idempotency-Key": key})
            assert response.status_code == 201, response.text
            return response.json()

        target = submit("score-alert-target-0001", True)
        candidate = submit("score-alert-candidate-01", False)
        search = next(item for item in client.get("/api/match/searches").json()["searches"]
                      if item["personId"] == target["person_id"])
        rows = client.get(f"/api/match/searches/{search['id']}/candidates").json()["items"]
        lead = next(item for item in rows if item["id"] == candidate["person_id"])
        assert lead["score_alert"] and lead["score_percent"] > 80
        notice_id = f"match-score:{search['id']}:{candidate['person_id']}"
        notices = client.get("/api/notifications").json()
        alert = next(item for item in notices if item["id"] == notice_id)
        assert alert["target"] == search["id"]
        assert f"{lead['score_percent']:.2f}%" in alert["detail"]
        assert client.get("/api/notifications").json() == notices
        response = client.post(f"/api/match/searches/{search['id']}/confirm",
                               json={"candidate_id": candidate["person_id"], "operator_id": operator,
                                     "reason": "Revisado", "source": "Ficha"},
                               headers={"Idempotency-Key": "score-alert-confirm-0001"})
        assert response.status_code == 200, response.text
        assert all(item["id"] != notice_id for item in client.get("/api/notifications").json())


def test_rescue_exercise_produces_ranked_lead_without_confirming_identity(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "rescue.rl"))
    monkeypatch.setenv("RELIFE_SCHOOL_DEMO_ENABLED", "true")
    with TestClient(app) as client:
        response = client.post("/api/demo/rescue-exercise")
        assert response.status_code == 200, response.text
        ids = response.json()
        assert client.post("/api/demo/rescue-exercise").json() == ids
        search = client.get(f'/api/match/searches/{ids["search_id"]}/candidates?auto=true').json()
        assert search["items"][0]["id"] == ids["candidate_id"]
        assert search["items"][0]["high_relevance"]
        assert not client.get("/api/match/searches").json()["confirmed"]
        assert any(record["record"]["id"] == ids["report_id"]
                   for record in client.get("/api/map-records").json()["items"])
        timeline = client.post("/api/graph/queries/person-timeline",
                               json={"parameters": {"person_code": ids["person_code"]}})
        assert timeline.status_code == 200 and timeline.json()["count"] >= 2
