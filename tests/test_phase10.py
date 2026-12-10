import json

from fastapi.testclient import TestClient
from backend.main import app


def test_map_reports_persist_with_context_and_text_fallback(monkeypatch, tmp_path):
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(tmp_path / 'phase10.rl'))
    monkeypatch.setenv('RELATE_DURABILITY_MODE', 'full')
    monkeypatch.delenv('RELIFE_GOOGLE_MAPS_API_KEY', raising=False)
    with TestClient(app) as client:
        config = client.get('/api/maps/config')
        assert config.json() == {'browser_key': ''}
        assert config.headers['cache-control'] == 'no-store'
        operator = client.post('/api/operators', json={'declared_name':'Operador fictício'}).json()
        base = {'operator_id':operator['id'], 'person':{'name':'Pessoa fictícia', 'age':{'informed':30}},
                'record':{'content':'Relato fictício', 'source':{'supplied_by':'Fonte fictícia'},
                          'occurred_at':'2026-01-01T12:00:00Z', 'time_precision':'approximate',
                          'location':{'description':'Local fictício', 'latitude':-23.5, 'longitude':-46.6},
                          'location_context':'Ponto relatado'}}
        submission = client.post('/api/submissions', files={'payload':(None, json.dumps(base))},
                                 headers={'Idempotency-Key':'phase10-coordinates-0001'})
        assert submission.status_code == 201
        result = submission.json()
        base['record']['location'] = {'description':'Apenas texto'}
        base['record']['location_context'] = None
        textual = client.post('/api/submissions', files={'payload':(None, json.dumps(base))},
                              headers={'Idempotency-Key':'phase10-text-only-0001'})
        assert textual.status_code == 201
    with TestClient(app) as client:
        data = client.get('/api/map-records').json()
        assert not data['truncated'] and len(data['items']) == 1
        item = data['items'][0]
        assert item['person_id'] == result['person_id'] and item['record']['id'] == result['record_id']
        assert item['location']['latitude'] == -23.5 and item['location']['longitude'] == -46.6
        assert item['record']['location_context'] == 'Ponto relatado'
        assert item['record']['source']['supplied_by'] == 'Fonte fictícia'
        assert item['record']['occurred_at'].startswith('2026-01-01T12:00:00')
        assert item['record']['received_at']
        detail = client.get('/api/people/' + textual.json()['person_id']).json()
        assert detail['records'][0]['location_id']
        for path in ('/app_v10.js','/maps/maps.js','/maps/maps_v2.js','/maps/view.js','/maps/picker.js','/maps/maps.css'):
            assert client.get(path).status_code == 200
        assert '/maps/picker_v2.js' in client.get('/import').text
        assert '/maps/maps_v3.js' in client.get('/import').text
        assert './maps/maps_v3.js' in client.get('/dashboard').text


def test_browser_key_is_explicitly_configured_and_invalid_coordinates_are_rejected(monkeypatch, tmp_path):
    monkeypatch.setenv('RELIFE_DATABASE_PATH', str(tmp_path / 'validation.rl'))
    monkeypatch.setenv('RELIFE_GOOGLE_MAPS_API_KEY', 'fake-browser-key-for-test')
    with TestClient(app) as client:
        assert client.get('/api/maps/config').json()['browser_key'] == 'fake-browser-key-for-test'
        op = client.post('/api/operators', json={'declared_name':'Teste fictício'}).json()
        payload = {'operator_id':op['id'], 'person':{'name':'Teste', 'age':{'informed':10}},
                   'record':{'content':'Relato', 'location':{'description':'Local', 'latitude':91, 'longitude':0}}}
        response = client.post('/api/submissions', files={'payload':(None, json.dumps(payload))},
                               headers={'Idempotency-Key':'phase10-invalid-coords-0001'})
        assert response.status_code == 422
        payload['record']['location'] = {'description':'Local', 'latitude':0}
        response = client.post('/api/submissions', files={'payload':(None, json.dumps(payload))},
                               headers={'Idempotency-Key':'phase10-incomplete-coords-01'})
        assert response.status_code == 422
        assert client.get('/api/map-records').json()['items'] == []
