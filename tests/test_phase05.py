import io
import json
import os
import subprocess
import sys
import wave
from concurrent.futures import ThreadPoolExecutor

import pytest
import av
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfWriter

from backend import attachments, repository
from backend.main import app


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "graph.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as instance:
        yield instance


def picture(color="red"):
    stream = io.BytesIO()
    Image.new("RGB", (3, 3), color).save(stream, "JPEG")
    return stream.getvalue()


def data(client):
    op = client.post("/api/operators", json={"declared_name": "Teste fictício"}).json()
    return {"operator_id": op["id"], "person": {"name": "ANA", "age": {"informed": 10}},
            "record": {"content": "Relato fictício"}}


def submit(client, payload, key, files):
    parts = [("payload", (None, json.dumps(payload), "application/json"))] + [
        ("attachments", item) for item in files]
    return client.post("/api/submissions", files=parts, headers={"Idempotency-Key": key})


def test_cleanup_continues_if_closing_a_full_file_fails(tmp_path):
    class FullStream:
        def close(self):
            raise OSError("sem espaço")

    paths = [tmp_path / "one.part", tmp_path / "two.part"]
    for path in paths:
        path.write_bytes(b"ficticio")
    receiver = attachments.Receiver(tmp_path)
    receiver.files = [{"stream": FullStream(), "path": path} for path in paths]
    receiver.cleanup()
    assert not any(path.exists() for path in paths)


def test_upload_download_and_idempotency(client):
    payload = data(client)
    files = [("../../foto.jpg", picture(), "image/jpeg"), ("outra.jpeg", picture("blue"), "image/jpeg")]
    first = submit(client, payload, "phase05-first-key-0001", files)
    assert first.status_code == 201, first.text
    response = first.json()
    assert submit(client, payload, "phase05-first-key-0001", files).json() == response
    assert submit(client, payload, "phase05-first-key-0001", [("foto.jpg", picture("blue"), "image/jpeg")]).status_code == 409
    items = client.get("/api/people/" + response["person_id"]).json()["attachments"]
    assert len(items) == 2
    assert {item["stored_name"].rsplit("_", 1)[1] for item in items} == {"1.jpg", "2.jpg"}
    assert all(item["status"] == "completed" and item["record_id"] == response["record_id"] for item in items)
    image = next(item for item in items if item["original_name"] == "foto.jpg")
    fetched = client.get("/api/attachments/" + image["id"])
    assert fetched.content == picture()
    assert fetched.headers["content-disposition"].startswith("attachment")
    assert fetched.headers["x-content-type-options"] == "nosniff"
    assert len(list((app.state.attachments_directory / ".pending").iterdir())) == 0
    assert len(list(app.state.attachments_directory.glob("*.jpg"))) == 2


def test_rejects_content_type_corruption_and_limits(client, monkeypatch):
    payload = data(client)
    for idx, part in enumerate([
        ("foto.png", picture(), "image/png"),
        ("foto.jpg", b"not a jpeg", "image/jpeg"),
        ("foto.jpg", picture()[:-20], "image/jpeg"),
        ("foto.jpg", picture(), "text/plain"),
        ("arquivo.txt", b"hello", "text/plain"),
    ]):
        assert submit(client, payload, f"invalid-phase05-key-{idx:04}", [part]).status_code == 422
    monkeypatch.setattr(attachments, "MAX_FILE", 10)
    assert submit(client, payload, "large-phase05-key-0001", [("x.jpg", picture(), "image/jpeg")]).status_code == 413
    assert client.get("/api/people").json() == []
    assert list((app.state.attachments_directory / ".pending").iterdir()) == []


def test_concurrent_retries_create_one_file(client):
    payload = data(client)
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda _: submit(client, payload, "parallel-phase05-key-01",
                                                   [("f.jpg", picture(), "image/jpeg")]), range(4)))
    assert all(response.status_code == 201 for response in responses), [r.text for r in responses]
    assert len({response.json()["id"] for response in responses}) == 1
    assert len(list(app.state.attachments_directory.glob("*.jpg"))) == 1
    assert list((app.state.attachments_directory / ".pending").iterdir()) == []


def test_failed_link_recovers_on_retry(client, monkeypatch):
    payload = data(client)
    original = attachments.os.link
    monkeypatch.setattr(attachments.os, "link", lambda *args: (_ for _ in ()).throw(OSError("fictitious")))
    result = submit(client, payload, "retry-phase05-key-0001", [("f.jpg", picture(), "image/jpeg")])
    assert result.status_code == 503
    monkeypatch.setattr(attachments.os, "link", original)
    result = submit(client, payload, "retry-phase05-key-0001", [("f.jpg", picture(), "image/jpeg")])
    assert result.status_code == 201, result.text
    assert len(client.get("/api/people").json()) == 1


def test_supported_formats(client, tmp_path):
    png = io.BytesIO()
    Image.new("RGB", (3, 3), "green").save(png, "PNG")
    wav = io.BytesIO()
    with wave.open(wav, "wb") as audio:
        audio.setparams((1, 2, 8000, 800, "NONE", "not compressed"))
        audio.writeframes(b"\0\0" * 800)
    pdf = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.write(pdf)
    video_path = tmp_path / "fixture.mp4"
    with av.open(str(video_path), "w") as output:
        stream = output.add_stream("mpeg4", rate=1)
        stream.width, stream.height, stream.pix_fmt = 16, 16, "yuv420p"
        frame = av.VideoFrame(16, 16, "rgb24")
        frame.planes[0].update(bytes(frame.planes[0].buffer_size))
        for packet in stream.encode(frame):
            output.mux(packet)
        for packet in stream.encode():
            output.mux(packet)
    parts = [("a.png", png.getvalue(), "image/png"), ("b.wav", wav.getvalue(), "audio/wav"),
             ("c.pdf", pdf.getvalue(), "application/pdf"), ("d.mp4", video_path.read_bytes(), "video/mp4")]
    result = submit(client, data(client), "formats-phase05-key-01", parts)
    assert result.status_code == 201, result.text
    items = client.get("/api/people/" + result.json()["person_id"]).json()["attachments"]
    assert {item["content_type"] for item in items} == {part[2] for part in parts}
    for item in items:
        assert client.get("/api/attachments/" + item["id"]).content == next(p[1] for p in parts if p[0] == item["original_name"])


def test_corrupt_completed_file_never_returns_success(client):
    payload = data(client)
    parts = [("f.jpg", picture(), "image/jpeg")]
    created = submit(client, payload, "corrupt-phase05-key-01", parts)
    item = client.get("/api/people/" + created.json()["person_id"]).json()["attachments"][0]
    (app.state.attachments_directory / item["stored_name"]).write_bytes(b"corrupted")
    assert client.get("/api/attachments/" + item["id"]).status_code == 503
    assert submit(client, payload, "corrupt-phase05-key-01", parts).status_code == 503


def test_database_commit_failure_after_link_recovers(client, monkeypatch):
    payload = data(client)
    original = repository.set_submission_status
    monkeypatch.setattr(repository, "set_submission_status", lambda *args: (_ for _ in ()).throw(RuntimeError("fictitious")))
    result = submit(client, payload, "database-phase05-key-1", [("f.jpg", picture(), "image/jpeg")])
    assert result.status_code == 503
    monkeypatch.setattr(repository, "set_submission_status", original)
    result = submit(client, payload, "database-phase05-key-1", [("f.jpg", picture(), "image/jpeg")])
    assert result.status_code == 201, result.text
    assert len(client.get("/api/people").json()) == 1


def test_foreign_file_is_not_overwritten_or_adopted(client, monkeypatch):
    payload = data(client)
    link = attachments.os.link
    def collide(stage, final):
        final.write_bytes(stage.read_bytes())
        link(stage, final)
    monkeypatch.setattr(attachments.os, "link", collide)
    result = submit(client, payload, "collision-phase05-key-1", [("f.jpg", picture(), "image/jpeg")])
    assert result.status_code == 503
    foreign = list(app.state.attachments_directory.glob("*.jpg"))
    assert len(foreign) == 1 and foreign[0].read_bytes() == picture()
    monkeypatch.setattr(attachments.os, "link", link)
    assert submit(client, payload, "collision-phase05-key-1", [("f.jpg", picture(), "image/jpeg")]).status_code == 409
    assert foreign[0].read_bytes() == picture()


def test_uncommitted_temporary_is_preserved_on_database_failure(client, monkeypatch):
    payload = data(client)
    original = repository._record
    monkeypatch.setattr(repository, "_record", lambda *args: (_ for _ in ()).throw(RuntimeError("fictitious")))
    assert submit(client, payload, "uncommitted-phase05-key", [("f.jpg", picture(), "image/jpeg")]).status_code == 503
    orphan = list((app.state.attachments_directory / ".pending").iterdir())
    assert len(orphan) == 1 and orphan[0].read_bytes() == picture()
    monkeypatch.setattr(repository, "_record", original)
    assert submit(client, payload, "uncommitted-phase05-key", [("f.jpg", picture(), "image/jpeg")]).status_code == 201
    assert orphan[0].read_bytes() == picture()


@pytest.mark.parametrize("point", ["before_link", "after_link", "after_commit"])
def test_restart_after_interruption(monkeypatch, tmp_path, point):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "restart.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    script = r'''
import io, json, os, sys
from PIL import Image
from fastapi.testclient import TestClient
from backend import attachments
from backend.main import app
with TestClient(app) as client:
    op = client.post('/api/operators', json={'declared_name': 'Pessoa ficticia'}).json()
    payload = {'operator_id': op['id'], 'person': {'name': 'ANA', 'age': {'informed': 10}}, 'record': {'content': 'Demo'}}
    print(json.dumps(payload), flush=True)
    image = io.BytesIO(); Image.new('RGB', (3,3), 'red').save(image, 'JPEG')
    link = attachments.os.link
    def interrupt(*args):
        if sys.argv[1] == 'after_link': link(*args)
        os._exit(0)
    if sys.argv[1] == 'after_commit':
        attachments.clean_completed_stage = lambda *args: os._exit(0)
    else:
        attachments.os.link = interrupt
    client.post('/api/submissions', files=[('payload', (None, json.dumps(payload))), ('attachments', ('f.jpg', image.getvalue(), 'image/jpeg'))], headers={'Idempotency-Key': 'restart-phase05-key-01'})
    raise AssertionError('interrupcao nao ocorreu')
'''
    process = subprocess.run([sys.executable, "-c", script, point], capture_output=True, text=True, timeout=30,
                             env=os.environ.copy())
    assert process.returncode == 0, process.stderr
    payload = json.loads(process.stdout.strip())
    with TestClient(app) as restarted:
        result = submit(restarted, payload, "restart-phase05-key-01", [("f.jpg", picture(), "image/jpeg")])
        assert result.status_code == 201, result.text
        assert len(restarted.get("/api/people").json()) == 1
        assert len(list(app.state.attachments_directory.glob("*.jpg"))) == 1
        assert list((app.state.attachments_directory / ".pending").iterdir()) == []
