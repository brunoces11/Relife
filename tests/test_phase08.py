import json

from fastapi.testclient import TestClient

from backend.main import app


def test_table_filters_pagination_and_location_context(monkeypatch, tmp_path):
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(tmp_path / 'phase08.rl'))
    monkeypatch.setenv('RELATE_DURABILITY_MODE', 'full')
    with TestClient(app) as client:
        operator = client.post('/api/operators', json={'declared_name': 'Teste fictício'}).json()
        ids = []
        for i in range(13):
            payload = {'operator_id': operator['id'], 'person': {'name': None if i == 0 else f'Pessoa {i}',
                       'characteristics': ['óculos'] if i == 0 else [], 'age': {'informed': 10}},
                       'record': {'content': '<img src=x onerror=alert(1)>', 'location': {'description': 'Tenda A' if i < 2 else 'Tenda B'},
                                  'location_context': 'vista', 'occurred_at': '2026-01-01T09:00:00Z', 'time_precision': 'approximate'}}
            response = client.post('/api/submissions', files={'payload': (None, json.dumps(payload))},
                                   headers={'Idempotency-Key': f'phase08-submission-{i:04d}'})
            assert response.status_code == 201, response.text
            ids.append(response.json()['person_id'])
        first = client.get('/api/people/table', params={'limit': 5}).json()
        assert first['total'] == 13 and len(first['items']) == 5
        second = client.get('/api/people/table', params={'limit': 5, 'page': 2}).json()
        assert not {x['person']['id'] for x in first['items']} & {x['person']['id'] for x in second['items']}
        match = client.get('/api/people/table', params={'q': 'ni_óculos', 'identity': 'unknown', 'location': 'TENDA A'}).json()
        assert match['total'] == 1 and match['items'][0]['person']['id'] == ids[0]
        assert match['items'][0]['location_record']['time_precision'] == 'approximate'
        assert match['items'][0]['location_record']['location_context'] == 'vista'
        assert client.get('/api/people/table', params={'limit': 51}).status_code == 422
        edit = {'expected_revision': 1, 'identification': {'name': 'ANA', 'identified_at': '2026-02-01T10:00:00Z',
                'source': {'supplied_by': 'Fonte fictícia'}, 'operator_id': operator['id']}}
        assert client.patch('/api/people/' + ids[0], json=edit).status_code == 200
        assert client.patch('/api/people/' + ids[0], json=edit).json()['detail']['code'] == 'revision_conflict'
        match = client.get('/api/people/table', params={'q': 'ANA', 'identity': 'identified_later'}).json()
        assert match['total'] == 1 and match['items'][0]['person']['id'] == ids[0]
    with TestClient(app) as restarted:
        person = restarted.get('/api/people/' + ids[0]).json()
        assert person['person']['reference'].split(' | ')[1] == 'I_ANA'
        assert len(person['previous_revisions']) == 1
        assert person['records'][0]['content'] == '<img src=x onerror=alert(1)>'
