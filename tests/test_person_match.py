from io import BytesIO
import json

from PIL import Image

from fastapi.testclient import TestClient

from backend.main import app
from backend.contracts import Age, ObservedTraits
from backend.person_match import _compare


def test_percent_score_bounds_and_alert_boundary():
    from backend.person_match import _score_display

    assert _score_display(-26) == {"score_percent": 0, "score_alert": False}
    assert _score_display(48) == {"score_percent": 100, "score_alert": True}
    assert _score_display(56) == {"score_percent": 100, "score_alert": True}
    assert _score_display(33.2) == {"score_percent": 80, "score_alert": False}
    assert _score_display(33.21) == {"score_percent": 80.01, "score_alert": True}


def test_score_alerts_use_active_searches_and_same_comparison(monkeypatch):
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from uuid import uuid4
    from backend import person_match

    def profile(name):
        return {"id": uuid4(), "code": name, "name": name, "age": Age(informed=9),
                "observations": ObservedTraits(sex="female", hair="brown", eyes="brown", glass=True,
                                               height_cm={"minimum": 130, "maximum": 130},
                                               weight_kg={"minimum": 30, "maximum": 30},
                                               build="medium", clothing="blue"),
                "observation_sources": {}, "location": "school", "searches": []}

    target, candidate = profile("Maria Julia"), profile("Maria Julia")
    search = SimpleNamespace(action_id=uuid4(), received_at=datetime.now(timezone.utc))
    target["searches"] = [search]
    monkeypatch.setattr(person_match, "_snapshot", lambda _conn: {target["id"]: target, candidate["id"]: candidate})
    monkeypatch.setattr(person_match, "_decisions", lambda _conn: [])
    alerts = person_match.score_notifications(None)
    assert len(alerts) == 1
    assert alerts[0]["id"] == f"match-score:{search.action_id}:{candidate['id']}"
    assert alerts[0]["target"] == str(search.action_id)
    assert "100.00%" in alerts[0]["detail"]
    target["searches"] = []
    assert person_match.score_notifications(None) == []


def test_score_alerts_cache_invalidates_on_revision(monkeypatch):
    from backend import interaction

    revision = [1]
    calls = []
    monkeypatch.setattr(interaction.repository, "data_revision", lambda _conn: revision[0])
    monkeypatch.setattr(interaction.person_match, "score_notifications", lambda _conn: calls.append(revision[0]) or list(calls))
    cache = interaction.MatchAlertCache()
    assert cache.get(None) == [1]
    assert cache.get(None) == [1]
    revision[0] = 2
    assert cache.get(None) == [1, 2]
    assert calls == [1, 2]


def test_scoring_and_high_relevance():
    def profile(name=None, years=10, **traits):
        return {"name": name, "age": Age(informed=years), "observations": ObservedTraits(**traits),
                "observation_sources": {}, "location": None}

    target = profile("Ana Silva", sex="female", hair="castanho", eyes="castanhos", glass=True,
                     height_cm={"minimum": 130, "maximum": 130}, weight_kg={"minimum": 20, "maximum": 20})
    candidate = profile("Ana", sex="female", hair="castanho", eyes="castanhos", glass=True,
                        height_cm={"minimum": 135, "maximum": 135}, weight_kg={"minimum": 25, "maximum": 25})
    result = _compare(target, candidate)
    evidence = {item["field"]: item["points"] for item in result["evidence"]}
    assert evidence["name"] == 8 and evidence["sex"] == 6 and evidence["glass"] == 3
    assert 1 < evidence["weight_kg"] < 1.1 and 3 < evidence["height_cm"] < 3.2
    assert result["high_relevance"] and result["eligible"]
    assert _compare(profile("Ana Silva"), profile("ana silva"))["evidence"][0]["points"] == 10
    assert _compare(profile("Ana"), profile("ANA"))["evidence"][0]["points"] == 8
    assert _compare(profile(glass=False), profile(glass=False))["evidence"][4]["points"] == 0
    assert _compare(profile(glass=True), profile(glass=False))["evidence"][4]["points"] == 0
    assert not _compare(profile("Ana"), profile("Ana"))["high_relevance"]


def test_measurements_are_symmetric_and_uncertainty_reduces_score():
    def profile(weight):
        return {"name": None, "age": Age(informed=10), "observations": ObservedTraits(weight_kg=weight),
                "observation_sources": {}, "location": None}
    exact = profile({"minimum": 30, "maximum": 30})
    interval = profile({"minimum": 28, "maximum": 32})
    point = lambda result: next(e["points"] for e in result["evidence"] if e["field"] == "weight_kg")
    assert point(_compare(exact, exact)) == 4
    assert 0 < point(_compare(interval, interval)) < 4
    assert point(_compare(exact, interval)) == point(_compare(interval, exact))
    tiny = profile({"minimum": 5e-324, "maximum": 5e-324})
    assert point(_compare(tiny, tiny)) == 4


def test_broad_age_ranges_do_not_receive_full_age_points():
    def profile(age):
        return {"name": None, "age": age, "observations": None, "observation_sources": {}, "location": None}
    def points(result):
        return next(item["points"] for item in result["evidence"] if item["field"] == "age")
    broad = profile(Age(estimated_min=0, estimated_max=130))
    moderate = profile(Age(estimated_min=0, estimated_max=20))
    assert points(_compare(broad, broad)) == 0
    assert points(_compare(moderate, moderate)) == 3


def test_operational_match_confirmation_and_reversal(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "match-test.rl"))
    endpoint = "/api/match/searches"
    with TestClient(app) as client:
        operator = client.post("/api/operators", json={"declared_name": "Operador de teste"}).json()

        def submit(identifier, years, traits, *, missing=False):
            payload = {
                "operator_id": operator["id"],
                "person": {"name": identifier, "age": {"informed": years}},
                "record": {"content": "Registro de teste", "traits": traits},
            }
            if missing:
                payload["action"] = {"type": "MISSING_REPORTED", "source": {"supplied_by": "Ficha de teste"}}
            files = {"payload": (None, json.dumps(payload))}
            if missing:
                image = BytesIO()
                Image.new("RGB", (4, 4), "blue").save(image, "PNG")
                files["attachments"] = ("portrait.png", image.getvalue(), "image/png")
            response = client.post("/api/submissions", files=files,
                                   headers={"Idempotency-Key": f"match-test-person-{identifier}"})
            assert response.status_code == 201, response.text
            return response.json()

        target = submit("A", 10, {"hair": "Castanho", "glass": False, "sex": "female"}, missing=True)
        lead = submit("B", 11, {"hair": "Castanho", "glass": False, "sex": "male"})
        outsider = submit("C", 70, {"hair": "Castanho"})
        search = client.get(endpoint).json()["searches"][0]
        assert search["personId"] == target["person_id"]
        search_url = f"{endpoint}/{search['id']}"
        results = client.get(search_url + "/candidates").json()
        assert results["total"] == 2
        portrait = client.get(f"/api/attachments/{results['target']['photo_attachment_id']}?inline=true")
        assert portrait.status_code == 200
        assert portrait.headers["content-type"] == "image/png"
        assert portrait.headers["content-disposition"].startswith("inline")
        assert portrait.content.startswith(b"\x89PNG")
        assert [item["id"] for item in results["items"]] == [lead["person_id"]]
        assert results["items"][0]["high_relevance"] is False
        assert next(item for item in results["items"][0]["evidence"] if item["field"] == "glass")["candidate"] is False
        manual = client.get(search_url + "/candidates?auto=false&trait=hair&value=castanho").json()
        assert {item["id"] for item in manual["items"]} == {lead["person_id"], outsider["person_id"]}
        first_page = client.get(search_url + "/candidates?auto=false&limit=1&page=1").json()
        second_page = client.get(search_url + "/candidates?auto=false&limit=1&page=2").json()
        assert first_page["count"] == second_page["count"] == 2
        assert {first_page["items"][0]["id"], second_page["items"][0]["id"]} == {lead["person_id"], outsider["person_id"]}
        assert client.get(search_url + "/candidates?limit=20").json()["limit"] == 20
        assert client.get(search_url + "/candidates?limit=50").json()["limit"] == 50
        assert client.get(search_url + "/candidates?limit=51").status_code == 422
        overlapping = client.get(search_url + "/candidates?auto=false&age_match=different&evidence=appearance").json()
        assert overlapping["count"] == 2
        assert client.get(search_url + "/candidates?auto=false&age_match=compatible").json()["count"] == 0
        assert client.get(search_url + "/candidates?auto=false&evidence=measurements").json()["count"] == 0
        body = {"candidate_id": lead["person_id"], "operator_id": operator["id"],
                "reason": "Vínculo revisado", "source": "Ficha de teste"}
        headers = {"Idempotency-Key": "match-test-confirm-0001"}
        confirmed = client.post(search_url + "/confirm", json=body, headers=headers)
        assert confirmed.status_code == 200, confirmed.text
        assert client.post(search_url + "/confirm", json=body, headers=headers).json() == confirmed.json()
        assert client.get(endpoint).json()["missing"] == 0
        assert client.get(endpoint).json()["located"] == 1
        match_id = confirmed.json()["id"]
        assert client.post(f"/api/match/decisions/{match_id}/contest", json={
            "operator_id": operator["id"], "reason": "Contestação", "source": "Nova fonte"
        }).status_code == 200
        assert client.get(endpoint).json()["history"][0]["state"] == "contested"
        assert client.post(f"/api/match/decisions/{match_id}/reverse", json={
            "operator_id": operator["id"], "reason": "Revisão", "source": "Nova fonte"
        }).status_code == 200
        reopened = client.get(endpoint).json()
        assert reopened["missing"] == 1 and reopened["located"] == 0
        assert len(reopened["history"][0]["decisions"]) == 3
        assert len(client.get("/api/people").json()) == 3
