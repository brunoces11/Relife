import io
import json
import os
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend import repository
from backend.backup import create_backup, restore_backup
from backend.main import app


def test_offline_backup_restores_data_and_interrupted_upload(monkeypatch, tmp_path):
    graph = tmp_path / "original" / "graph"
    files = tmp_path / "original" / "attachments"
    graph.mkdir(parents=True)
    files.mkdir()
    database = graph / "relife.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(database))
    monkeypatch.setenv("RELIFE_ATTACHMENTS_PATH", str(files))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    image = io.BytesIO()
    Image.new("RGB", (3, 3), "red").save(image, "JPEG")
    picture = image.getvalue()
    copy = tmp_path / "copy"
    with TestClient(app) as client:
        op = client.post("/api/operators", json={"declared_name": "Pessoa fictícia"}).json()
        payload = {"operator_id": op["id"], "person": {"name": "ANA", "age": {"informed": 10}},
                   "record": {"content": "Relato fictício"}}
        form = [("payload", (None, json.dumps(payload))), ("attachments", ("foto.jpg", picture, "image/jpeg"))]
        headers = {"Idempotency-Key": "backup-phase12-key-0001"}
        probe = subprocess.run([sys.executable, "-m", "backend.backup", "create", str(copy)],
                               capture_output=True, text=True, timeout=30, env=os.environ.copy())
        assert probe.returncode != 0 and "Banco em uso" in probe.stderr
        assert not copy.exists()
        original = repository.set_submission_status
        monkeypatch.setattr(repository, "set_submission_status", lambda *args: (_ for _ in ()).throw(RuntimeError()))
        assert client.post("/api/submissions", files=form, headers=headers).status_code == 503
        monkeypatch.setattr(repository, "set_submission_status", original)
        staged = next((files / ".pending").iterdir())
        final = next(files.glob("*.jpg"))
        assert os.path.samefile(staged, final)

    create_backup(database, files, copy)
    restored = tmp_path / "restored"
    restore_backup(copy, restored)
    assert os.path.samefile(next((restored / "attachments" / ".pending").iterdir()),
                            next((restored / "attachments").glob("*.jpg")))
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(restored / "graph" / "relife.rl"))
    monkeypatch.setenv("RELIFE_ATTACHMENTS_PATH", str(restored / "attachments"))
    with TestClient(app) as recovered:
        result = recovered.post("/api/submissions", files=form, headers=headers)
        assert result.status_code == 201, result.text
        person_id = result.json()["person_id"]
        items = recovered.get("/api/people/" + person_id).json()["attachments"]
        assert recovered.get("/api/attachments/" + items[0]["id"]).content == picture
        assert len(recovered.get("/api/people").json()) == 1
    assert os.path.samefile(staged, final)  # a origem permaneceu intocada

    with pytest.raises(FileExistsError):
        restore_backup(copy, restored)
    next((copy / "attachments").glob("*.jpg")).write_bytes(b"corrompido")
    with pytest.raises(ValueError, match="divergente"):
        restore_backup(copy, tmp_path / "invalid")
    assert not (tmp_path / "invalid").exists()
