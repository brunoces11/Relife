import asyncio

import pytest
from fastapi.testclient import TestClient

from backend.main import app


@pytest.fixture
def configured(monkeypatch, tmp_path):
    path = tmp_path / "dashboard.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(path))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    return path


def test_home_dashboard_and_navigation_links(configured):
    with TestClient(app) as client:
        home = client.get("/")
        assert home.status_code == 200
        assert home.text == client.get("/landing").text
        assert 'id="hero-network"' in home.text
        assert home.text.count('href="/dashboard">Open RELIFE') == 2
        dashboard = client.get("/dashboard")
        assert dashboard.status_code == 200
        assert 'src="./app_v119.js?revision=119"' in dashboard.text
        app_script = client.get("/app_v119.js")
        assert 'href="/" aria-label="RELIFE, go to homepage"' in app_script.text
        capture = client.get("/import").text
        assert 'class="back" href="/dashboard"' in capture
        assert 'href="/dashboard#conform?case=RL-2001"' in capture
        assert 'href="/dashboard#supply"' in capture
        assert "match.href = '/dashboard#conform'" in client.get("/import-assets/quick-v13.js").text
        assert "back.href = '/dashboard'" in client.get("/style-guide/").text


def test_dashboard_reads_persisted_examples_without_exposing_them_in_operational_graph(configured):
    with TestClient(app) as client:
        response = client.get("/api/dashboard/people")
        assert response.status_code == 200
        data = response.json()
        assert data["synthetic"] is True
        assert len(data["people"]) == 22
        assert data["people"][0]["code"] == "DEMOX-060"
        assert data["people"][-1]["code"] == "DEMOX-039"
        assert sum(bool(person["image"]) for person in data["people"]) == 12
        for person in data["people"]:
            if person["image"]:
                assert client.get(person["image"]).status_code == 200
        assert client.get("/api/people").json() == []
        assert client.get("/api/graph").json()["nodes"] == []
        counts = asyncio.run(app.state.storage.run(lambda conn: conn.execute(
            "MATCH (n:DashboardExample) RETURN count(n) AS total"
        ).single()["total"]))
        assert counts == 22


def test_dashboard_serves_current_responsive_chat_and_graph_assets(configured):
    with TestClient(app) as client:
        page = client.get("/dashboard")
        assert page.status_code == 200
        assert page.text.startswith("<!doctype html>")
        assert "app_v119.js" in page.text
        assert client.get("/").text == client.get("/landing").text
        assert 'id="hero-network"' in client.get("/").text
        assert "overview_v113.js" in page.text
        assert "overview_v92.css" in page.text
        assert client.get("/people-dashboard/overview_v92.js").status_code == 200
        assert client.get("/people-dashboard/overview_v92.css").status_code == 200
        assert client.get("/people-dashboard/overview_v91.js").status_code == 200
        assert client.get("/people-dashboard/overview_v91.css").status_code == 200
        assert client.get("/people-dashboard/overview_v90.js").status_code == 200
        assert client.get("/people-dashboard/overview_v90.css").status_code == 200
        assert "chat-sidebar_v117.js" in page.text
        assert "graph_v117.js" in page.text
        for asset in (
            "/index_v58.html",
            "/index_v59.html",
            "/app_v44.js",
            "/index_v60.html",
            "/app_v60.js",
            "/chat-sidebar/chat-sidebar_v51.js",
            "/graph/graph_v52.js",
        ):
            assert client.get(asset).status_code == 200


def test_person_image_route_serves_only_valid_existing_filenames(configured, monkeypatch, tmp_path):
    from backend import main
    from PIL import Image

    directory = tmp_path / 'images'
    directory.mkdir()
    Image.new('RGB', (2, 2), 'red').save(directory / 'p01_maria.png')
    monkeypatch.setattr(main, 'ROOT', tmp_path)
    with TestClient(app) as client:
        response = client.get('/images/p01_maria.png')
        assert response.status_code == 200
        assert response.headers['content-type'] == 'image/png'
        assert client.get('/images/p02_sem_nome.png').status_code == 404
        assert client.get('/images/not-valid.txt').status_code == 404


def test_dashboard_examples_are_retained_after_restart(configured):
    with TestClient(app) as client:
        initial = client.get("/api/dashboard/people").json()["people"]
        assert len(initial) == 22
    with TestClient(app) as client:
        people = client.get("/api/dashboard/people").json()["people"]
        assert len(people) == 22
        assert people[0]["code"] == "DEMOX-060"
        assert client.get("/api/people").json() == []
