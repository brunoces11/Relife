import io
import json

from fastapi.testclient import TestClient
from PIL import Image

from backend import attachments
from backend.main import app


def test_integrated_views_and_attachments_survive_restart(monkeypatch, tmp_path):
    """O mesmo cadastro alimenta as três projeções e mantém suas origens."""
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "integration.rl"))
    monkeypatch.setenv("RELIFE_ATTACHMENTS_PATH", str(tmp_path / "attachments"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    monkeypatch.setenv("RELIFE_GOOGLE_MAPS_API_KEY", "")
    image = io.BytesIO()
    Image.new("RGB", (3, 3), "red").save(image, "JPEG")
    content = image.getvalue()

    with TestClient(app) as client:
        operator = client.post("/api/operators", json={"declared_name": "Operador fictício"}).json()
        payload = {
            "operator_id": operator["id"],
            "person": {"characteristics": ["óculos"], "age": {"estimated_min": 8, "estimated_max": 12}},
            "record": {"content": "Relato fictício", "occurred_at": "2026-01-02T10:00:00Z",
                       "time_precision": "approximate", "location": {"description": "Tenda C3",
                       "latitude": -23.5, "longitude": -46.6}, "location_context": "vista"},
        }
        parts = [("payload", (None, json.dumps(payload), "application/json")),
                 ("attachments", ("../../foto.jpg", content, "image/jpeg")),
                 ("attachments", ("outra.jpg", content, "image/jpeg"))]
        headers = {"Idempotency-Key": "phase11-integrated-0001"}
        response = client.post("/api/submissions", files=parts, headers=headers)
        assert response.status_code == 201, response.text
        submission = response.json()
        assert client.post("/api/submissions", files=parts, headers=headers).json() == submission
        person_id, record_id = submission["person_id"], submission["record_id"]
        path = "/api/people/" + person_id
        before = client.get(path).json()
        assert " | NI_ÓCULOS | 08A12" in before["person"]["reference"]
        code = before["person"]["code"]
        assert {a["stored_name"] for a in before["attachments"]} == {f"{code}_1.jpg", f"{code}_2.jpg"}
        assert {a["original_name"] for a in before["attachments"]} == {"foto.jpg", "outra.jpg"}
        edit = {"expected_revision": 1, "identification": {"name": "ANA",
                "identified_at": "2026-01-03T12:00:00Z", "source": {"supplied_by": "Fonte fictícia"},
                "operator_id": operator["id"]}, "age": {"informed": 10}}
        assert client.patch(path, json=edit).status_code == 200
        assert client.patch(path, json=edit).status_code == 409
        older = {"operator_id": operator["id"], "record": {"content": "Relato ocorrido antes",
                 "occurred_at": "2026-01-01T10:00:00Z", "time_precision": "exact",
                 "location": {"description": "Tenda A"}, "location_context": "origem"}}
        added = client.post(path + "/records", json=older,
                            headers={"Idempotency-Key": "phase11-older-record-01"})
        assert added.status_code == 201, added.text

    with TestClient(app) as restarted:
        detail = restarted.get(path).json()
        assert detail["person"]["code"] == code
        assert detail["person"]["reference"] == f"{code} | I_ANA | 10A"
        assert detail["previous_revisions"][0]["reference"] == before["person"]["reference"]
        assert {r["id"] for r in detail["records"]} == {record_id, added.json()["record_id"]}
        assert next(r for r in detail["records"] if r["id"] == added.json()["record_id"])["occurred_at"].startswith("2026-01-01")
        assert all(restarted.get("/api/attachments/" + a["id"]).content == content for a in detail["attachments"])
        table = restarted.get("/api/people/table").json()["items"]
        assert len(table) == 1 and table[0]["person"]["id"] == person_id
        assert table[0]["person"]["reference"] == detail["person"]["reference"]
        graph = restarted.get("/api/graph").json()
        nodes = {n["id"]: n for n in graph["nodes"]}
        assert nodes[person_id]["label"] == detail["person"]["reference"]
        assert record_id in nodes and added.json()["record_id"] in nodes
        mapped = restarted.get("/api/map-records").json()["items"]
        assert len(mapped) == 1 and mapped[0]["person_id"] == person_id
        assert mapped[0]["record"]["id"] == record_id and mapped[0]["reference"] == detail["person"]["reference"]
        assert (mapped[0]["location"]["latitude"], mapped[0]["location"]["longitude"]) == (-23.5, -46.6)
        assert restarted.get("/api/maps/config").json() == {"browser_key": ""}


def test_paths_and_sensitive_files_not_served(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "private.rl"))
    monkeypatch.setenv("RELIFE_ATTACHMENTS_PATH", str(tmp_path / "attachments"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as client:
        for path in ("/.env", "/AGENTS.md", "/backend/main.py", "/data/private.rl",
                     "/%2e%2e/AGENTS.md", "/maps/%2e%2e/AGENTS.md",
                     "/api/attachments/%2e%2e%2fAGENTS.md", "/api/attachments/not-a-uuid"):
            assert client.get(path).status_code in (404, 422), path


def test_upload_count_and_total_request_limits_leave_no_records(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "limits.rl"))
    monkeypatch.setenv("RELIFE_ATTACHMENTS_PATH", str(tmp_path / "attachments"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    image = io.BytesIO()
    Image.new("RGB", (3, 3), "red").save(image, "JPEG")
    with TestClient(app) as client:
        operator = client.post("/api/operators", json={"declared_name": "Teste fictício"}).json()
        payload = {"operator_id": operator["id"], "person": {"name": "ANA", "age": {"informed": 10}},
                   "record": {"content": "Relato fictício"}}
        part = ("attachments", ("foto.jpg", image.getvalue(), "image/jpeg"))
        data = [("payload", (None, json.dumps(payload), "application/json"))]
        response = client.post("/api/submissions", files=data + [part] * (attachments.MAX_FILES + 1),
                               headers={"Idempotency-Key": "phase11-many-files-0001"})
        assert response.status_code == 422
        monkeypatch.setattr(attachments, "MAX_REQUEST", 512)
        response = client.post("/api/submissions", files=data + [part],
                               headers={"Idempotency-Key": "phase11-total-limit-001"})
        assert response.status_code == 413
        assert client.get("/api/people").json() == []
        assert list((app.state.attachments_directory / ".pending").iterdir()) == []
