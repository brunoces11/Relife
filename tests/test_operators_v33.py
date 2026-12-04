from fastapi.testclient import TestClient

from backend.main import app


def test_operator_photos_and_new_operator(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "operators.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as client:
        for path in ("/operators/doctor.png", "/operators/nurse.png"):
            response = client.get(path)
            assert response.status_code == 200
            assert response.content.startswith(b"\x89PNG\r\n\x1a\n")
        before = client.get("/api/operators").json()
        created = client.post("/api/operators", json={"declared_name": "Alex Morgan", "role": "Volunteer",
                              "location": "Central shelter", "email": "alex@example.com",
                              "phone": "+55 11 0000-0000"})
        assert created.status_code == 201
        after = client.get("/api/operators").json()
        assert len(after) == len(before) + 1
        assert any(item["id"] == created.json()["id"] for item in after)
