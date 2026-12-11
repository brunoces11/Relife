import json

from fastapi.testclient import TestClient

from backend.main import app


def test_current_dashboard_serves_g6_and_keeps_legacy_assets(monkeypatch, tmp_path):
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(tmp_path / 'g6.rl'))
    monkeypatch.setenv('RELATE_DURABILITY_MODE', 'full')
    with TestClient(app) as client:
        page = client.get('/dashboard')
        assert page.status_code == 200
        assert '/graph/g6-5.1.1.min.js' in page.text
        assert './graph/graph_v117.js' in page.text
        assert client.get('/graph/graph_v117.js').status_code == 200
        assert 'cytoscape' not in page.text.lower()
        for asset in ('/graph/g6-5.1.1.min.js', '/graph/graph_v13.js', '/graph/graph_v14.js', '/graph/graph_v15.js', '/graph/graph_v16.js', '/graph/graph_v17.js', '/graph/graph_v19.js', '/graph/graph_v14.css',
                      '/graph/graph_v48.js', '/graph/graph_v50.js', '/graph/graph_v51.js', '/graph/graph_v52.js',
                      '/graph/graph_v15.css', '/graph/graph.js', '/graph/cytoscape-3.34.3.min.js'):
            assert client.get(asset).status_code == 200


def test_graph_matches_table_and_refreshes_after_edit(monkeypatch, tmp_path):
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(tmp_path / 'phase09.rl'))
    monkeypatch.setenv('RELATE_DURABILITY_MODE', 'full')
    with TestClient(app) as client:
        assert client.get('/api/graph').json()['nodes'] == []
        operator = client.post('/api/operators', json={'declared_name': 'Pessoa fictícia'}).json()
        payload = {'operator_id': operator['id'], 'person': {'characteristics': ['óculos'], 'age': {'informed': 10}},
                   'record': {'content': '<img src=x onerror=alert(1)>', 'location': {'description': 'Tenda fictícia'},
                              'location_context': 'vista', 'source': {'supplied_by': 'Fonte fictícia'}}}
        submission = client.post('/api/submissions', files={'payload': (None, json.dumps(payload))},
                                 headers={'Idempotency-Key': 'phase09-submission-0001'}).json()
        graph = client.get('/api/graph').json()
        table = client.get('/api/people/table').json()
        person_id, record_id = submission['person_id'], submission['record_id']
        assert table['items'][0]['person']['id'] == person_id
        nodes = {node['id']: node for node in graph['nodes']}
        assert nodes[person_id]['type'] == 'person' and nodes[record_id]['type'] == 'record'
        location_id = table['items'][0]['location']['id']
        assert nodes[location_id]['type'] == 'location'
        assert {(edge['source'], edge['target'], edge['type']) for edge in graph['edges']} == {
            (person_id, record_id, 'HAS_RECORD'), (record_id, location_id, 'AT_LOCATION'), (operator['id'], person_id, 'REGISTERED'),
            (operator['id'], record_id, 'AUTHORED')}
        assert nodes[record_id]['details']['Relato'] == '<img src=x onerror=alert(1)>'
        edit = {'expected_revision': 1, 'identification': {'name': 'ANA', 'identified_at': '2026-02-01T10:00:00Z',
                'source': {'supplied_by': 'Fonte fictícia'}, 'operator_id': operator['id']}}
        assert client.patch('/api/people/' + person_id, json=edit).status_code == 200
        correction = {'operator_id': operator['id'], 'corrects_record_id': record_id,
                      'record': {'content': 'Correção fictícia', 'source': {'supplied_by': 'Fonte fictícia'}}}
        new_record = client.post('/api/people/' + person_id + '/records', json=correction,
                                 headers={'Idempotency-Key': 'phase09-record-0001'})
        assert new_record.status_code == 201
        updated = client.get('/api/graph').json()
        assert next(node for node in updated['nodes'] if node['id'] == person_id)['label'].split(' | ')[1] == 'I_ANA'
        assert any(edge['type'] == 'CORRECTS' and edge['source'] == new_record.json()['record_id']
                   and edge['target'] == record_id for edge in updated['edges'])
        assert not updated['truncated']
        for path in ('/app_v9.js', '/graph/graph.js', '/graph/graph.css', '/graph/cytoscape-3.34.3.min.js'):
            assert client.get(path).status_code == 200


def test_graph_truncation(monkeypatch, tmp_path):
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(tmp_path / 'limit.rl'))
    monkeypatch.setenv('RELATE_DURABILITY_MODE', 'full')
    with TestClient(app) as client:
        operator = client.post('/api/operators', json={'declared_name': 'Teste fictício'}).json()
        for i in range(101):
            payload = {'operator_id': operator['id'], 'person': {'name': f'Pessoa {i}', 'age': {'informed': 10}},
                       'record': {'content': 'Relato fictício', 'location': {'description': 'Local fictício'}}}
            response = client.post('/api/submissions', files={'payload': (None, json.dumps(payload))},
                                   headers={'Idempotency-Key': f'phase09-limit-{i:04d}'})
            assert response.status_code == 201, response.text
        graph = client.get('/api/graph').json()
        assert graph['truncated']
        assert len(graph['nodes']) == 301 and len(graph['edges']) == 400
        assert len({node['id'] for node in graph['nodes']}) == len(graph['nodes'])
        assert client.get('/api/people/table').json()['total'] == 101
