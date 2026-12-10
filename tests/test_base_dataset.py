import asyncio
from fastapi.testclient import TestClient
from backend.base_dataset import run
from backend.main import app


def test_base_school_is_persistent_idempotent_and_queryable(monkeypatch, tmp_path):
    database = tmp_path / 'base.rl'
    assert asyncio.run(run(database)) == (50, 54)
    assert asyncio.run(run(database)) == (50, 54)
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(database))
    with TestClient(app) as client:
        table = client.get('/api/people/table?limit=50').json()
        assert table['total'] == 50
        maria = next(item for item in table['items'] if item['person']['initial']['name'] == 'Maria Julia')
        assert maria['person']['image_filename'] == 'p01_maria.png'
        detail = client.get('/api/people/' + maria['person']['id']).json()
        assert detail['records'][0]['traits']['glass'] is True
        assert detail['records'][0]['traits']['height_cm'] == {'minimum': 132.0, 'maximum': 136.0}
        assert {item['code'] for item in detail['situations']} == {'MISS'}
        match = client.get('/api/match/searches').json()
        assert match['missing'] == 1
        assert match['located'] == 0
        candidates = client.get(f"/api/match/searches/{match['searches'][0]['id']}/candidates?auto=false").json()
        assert candidates['target']['image_filename'] == 'p01_maria.png'
        assert all(item['image_filename'] for item in candidates['items'])
        situations = client.get('/api/dashboard/situations').json()
        assert situations['people'] == 50
        assert sum(situations['counts']['DISC'].values()) == 2
        assert sum(situations['counts']['DECE'].values()) == 2
        map_records = client.get('/api/map-records').json()
        assert len(map_records["items"]) == 54
        location_id = map_records['items'][0]['location']['id']
        response = client.get('/api/graph/location/' + location_id)
        assert response.status_code == 200, response.text
        graph = response.json()
        assert sum(node['id'] == location_id and node['type'] == 'location' for node in graph['nodes']) == 1
        assert all(edge['target'] == location_id for edge in graph['edges'])
        assert {node['id'] for node in graph['nodes']} == {location_id} | {edge['source'] for edge in graph['edges']}
        expected = {row['record']['id'] for row in map_records['items'] if row['location']['id'] == location_id}
        assert expected <= {edge['source'] for edge in graph['edges'] if edge['type'] == 'AT_LOCATION'}


def test_base_preserves_existing_people(monkeypatch, tmp_path):
    import json

    database = tmp_path / 'existing.rl'
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(database))
    with TestClient(app) as client:
        operator = client.post('/api/operators', json={'declared_name': 'Equipe existente'}).json()
        payload = {'operator_id': operator['id'], 'person': {'name': 'Cadastro existente', 'age': {'informed': 32}},
                   'record': {'content': 'Relato existente'}}
        response = client.post('/api/submissions', files={'payload': (None, json.dumps(payload))},
                               headers={'Idempotency-Key': 'existing-person-before-base'})
        assert response.status_code == 201, response.text
        original = response.json()['person_id']
    assert asyncio.run(run(database)) == (50, 54)
    assert asyncio.run(run(database)) == (50, 54)
    with TestClient(app) as client:
        assert client.get('/api/people/table').json()['total'] == 51
        assert client.get('/api/people/' + original).json()['person']['initial']['name'] == 'Cadastro existente'


def test_base_recovers_after_interrupted_import(monkeypatch, tmp_path):
    import pytest
    from backend import base_dataset

    database = tmp_path / 'interrupted.rl'
    original = base_dataset.repo.create_action
    calls = 0

    def fail_once(*args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == 5:
            raise RuntimeError('interrupção simulada')
        return original(*args, **kwargs)

    monkeypatch.setattr(base_dataset.repo, 'create_action', fail_once)
    with pytest.raises(RuntimeError, match='interrupção simulada'):
        asyncio.run(run(database))
    monkeypatch.setattr(base_dataset.repo, 'create_action', original)
    assert asyncio.run(run(database)) == (50, 54)
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(database))
    with TestClient(app) as client:
        assert client.get('/api/people/table').json()['total'] == 50
        assert len(client.get('/api/map-records').json()['items']) == 54


def test_application_initializes_base_once(monkeypatch, tmp_path):
    database = tmp_path / "automatic.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(database))
    monkeypatch.setenv("RELIFE_BASE_DATASET_ENABLED", "true")
    with TestClient(app) as client:
        assert client.get("/api/people/table").json()["total"] == 50
        assert client.get("/api/match/searches").json()["missing"] == 1
    with TestClient(app) as client:
        assert client.get("/api/people/table").json()["total"] == 50
        assert len(client.get("/api/map-records").json()["items"]) == 54


def test_existing_base_receives_images_without_duplicate_people(monkeypatch, tmp_path):
    from backend.storage import Storage

    database = tmp_path / 'existing-base.rl'
    assert asyncio.run(run(database)) == (50, 54)

    async def remove_existing_filenames():
        storage = Storage(database)
        await storage.start()
        try:
            await storage.run(lambda conn: conn.execute(
                'MATCH (p:Person) REMOVE p.image_filename').consume())
        finally:
            await storage.close()

    asyncio.run(remove_existing_filenames())
    assert asyncio.run(run(database)) == (50, 54)
    assert asyncio.run(run(database)) == (50, 54)
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(database))
    with TestClient(app) as client:
        page = client.get('/api/people/table?limit=50').json()
        assert page['total'] == 50
        assert all(item['person']['image_filename'] for item in page['items'])
        assert len({item['person']['image_filename'] for item in page['items']}) == 50
        assert len(client.get('/api/map-records').json()['items']) == 54
