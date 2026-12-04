import asyncio
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend import repository
from backend.main import app


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "phase04.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as instance:
        yield instance


def operator(client, name="Pessoa fictícia"):
    response = client.post("/api/operators", json={"declared_name": name})
    assert response.status_code == 201, response.text
    return response.json()


def payload(operator_id, name=None):
    return {"operator_id": operator_id,
            "person": {"name": name, "characteristics": [] if name else ["loira", "óculos"],
                       "age": {"estimated_min": 8, "estimated_max": 12}},
            "record": {"content": "Relato fictício", "occurred_at": "2026-01-01T09:00:00Z",
                       "time_precision": "approximate", "location": {"description": "Tenda A"},
                       "location_context": "vista", "source": {"supplied_by": "Pessoa fictícia"}}}


def submit(client, item, key, files=None):
    parts = [("payload", (None, json.dumps(item), "application/json"))]
    return client.post("/api/submissions", files=parts + (files or []), headers={"Idempotency-Key": key})


def test_persistence_identity_revisions_and_records(client):
    op = operator(client)
    first = submit(client, payload(op["id"]), "first-submission-0001")
    assert first.status_code == 201, first.text
    result = first.json()
    duplicate = submit(client, payload(op["id"]), "first-submission-0001")
    assert duplicate.json() == result
    changed = payload(op["id"])
    changed["record"]["content"] = "Diferente"
    assert submit(client, changed, "first-submission-0001").status_code == 409
    same_name1 = submit(client, payload(op["id"], "ANA"), "second-submission-001").json()
    same_name2 = submit(client, payload(op["id"], "ANA"), "third-submission-0001").json()
    assert same_name1["person_id"] != same_name2["person_id"]
    path = "/api/people/" + result["person_id"]
    detail = client.get(path).json()
    assert detail["person"]["reference"].endswith(" | NI_LOIRA_ÓCULOS | 08A12")
    assert detail["records"][0]["occurred_at"].startswith("2026-01-01T09:00:00")
    assert detail["records"][0]["source"]["supplied_by"] == "Pessoa fictícia"
    assert len(client.get("/api/locations").json()) == 3
    edit = {"expected_revision": 1, "identification": {"name": "ANA", "identified_at": "2026-01-02T12:00:00Z",
            "source": {"supplied_by": "Pessoa fictícia"}, "operator_id": op["id"]}, "age": {"informed": 10}}
    identified = client.patch(path, json=edit)
    assert identified.status_code == 200, identified.text
    assert identified.json()["reference"].endswith(" | I_ANA | 10A")
    assert client.patch(path, json=edit).status_code == 409
    correction = {"expected_revision": 2, "correction": {"field": "age", "value": {"informed": 11},
                  "changed_at": "2026-01-03T12:00:00Z", "source": {"supplied_by": "Pessoa fictícia"},
                  "operator_id": op["id"]}}
    updated = client.patch(path, json=correction)
    assert updated.status_code == 200, updated.text
    assert updated.json()["reference"].endswith(" | I_ANA | 11A")
    report = {"operator_id": op["id"], "record": {"content": "Outro relato"}}
    response = client.post(path + "/records", json=report, headers={"Idempotency-Key": "additional-report-0001"})
    assert response.status_code == 201, response.text
    assert client.post(path + "/records", json=report, headers={"Idempotency-Key": "additional-report-0001"}).json() == response.json()
    detail = client.get(path).json()
    assert len(detail["records"]) == 2
    assert len(detail["previous_revisions"]) == 2
    assert len(detail["person"]["age_history"]) == 2
    assert detail["person"]["initial"]["characteristics"] == ["loira", "óculos"]
    correction = {"operator_id": op["id"], "corrects_record_id": result["record_id"],
                  "record": {"content": "Correção do relato", "source": {"supplied_by": "Fonte fictícia"}}}
    assert client.post(path + "/records", json={**correction, "record": {"content": "Sem fonte"}},
                       headers={"Idempotency-Key": "record-correction-0000"}).status_code == 422
    corrected = client.post(path + "/records", json=correction, headers={"Idempotency-Key": "record-correction-0001"})
    assert corrected.status_code == 201, corrected.text
    records = client.get(path).json()["records"]
    assert len(records) == 3
    assert next(r for r in records if r["id"] == corrected.json()["record_id"])["corrects_record_id"] == result["record_id"]
    correction["corrects_record_id"] = same_name1["record_id"]
    assert client.post(path + "/records", json=correction, headers={"Idempotency-Key": "record-correction-0002"}).status_code == 404
    def graph(conn):
        return conn.execute("MATCH (p:Person {id: $id})-[:HAS_RECORD]->(r:Record)-[:AT_LOCATION]->(l:Location) "
                            "RETURN r.id AS record_id, l.description AS location", {"id": result["person_id"]}).data()
    assert asyncio.run(app.state.storage.run(graph)) == [{"record_id": result["record_id"], "location": "Tenda A"}]
    def correction_link(conn):
        return conn.execute("MATCH (n:Record {id: $id})-[:CORRECTS]->(original:Record) "
                            "RETURN original.id AS id", {"id": corrected.json()["record_id"]}).data()
    assert asyncio.run(app.state.storage.run(correction_link)) == [{"id": result["record_id"]}]


def test_concurrent_codes_sequences_and_idempotency(client):
    with ThreadPoolExecutor(max_workers=8) as pool:
        operators = list(pool.map(lambda _: operator(client, "Mesmo nome"), range(24)))
    assert len({o["id"] for o in operators}) == len({o["code"] for o in operators}) == 24
    op = operators[0]
    item = payload(op["id"], "ANA")
    with ThreadPoolExecutor(max_workers=8) as pool:
        responses = list(pool.map(lambda i: submit(client, item, f"concurrent-key-{i:04d}"), range(20)))
    assert all(r.status_code == 201 for r in responses), [r.text for r in responses]
    people = client.get("/api/people").json()
    assert {p["sequence"] for p in people} == set(range(1, 21))
    assert len({p["code"] for p in people}) == 20
    with ThreadPoolExecutor(max_workers=8) as pool:
        retries = list(pool.map(lambda _: submit(client, item, "same-concurrent-key-01"), range(8)))
    assert all(r.status_code == 201 for r in retries)
    assert len({r.json()["id"] for r in retries}) == 1
    assert len(client.get("/api/people").json()) == 21


def test_rolls_back_failure_and_validates_before_writing(client, monkeypatch):
    op = operator(client)
    item = payload(op["id"])
    original = repository._record
    def fail(*args):
        original(*args)
        raise RuntimeError("synthetic storage failure")
    monkeypatch.setattr(repository, "_record", fail)
    failed = submit(client, item, "rollback-submission-01")
    assert failed.status_code == 503 and "synthetic" not in failed.text
    assert client.get("/api/people").json() == []
    assert client.get("/api/locations").json() == []
    monkeypatch.setattr(repository, "_record", original)
    success = submit(client, item, "rollback-submission-01")
    assert success.status_code == 201, success.text
    assert client.get("/api/people").json()[0]["sequence"] == 1
    attached = submit(client, item, "attachments-unsupported", [("attachments", ("x.txt", b"x", "text/plain"))])
    assert attached.status_code == 422
    assert len(client.get("/api/people").json()) == 1
    assert client.post("/api/submissions", json=item, headers={"Idempotency-Key": "valid-key-0000001"}).status_code == 415
    assert submit(client, item, "short").status_code == 422
    assert client.get("/api/people/" + str(uuid4())).status_code == 404


def test_parameterized_text_and_person_corrections(client):
    op = operator(client, "' }) MATCH (n) DETACH DELETE n //")
    item = payload(op["id"], "ANA")
    item["record"]["content"] = "') DETACH DELETE n //"
    created = submit(client, item, "parameterized-test-001")
    assert created.status_code == 201, created.text
    path = "/api/people/" + created.json()["person_id"]
    change = {"expected_revision": 1, "correction": {"field": "name", "value": "ANA MARIA",
              "changed_at": "2026-01-03T12:00:00Z", "source": {"supplied_by": "Fonte fictícia"},
              "operator_id": op["id"]}}
    updated = client.patch(path, json=change)
    assert updated.status_code == 200, updated.text
    assert " | ANA MARIA | " in updated.json()["reference"]
    detail = client.get(path).json()
    assert detail["person"]["initial"]["name"] == "ANA"
    assert detail["person"]["corrections"][0]["source"]["supplied_by"] == "Fonte fictícia"
    assert detail["records"][0]["content"] == "') DETACH DELETE n //"
    assert len(client.get("/api/people").json()) == 1


def test_data_and_idempotency_survive_restart(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "restart.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as first:
        op = operator(first)
        item = payload(op["id"])
        result = submit(first, item, "restart-submission-001").json()
    with TestClient(app) as second:
        assert submit(second, item, "restart-submission-001").json() == result
        assert second.get("/api/people/" + result["person_id"]).status_code == 200
        another = submit(second, item, "restart-submission-002")
        assert another.status_code == 201, another.text
        assert {p["sequence"] for p in second.get("/api/people").json()} == {1, 2}


def test_conflicting_edits_and_operator_code_collision(client, monkeypatch):
    letters = iter("AA")
    monkeypatch.setattr(repository.secrets, "choice", lambda _: next(letters))
    first, second = operator(client), operator(client)
    assert (first["code"], second["code"]) == ("PESSO", "PESAA")
    response = submit(client, payload(first["id"]), "edit-concurrency-key-01")
    path = "/api/people/" + response.json()["person_id"]
    body = {"expected_revision": 1, "identification": {"name": "ANA", "identified_at": "2026-01-02T12:00:00Z",
            "source": {"supplied_by": "Fonte fictícia"}, "operator_id": second["id"]}}
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.patch(path, json=body), range(2)))
    assert sorted(r.status_code for r in results) == [200, 409]
    assert client.get(path).json()["person"]["revision"] == 2
    assert len(client.get(path).json()["previous_revisions"]) == 1


def test_operator_directory_and_legacy_records(client):
    from uuid import uuid4

    legacy_id = str(uuid4())
    def create_legacy(conn):
        repository._create(conn, "Operator", {"id": legacy_id, "code": "OLDOP",
                           "declared_name": "Antigo", "revision": 1, "next_sequence": 3})
    asyncio.run(client.app.state.storage.run(create_legacy))
    payload = {"declared_name": "Ána Silva", "role": "Volunteer", "location": "Shelter",
               "email": "ana@example.org", "phone": "+55 11 1234-5678"}
    response = client.post('/api/operators', json=payload)
    assert response.status_code == 201
    created = response.json()
    assert created['code'] == 'ANASI'
    assert created['created_at'] and created['role'] == 'Volunteer'
    items = client.get('/api/operators').json()
    assert len(items) == 2
    assert next(item for item in items if item['id'] == legacy_id)['created_at'] is None
    assert next(item for item in items if item['id'] == created['id'])['email'] == payload['email']
    assert client.post('/api/operators', json={'declared_name': 'Ana', 'phone': '123;456'}).status_code == 422


def test_transaction_failure_rolls_back_and_does_not_commit_if_rollback_fails():
    class BrokenConnection:
        def __init__(self):
            self._autocommit = True
            self.closed = False

        @property
        def autocommit(self):
            return self._autocommit

        @autocommit.setter
        def autocommit(self, value):
            if value:
                raise AssertionError("não deve tentar confirmar após rollback falho")
            self._autocommit = value

        def rollback(self):
            raise RuntimeError("rollback falhou")

        def close(self):
            self.closed = True

    conn = BrokenConnection()
    def operation():
        raise RuntimeError("gravação falhou")
    with pytest.raises(RuntimeError, match="rollback falhou"):
        repository._transaction(conn, operation)
    assert conn.closed


def test_interruption_before_commit_preserves_atomicity(monkeypatch, tmp_path):
    db = tmp_path / "interrupted.rl"
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(db))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    script = r'''
import json, os
from fastapi.testclient import TestClient
from backend import repository
from backend.main import app
with TestClient(app) as client:
    op = client.post('/api/operators', json={'declared_name': 'Demo'}).json()
    print(json.dumps(op), flush=True)
    original = repository._record
    def interrupt(*args):
        original(*args)
        os._exit(0)
    repository._record = interrupt
    item = {'operator_id': op['id'], 'person': {'name': 'ANA', 'age': {'informed': 10}}, 'record': {'content': 'Demo'}}
    client.post('/api/submissions', files={'payload': (None, json.dumps(item))}, headers={'Idempotency-Key': 'interrupt-test-key-0001'})
    raise AssertionError('A interrupcao deveria ocorrer antes do commit')
'''
    result = subprocess.run([sys.executable, "-c", script], env=os.environ.copy(),
                            capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stderr
    op = json.loads(result.stdout.strip())
    with TestClient(app) as client:
        assert client.get("/api/people").json() == []
        saved = submit(client, payload(op["id"]), "interrupt-test-key-0001")
        assert saved.status_code == 201, saved.text
        assert client.get("/api/people").json()[0]["sequence"] == 1
