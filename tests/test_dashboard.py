import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.main import app


@pytest.fixture
def configured(monkeypatch, tmp_path):
    path = tmp_path / "dashboard.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(path))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    return path


def test_current_dashboard_and_versioned_routes():
    async def check_routes():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            current = await client.get("/")
            latest = await client.get("/index_v76.html")
            previous = await client.get("/index_v75.html")
            assert current.status_code == latest.status_code == previous.status_code == 200
            assert current.content == latest.content
            assert current.content != previous.content
            assert current.headers["cache-control"] == "no-store"

    asyncio.run(check_routes())


def test_dashboard_reads_static_examples_without_writing_to_operational_graph(configured):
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
        assert counts == 0


def test_dashboard_serves_current_responsive_chat_and_graph_assets(configured):
    with TestClient(app) as client:
        page = client.get("/")
        assert page.status_code == 200
        assert page.text.startswith("<!doctype html>")
        assert "app_v76.js" in page.text
        assert "chat-sidebar_v71.js" in page.text
        assert "graph_v52.js" in page.text
        for asset in (
            "/index_v58.html",
            "/index_v59.html",
            "/app_v44.js",
            "/chat-sidebar/chat-sidebar_v51.js",
            "/chat-sidebar/chat-sidebar_v71.js",
            "/graph/graph_v52.js",
        ):
            assert client.get(asset).status_code == 200


def test_dashboard_examples_are_reloaded_from_static_file_after_restart(configured):
    with TestClient(app) as client:
        initial = client.get("/api/dashboard/people").json()["people"]
        assert len(initial) == 22
    with TestClient(app) as client:
        people = client.get("/api/dashboard/people").json()["people"]
        assert len(people) == 22
        assert people[0]["code"] == "DEMOX-060"
        assert client.get("/api/people").json() == []
