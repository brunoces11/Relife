import asyncio
import os
import socket
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
import relate
import uvicorn
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend import repository
from backend.config import Settings
from backend.contracts import LocationInput, MapAnchorInput
from backend.main import app
from backend.storage import Storage


@pytest.fixture
def configured(monkeypatch, tmp_path):
    path = tmp_path / "graph.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(path))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    return path


def test_config_defaults_to_shared_disk_path_and_rejects_invalid_paths(monkeypatch, tmp_path):
    monkeypatch.delenv("RELIFE_DATABASE_PATH", raising=False)
    assert Settings(_env_file=None).database_path == Settings.model_fields['database_path'].default
    for path in (":memory:", "relative.rl", str(tmp_path / "missing" / "graph.rl")):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, database_path=path)


def test_dotenv_rejects_non_durable_mode(monkeypatch, tmp_path):
    monkeypatch.delenv("RELATE_DURABILITY_MODE", raising=False)
    env_file = tmp_path / ".env"
    env_file.write_text("RELATE_DURABILITY_MODE=snapshot\n", encoding="utf-8")
    with pytest.raises(ValidationError):
        Settings(_env_file=env_file, database_path=tmp_path / "graph.rl")


def test_routes_and_static_allowlist(configured):
    with TestClient(app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        assert client.get("/ready").json() == {"status": "ready"}
        match = client.get("/conform-demo/")
        assert 'href="./style_v59.css"' in match.text
        assert 'src="./app-v59.js?revision=59"' in match.text
        assert client.get("/conform-demo/style_v59.css").status_code == 200
        assert client.get("/conform-demo/app-v59.js").status_code == 200
        assert client.get("/conform-demo/maria-julia-synthetic.png").status_code == 200
        assert 'src="./operators/operators_v49.js"' in client.get("/dashboard").text
        assert 'src="./app_v117.js?revision=117"' in client.get("/dashboard").text
        assert 'src="./maps/demo_v117.js"' in client.get("/dashboard").text
        assert client.get("/index_v116.html").status_code == 200
        assert client.get("/maps/demo_v116.js").status_code == 200
        assert client.get("/index_v115.html").status_code == 200
        assert client.get("/maps/demo_v115.js").status_code == 200
        assert client.get("/app_v108.js").status_code == 200
        assert client.get("/images/community-18_aline.png").headers["content-type"] == "image/png"
        assert client.get("/app_v102.js").status_code == 200
        assert 'src="/match/operational_v102.js"' in client.get("/conform-demo/index_v81.html").text
        assert client.get("/match/operational_v102.js").status_code == 200
        integrated_match = client.get("/conform-demo/index_v74.html")
        assert 'src="/match/operational_v81.js"' in integrated_match.text
        assert client.get("/match/operational_v81.js").status_code == 200
        assert client.get("/conform-demo/index_v72.html").status_code == 200
        for resource in ("/maps/demo_v79.js", "/ontology/ontology.js", "/export/export.js",
                         "/people-dashboard/stats_v74.js", "/chat-sidebar/chat-sidebar_v80.js"):
            assert client.get(resource).status_code == 200
        embedded_match = client.get("/conform-demo/index_v60.html")
        assert 'src="./app-v60.js?revision=60"' in embedded_match.text
        assert client.get("/conform-demo/app-v60.js").status_code == 200
        assert 'src="./people-dashboard/people_v110.js"' in client.get("/dashboard").text
        assert 'href="./people-dashboard/people_v51.css"' in client.get("/dashboard").text
        assert 'src="./tabular/tabular_v110.js"' in client.get("/dashboard").text
        assert client.get("/tabular/tabular_v97.js").status_code == 200
        assert 'Demonstração pública: use somente dados fictícios.' not in client.get("/tabular/tabular_v97.js").text
        assert 'src="./maps/demo_v117.js"' in client.get("/dashboard").text
        assert client.get("/maps/demo_v96.js").status_code == 200
        assert client.get("/maps/demo_v96.css").status_code == 200
        assert 'src="./maps/demo_v95.js"' in client.get("/index_v95.html").text
        assert client.get("/maps/demo_v95.js").status_code == 200
        assert 'src="./graph/graph_v117.js"' in client.get("/dashboard").text
        assert 'src="./ontology/ontology_v104.js"' in client.get("/dashboard").text
        assert 'href="./ontology/ontology_v94.css"' in client.get("/dashboard").text
        assert client.get("/ontology/ontology_v94.js").status_code == 200
        assert client.get("/ontology/ontology_v103.js").status_code == 200
        assert client.get("/ontology/ontology_v104.js").status_code == 200
        assert client.get("/ontology/ontology_v94.css").status_code == 200
        assert 'src="/import-assets/app_v10.js"' in client.get("/import").text
        assert client.get("/people-dashboard/people_v45.js").status_code == 200
        assert client.get("/people-dashboard/people_v42.js").status_code == 200
        assert client.get("/people-dashboard/people_v42.css").status_code == 200
        assert 'src="./chat-sidebar/chat-sidebar_v117.js"' in client.get("/dashboard").text
        assert client.get("/chat-sidebar/chat-sidebar_v89.js").status_code == 200
        assert 'class="command-bar"' not in client.get("/app_v30.js").text
        assert 'const collapsedWidth = 32.4;' in client.get("/chat-sidebar/chat-sidebar_v30.js").text
        assert "<span>RELIFE<small>connect to find</small></span>" in client.get("/app_v23.js").text
        assert "/conform-demo/?" in client.get("/app_v23.js").text
        assert "How it works" in client.get("/app_v23.js").text
        assert 'data-action="Supply"' in client.get("/app_v23.js").text
        assert "RL-1055" in client.get("/relife-intro.js").text
        assert client.get("/relife-intro.css").status_code == 200
        assert 'Cadastro de demonstração' in client.get("/import").text
        for path in ("/styles_v2.css", "/app_v5.js", "/app_v7.js", "/target-mode/target-mode.css",
                     "/target-mode/target-mode.js", "/style-guide/", "/styles.css", "/app.js",
                     "/import-assets/styles.css", "/import-assets/app.js", "/import-assets/app_v1.js",
                     "/app_v8.js", "/app_v40.js", "/app_v41.js", "/app_v42.js", "/app_v43.js", "/app_v44.js", "/tabular/tabular_v50.js",
                     "/tabular/tabular_v50.css", "/people-dashboard/people_v50.css",
                     "/people-dashboard/people_v50.js", "/graph/graph_v50.js",
                     "/maps/demo_v50.js", "/relife-intro-v50.js", "/import-assets/app_v7.js",
                     "/index_v51.html", "/index_v52.html", "/index_v53.html",
                     "/index_v54.html", "/index_v55.html", "/index_v56.html", "/index_v57.html", "/index_v58.html", "/index_v59.html",
                     "/tabular/tabular_v51.js", "/tabular/tabular_v52.js",
                     "/people-dashboard/people_v51.js", "/import-assets/app_v8.js",
                     "/people-dashboard/people_v52.js", "/people-dashboard/people_v51.css",
                     "/maps/demo_v51.js",
                     "/graph/graph_v51.js", "/graph/graph_v52.js", "/graph/graph_v15.css",
                     "/chat-sidebar/chat-sidebar_v50.js", "/chat-sidebar/chat-sidebar_v51.js",
                     "/tabular/tabular.js", "/tabular/tabular.css", "/assistant.css"):
            assert client.get(path).status_code == 200
        for path in ("/AGENTS.md", "/.env", "/data/graph.rl", "/import-page/index.html",
                     "/backend/config.py", "/index_v5.html", "/target-mode/../AGENTS.md"):
            assert client.get(path).status_code == 404


def test_supply_create_and_list(configured):
    with TestClient(app) as client:
        assert client.get("/api/supplies").json() == []
        created = client.post("/api/supplies", json={
            "item": "Água potável",
            "quantity": 12,
            "unit": "caixa",
            "location": "Abrigo Central",
        })
        assert created.status_code == 201
        assert created.json()["item"] == "Água potável"
        assert created.json()["quantity"] == 12
        assert created.json()["location"] == "Abrigo Central"
        assert client.get("/api/supplies").json() == [created.json()]

        assert client.post("/api/supplies", json={
            "item": "Cobertor", "quantity": 0, "unit": "un", "location": "Abrigo Central",
        }).status_code == 422
        assert client.post("/api/supplies", json={
            "item": "Cobertor", "quantity": 2, "unit": "palete", "location": "Abrigo Central",
        }).status_code == 422

    with TestClient(app) as client:
        assert client.get("/api/supplies").json() == [created.json()]


def test_map_anchor_is_saved_in_operational_relate_data(configured):
    connection = relate.connect(str(configured))
    try:
        repository.ensure_schema(connection)
        location, created = repository.create_location(connection, LocationInput(
            description="Ponto de atendimento de teste", kind="aid_post",
            latitude=-23.5, longitude=-46.6,
        ))
        assert created and location.is_catalog
        assert repository.list_map_anchors(connection) == {
            "items": [], "coordinate_system": "normalized-image",
        }
        saved = repository.save_map_anchor(connection, location.id, MapAnchorInput(x=0.23, y=0.78))
        assert (saved["site_id"], saved["x"], saved["y"], saved["revision"]) == (
            str(location.id), 0.23, 0.78, 1,
        )
        updated = repository.save_map_anchor(connection, location.id, MapAnchorInput(x=1, y=0))
        assert (updated["x"], updated["y"], updated["revision"]) == (1, 0, 2)
        assert repository.graph_projection(connection)["nodes"] == []
    finally:
        connection.close()

    reopened = relate.connect(str(configured))
    try:
        persisted = repository.list_map_anchors(reopened)["items"]
        assert len(persisted) == 1
        assert (persisted[0]["site_id"], persisted[0]["x"], persisted[0]["y"], persisted[0]["revision"]) == (
            str(location.id), 1.0, 0.0, 2,
        )
    finally:
        reopened.close()


def test_failure_is_visible_and_does_not_expose_details(configured, monkeypatch):
    with TestClient(app) as client:
        async def unavailable():
            raise RuntimeError("secret path")
        monkeypatch.setattr(app.state.storage, "ready", unavailable)
        response = client.get("/ready")
        assert response.status_code == 503
        assert "secret" not in response.text


def test_rejects_non_durable_mode(configured, monkeypatch):
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "snapshot")
    with pytest.raises(ValidationError):
        with TestClient(app):
            pass
    assert not configured.exists()


def test_one_writer_and_serialized_requests(configured):
    with TestClient(app) as client:
        with pytest.raises(RuntimeError, match="Não foi possível iniciar"):
            asyncio.run(Storage(configured).start())
        probe = subprocess.run(
            [sys.executable, "-c", "import relate,sys; relate.connect(sys.argv[1])", str(configured)],
            capture_output=True, text=True, timeout=15,
        )
        assert probe.returncode != 0
        assert "locked" in probe.stderr.lower()
        with ThreadPoolExecutor(max_workers=8) as executor:
            results = list(executor.map(lambda _: client.get("/ready").status_code, range(32)))
        assert results == [200] * 32


def test_uvicorn_starts_serves_and_shuts_down(configured):
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    listener.listen()
    port = listener.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, log_level="error", lifespan="on"))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]})
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while not server.started and thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.02)
        assert server.started
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=5) as client:
            assert client.get("/").status_code == 200
            assert client.get("/ready").status_code == 200
    finally:
        server.should_exit = True
        thread.join(timeout=10)
        listener.close()
    assert not thread.is_alive()

    async def reopen():
        storage = Storage(configured)
        await storage.start()
        assert await storage.ready()
        await storage.close()

    asyncio.run(reopen())


def test_committed_data_survives_process_termination_and_restart(configured):
    script = r'''
import asyncio, os, sys
from pathlib import Path
from backend.storage import Storage

async def main():
    store = Storage(Path(sys.argv[1]))
    await store.start()
    if sys.argv[2] == "write":
        await store.run(lambda c: c.execute("CREATE (:Phase02Probe {value: $value})", {"value": "synthetic"}).consume())
        os._exit(0)
    result = await store.run(lambda c: c.execute("MATCH (n:Phase02Probe) RETURN n.value AS value").single()["value"])
    await store.close()
    assert result == "synthetic"

asyncio.run(main())
'''
    env = os.environ.copy()
    env["RELATE_DURABILITY_MODE"] = "full"
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    for action in ("write", "read"):
        result = subprocess.run([sys.executable, "-c", script, str(configured), action],
                                env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == 0, result.stderr
