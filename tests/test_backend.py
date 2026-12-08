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
import uvicorn
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.config import Settings
from backend.main import app
from backend.storage import Storage


@pytest.fixture
def configured(monkeypatch, tmp_path):
    path = tmp_path / "graph.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(path))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    return path


def test_config_requires_explicit_disk_path(monkeypatch, tmp_path):
    monkeypatch.delenv("RELIFE_DATABASE_PATH", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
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
        match_v61 = client.get("/conform-demo/index_v61.html")
        assert match_v61.status_code == 200
        assert 'src="./app-v61.js?revision=61"' in match_v61.text
        match_v64 = client.get("/conform-demo/index_v64.html")
        assert match_v64.status_code == 200
        assert 'src="./app-v64.js?revision=64"' in match_v64.text
        assert client.get("/conform-demo/app-v64.js").status_code == 200
        assert "/conform-demo/index_v64.html?" in client.get("/app_v64.js").text
        match_v67 = client.get("/conform-demo/index_v67.html")
        assert match_v67.status_code == 200
        assert 'src="./app-v67.js?revision=67"' in match_v67.text
        assert client.get("/conform-demo/app-v67.js").status_code == 200
        assert "/conform-demo/index_v67.html?" in client.get("/app_v67.js").text
        assert "Synthetic case image" not in client.get("/conform-demo/app-v61.js").text
        assert "/conform-demo/index_v61.html?" in client.get("/app_v61.js").text
        assert client.get("/conform-demo/maria-julia-synthetic.png").status_code == 200
        assert 'src="./operators/operators_v49.js"' in client.get("/").text
        assert 'src="./app_v78.js?revision=78"' in client.get("/").text
        assert 'src="./export/export.js"' in client.get("/").text
        assert 'src="./ontology/ontology.js"' in client.get("/").text
        assert 'src="./relife-intro-v60.js"' in client.get("/").text
        assert "/conform-demo/index_v71.html?" in client.get("/app_v71.js").text
        assert client.get("/conform-demo/app-v71.js").status_code == 200
        assert 'src="./target-mode/target-mode_v62.js"' in client.get("/").text
        assert client.get("/target-mode/target-mode_v62.js").status_code == 200
        assert 'src="./people-dashboard/people_v75.js"' in client.get("/").text
        assert client.get("/people-dashboard/stats_v65.js").status_code == 200
        assert client.get("/people-dashboard/stats_v65.css").status_code == 200
        assert client.get("/people-dashboard/stats_v66.js").status_code == 200
        assert client.get("/people-dashboard/stats_v66.css").status_code == 200
        assert client.get("/people-dashboard/stats_v68.js").status_code == 200
        assert client.get("/people-dashboard/stats_v69.js").status_code == 200
        assert client.get("/people-dashboard/stats_v68.css").status_code == 200
        assert client.get("/conform-demo/index_v65.html").status_code == 200
        assert client.get("/conform-demo/app-v65.js").status_code == 200
        assert 'href="./people-dashboard/people_v51.css"' in client.get("/").text
        assert 'src="./tabular/tabular_v63.js"' in client.get("/").text
        assert 'src="./maps/demo_v51.js"' in client.get("/").text
        assert 'src="./graph/graph_v62.js"' in client.get("/").text
        assert 'src="/import-assets/app_v8.js"' in client.get("/import").text
        assert client.get("/people-dashboard/people_v45.js").status_code == 200
        assert client.get("/people-dashboard/people_v42.js").status_code == 200
        assert client.get("/people-dashboard/people_v42.css").status_code == 200
        assert 'src="./chat-sidebar/chat-sidebar_v71.js"' in client.get("/").text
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
                     "/index_v77.html", "/app_v77.js", "/export/export.js", "/export/export.css",
                     "/ontology/ontology.js", "/ontology/ontology.css", "/relife-intro-v60.js", "/relife-intro-v60.css",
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
