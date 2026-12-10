import asyncio
import json

from fastapi.testclient import TestClient

from backend.main import app
from backend.repository import ensure_schema


def test_care_and_intake_projection_preserves_actions_and_closure_rules():
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from uuid import uuid4

    from backend.contracts import Action, Source
    from backend.repository import situations_for_person

    person = SimpleNamespace(initial=SimpleNamespace(name="Pessoa"), identification=None)
    person_id, operator_id = uuid4(), uuid4()
    def action(kind, **kwargs):
        return Action(id=uuid4(), person_id=person_id, recorded_by=operator_id,
                      type=kind, received_at=datetime.now(timezone.utc),
                      source=Source(supplied_by="Teste"), **kwargs)
    intake = action("INTAKE_STARTED")
    care = action("CARE_STARTED")
    homeless = action("HOMELESS_REPORTED")
    entries = [{"action": item} for item in (intake, care, homeless)]
    def codes():
        return {item.code for item in situations_for_person(person, entries)}

    assert codes() == {"CARE", "HOME"}
    for state in ("confirmed", "contested", "reported"):
        entries[1] = {"action": care.model_copy(update={"confirmation": state})}
        assert codes() == {"CARE", "HOME"}
    entries[1] = {"action": care.model_copy(update={"confirmation": "retracted"})}
    assert codes() == {"INTA", "HOME"}
    entries[1] = {"action": care}
    end = action("CARE_ENDED", related_action_id=care.id, confirmation="confirmed")
    entries.append({"action": end})
    assert codes() == {"INTA", "HOME"}
    assert entries[0]["action"] is intake


def operator(client):
    response = client.post("/api/operators", json={"declared_name": "Operadora"})
    assert response.status_code == 201
    return response.json()


def person(client, operator_id):
    payload = {
        "operator_id": operator_id,
        "person": {"characteristics": ["óculos"], "age": {"informed": 30}},
        "record": {"content": "Relato de teste"},
    }
    response = client.post(
        "/api/submissions",
        files={"payload": (None, json.dumps(payload))},
        headers={"Idempotency-Key": "action-person-000001"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_situation_lifecycle_sources_and_action_decision_history(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "actions.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as client:
        operator_data = operator(client)
        submitted = person(client, operator_data["id"])
        person_id = submitted["person_id"]
        location = client.post("/api/locations", json={
            "description": "Café Central", "kind": "shelter",
            "operational_role": "shelter", "latitude": -23.5, "longitude": -46.6,
        })
        assert location.status_code == 201, location.text
        reused = client.post("/api/locations", json={
            "description": "  CAFE\u0301   CENTRAL ", "kind": "shelter",
            "operational_role": "shelter", "latitude": -23.5, "longitude": -46.6,
        })
        assert reused.status_code == 200
        assert reused.json()["id"] == location.json()["id"]
        assert location.json()["is_catalog"] is True
        assert any(
            place["id"] == location.json()["id"] and place["is_catalog"]
            for place in client.get("/api/locations").json()
        )

        missing = client.post(
            f"/api/people/{person_id}/actions",
            json={
                "operator_id": operator_data["id"],
                "action": {
                    "type": "MISSING_REPORTED",
                    "source": {"supplied_by": "Equipe de busca"},
                    "location_id": location.json()["id"],
                },
            },
            headers={"Idempotency-Key": "missing-action-000001"},
        )
        assert missing.status_code == 201, missing.text
        assert client.post(
            f"/api/people/{person_id}/actions",
            json={
                "operator_id": operator_data["id"],
                "action": {
                    "type": "MISSING_REPORTED",
                    "source": {"supplied_by": "Equipe de busca"},
                    "location_id": location.json()["id"],
                },
            },
            headers={"Idempotency-Key": "missing-action-000001"},
        ).json() == missing.json()
        assert client.get("/api/people/table?situation=MISS").json()["total"] == 1
        graph = client.get("/api/graph").json()
        graph_edges = {(item["source"], item["target"], item["type"]) for item in graph["edges"]}
        assert (missing.json()["id"], person_id, "CONCERNS") in graph_edges
        assert (operator_data["id"], missing.json()["id"], "RECORDED") in graph_edges
        action_node = next(node for node in graph["nodes"] if node["id"] == missing.json()["id"])
        assert isinstance(action_node["details"]["Recebido"], str)
        mapped = client.get("/api/map-records").json()
        assert mapped["actions"][0]["action"]["id"] == missing.json()["id"]
        assert mapped["actions"][0]["location"]["id"] == location.json()["id"]
        record = client.post(
            f"/api/people/{person_id}/records",
            json={
                "operator_id": operator_data["id"],
                "record": {"content": "Atualização no abrigo", "location_id": location.json()["id"]},
            },
            headers={"Idempotency-Key": "catalog-location-record-01"},
        )
        assert record.status_code == 201, record.text
        detail = client.get(f"/api/people/{person_id}").json()
        assert any(item["id"] == record.json()["record_id"] for item in detail["records"])
        ephemeral_record = client.post(
            f"/api/people/{person_id}/records",
            json={
                "operator_id": operator_data["id"],
                "record": {"content": "Local avulso", "location": {"description": "Rua de referência"}},
            },
            headers={"Idempotency-Key": "ephemeral-location-record"},
        )
        assert ephemeral_record.status_code == 201, ephemeral_record.text
        detail = client.get(f"/api/people/{person_id}").json()
        ephemeral_location_id = next(
            item["location_id"] for item in detail["records"]
            if item["id"] == ephemeral_record.json()["record_id"]
        )
        assert any(
            place["id"] == ephemeral_location_id and not place["is_catalog"]
            for place in client.get("/api/locations").json()
        )
        rejected_ephemeral_location = client.post(
            f"/api/people/{person_id}/records",
            json={
                "operator_id": operator_data["id"],
                "record": {"content": "Local avulso inválido", "location_id": ephemeral_location_id},
            },
            headers={"Idempotency-Key": "catalog-location-record-02"},
        )
        assert rejected_ephemeral_location.status_code == 422

        decision = {
            "expected_revision": 1, "status": "confirmed",
            "reason": "Conferido com a equipe", "source": {"supplied_by": "Coordenação"},
            "operator_id": operator_data["id"],
        }
        confirmation = client.post(f"/api/actions/{missing.json()['id']}/decisions", json=decision)
        assert confirmation.status_code == 201, confirmation.text
        assert confirmation.json()["action"]["confirmation"] == "confirmed"
        assert len(confirmation.json()["decisions"]) == 1
        decisions = client.get("/api/graph").json()
        assert any(node["type"] == "decision" for node in decisions["nodes"])
        decision_node = next(node for node in decisions["nodes"] if node["type"] == "decision")
        assert isinstance(decision_node["details"]["Decidido em"], str)
        assert client.post(f"/api/actions/{missing.json()['id']}/decisions", json=decision).status_code == 409

        closure = client.post(
            f"/api/people/{person_id}/actions",
            json={
                "operator_id": operator_data["id"],
                "action": {
                    "type": "SEARCH_CLOSED",
                    "source": {"supplied_by": "Coordenação"},
                    "related_action_id": missing.json()["id"],
                },
            },
            headers={"Idempotency-Key": "close-search-000001"},
        )
        assert closure.status_code == 201, closure.text
        detail = client.get(f"/api/people/{person_id}").json()
        assert {(item["code"], item["state"]) for item in detail["situations"]} == {
            ("MISS", "confirmed"), ("UNID", "unknown"),
        }
        close_decision = {
            "expected_revision": 1, "status": "confirmed",
            "reason": "Busca encerrada", "source": {"supplied_by": "Coordenação"},
            "operator_id": operator_data["id"],
        }
        assert client.post(
            f"/api/actions/{closure.json()['id']}/decisions", json=close_decision
        ).status_code == 201
        detail = client.get(f"/api/people/{person_id}").json()
        assert [(item["code"], item["state"]) for item in detail["situations"]] == [("UNID", "unknown")]
        assert client.get("/api/people/table?situation=MISS").json()["total"] == 0
        assert client.get("/api/dashboard/situations").json()["counts"] == {"UNID": {"unknown": 1}}

        identify = {
            "expected_revision": 1,
            "identification": {
                "name": "ANA", "identified_at": "2026-03-01T10:00:00Z",
                "source": {"supplied_by": "Familiar"}, "operator_id": operator_data["id"],
            },
        }
        assert client.patch(f"/api/people/{person_id}", json=identify).status_code == 200
        detail = client.get(f"/api/people/{person_id}").json()
        assert all(item["code"] != "UNID" for item in detail["situations"])
        assert any(item["action"]["type"] == "IDENTIFIED" for item in detail["actions"])


def test_action_input_rules_location_references_and_revision_polling(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "action-validation.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as client:
        operator_data = operator(client)
        submitted = person(client, operator_data["id"])
        person_id = submitted["person_id"]
        source = {"supplied_by": "Operadora"}
        destination = client.post("/api/locations", json={"description": "Destino", "kind": "hospital"})
        origin = client.post("/api/locations", json={"description": "Origem", "kind": "rescue_area"})
        assert destination.status_code == origin.status_code == 201

        transfer_payload = {
            "operator_id": operator_data["id"],
            "action": {
                "type": "TRANSFERRED", "source": source,
                "origin_location_id": origin.json()["id"],
                "destination_location_id": destination.json()["id"],
            },
        }
        transfer = client.post(
            f"/api/people/{person_id}/actions", json=transfer_payload,
            headers={"Idempotency-Key": "transfer-action-0001"},
        )
        assert transfer.status_code == 201, transfer.text
        arrival = client.post(
            f"/api/people/{person_id}/actions",
            json={
                "operator_id": operator_data["id"],
                "action": {
                    "type": "ARRIVED", "source": source,
                    "location_id": destination.json()["id"],
                    "related_action_id": transfer.json()["id"],
                },
            },
            headers={"Idempotency-Key": "arrival-action-00001"},
        )
        assert arrival.status_code == 201, arrival.text

        bad_arrival = client.post(
            f"/api/people/{person_id}/actions",
            json={
                "operator_id": operator_data["id"],
                "action": {
                    "type": "ARRIVED", "source": source,
                    "location_id": origin.json()["id"],
                    "related_action_id": transfer.json()["id"],
                },
            },
            headers={"Idempotency-Key": "wrong-arrival-00001"},
        )
        assert bad_arrival.status_code == 422
        assert client.get(f"/api/people/table?location=Destino").json()["total"] == 1
        assert client.get(f"/api/people/table?min_age=31").json()["total"] == 0
        assert client.get(f"/api/people/table?max_age=30&action_type=ARRIVED").json()["total"] == 1
        assert client.get(f"/api/people/table?from_date=2026-03-01T00:00:00").status_code == 422
        assert client.get(f"/api/people/table?min_age=40&max_age=20").status_code == 422

        current = client.get("/api/changes").json()["revision"]
        assert current > 0
        assert client.post("/api/locations", json={
            "description": "Outro", "latitude": 10,
        }).status_code == 422

        async def schema_state():
            return await app.state.storage.run(lambda conn: conn.execute(
                "MATCH (s:RelifeState {key: $key}) RETURN s.schema_version AS version, s.revision AS revision",
                {"key": "schema"},
            ).single())

        before = asyncio.run(schema_state())
        asyncio.run(app.state.storage.run(ensure_schema))
        after = asyncio.run(schema_state())
        assert before == after


def test_schema_upgrade_preserves_legacy_records_without_inference(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "migration.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    with TestClient(app) as client:
        operator_data = operator(client)
        person(client, operator_data["id"])

        async def counts():
            return await app.state.storage.run(lambda conn: conn.execute(
                "MATCH (r:Record) RETURN count(r) AS records",
            ).single()["records"])

        before = asyncio.run(counts())
        asyncio.run(app.state.storage.run(lambda conn: conn.execute(
            "MATCH (s:RelifeState {key: $key}) SET s.schema_version = $version",
            {"key": "schema", "version": 1},
        ).consume()))
        asyncio.run(app.state.storage.run(ensure_schema))
        asyncio.run(app.state.storage.run(ensure_schema))
        version = asyncio.run(app.state.storage.run(lambda conn: conn.execute(
            "MATCH (s:RelifeState {key: $key}) RETURN s.schema_version AS version",
            {"key": "schema"},
        ).single()["version"]))
        after = asyncio.run(counts())
        actions = asyncio.run(app.state.storage.run(lambda conn: conn.execute(
            "MATCH (a:Action) RETURN count(a) AS actions",
        ).single()["actions"]))
        assert version == 2
        assert after == before == 1
        assert actions == 0
