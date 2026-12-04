import asyncio

import pytest
from fastapi.testclient import TestClient

from backend import dashboard_demo
from backend.main import app
from backend.storage import Storage


@pytest.fixture
def configured(monkeypatch, tmp_path):
    path = tmp_path / "dashboard.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(path))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    return path


def test_dashboard_reads_22_persisted_examples_without_changing_people(configured):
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


def test_restart_preserves_stored_changes_and_does_not_duplicate(configured):
    with TestClient(app) as client:
        initial = client.get("/api/dashboard/people").json()["people"]
        asyncio.run(app.state.storage.run(lambda conn: conn.execute(
            "MATCH (p:DashboardExample {id: $id}) SET p.name = $name",
            {"id": initial[0]["id"], "name": "Exemplo atualizado no banco"}
        ).consume()))
        assert client.get("/api/dashboard/people").json()["people"][0]["name"] == "Exemplo atualizado no banco"
    with TestClient(app) as client:
        people = client.get("/api/dashboard/people").json()["people"]
        assert len(people) == 22
        assert people[0]["name"] == "Exemplo atualizado no banco"
        total = asyncio.run(app.state.storage.run(lambda conn: conn.execute(
            "MATCH (p:DashboardExample) RETURN count(p) AS total"
        ).single()["total"]))
        assert total == 22


def test_seed_failure_rolls_back_the_whole_dataset(configured, monkeypatch):
    create = dashboard_demo._create
    calls = 0

    def fail_during_import(conn, label, props):
        nonlocal calls
        calls += 1
        if calls == 4:
            raise RuntimeError("falha simulada de importação")
        create(conn, label, props)

    monkeypatch.setattr(dashboard_demo, "_create", fail_during_import)

    async def check():
        storage = Storage(configured)
        await storage.start()
        try:
            with pytest.raises(RuntimeError, match="falha simulada"):
                await storage.run(dashboard_demo.ensure_dataset)
            total = await storage.run(lambda conn: conn.execute("MATCH (n) RETURN count(n) AS total").single()["total"])
            assert total == 0
            monkeypatch.setattr(dashboard_demo, "_create", create)
            await storage.run(dashboard_demo.ensure_dataset)
            assert len((await storage.run(dashboard_demo.read_dataset))["people"]) == 22
        finally:
            await storage.close()

    asyncio.run(check())
