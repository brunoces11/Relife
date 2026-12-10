import json

from fastapi.testclient import TestClient

from backend.main import app


def configured(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "graph-queries.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")


def test_approved_queries_return_local_graph_evidence_and_respect_ontology(monkeypatch, tmp_path):
    configured(monkeypatch, tmp_path)
    with TestClient(app) as client:
        operator = client.post("/api/operators", json={"declared_name": "Operadora"}).json()
        rescue_site = client.post("/api/locations", json={"description": "Rescue Site"}).json()
        shelter = client.post("/api/locations", json={"description": "Shelter"}).json()
        submission = client.post(
            "/api/submissions",
            files={"payload": (None, json.dumps({
                "operator_id": operator["id"],
                "person": {"characteristics": ["blue coat"], "age": {"informed": 34}},
                "record": {
                    "content": "Family report from the rescue site",
                    "location_id": rescue_site["id"],
                    "source": {"supplied_by": "Family"},
                },
            }))},
            headers={"Idempotency-Key": "graph-query-person-0001"},
        )
        assert submission.status_code == 201, submission.text
        person_id = submission.json()["person_id"]
        person = client.get(f"/api/people/{person_id}").json()["person"]
        source = {"supplied_by": "Field team"}

        def add_action(key, action):
            response = client.post(
                f"/api/people/{person_id}/actions",
                json={"operator_id": operator["id"], "action": action},
                headers={"Idempotency-Key": key},
            )
            assert response.status_code == 201, response.text
            return response.json()

        missing = add_action("graph-query-missing-0001", {
            "type": "MISSING_REPORTED", "source": source,
        })
        care = add_action("graph-query-care-00001", {
            "type": "CARE_STARTED", "source": source,
        })
        intake = add_action("graph-query-intake-0001", {
            "type": "INTAKE_STARTED", "source": source,
        })
        homeless = add_action("graph-query-homeless-001", {
            "type": "HOMELESS_REPORTED", "source": source,
        })
        details = client.get(f"/api/people/{person_id}").json()
        assert {item["code"] for item in details["situations"]} == {"CARE", "HOME", "MISS", "UNID"}
        assert {intake["id"], care["id"], homeless["id"]} <= {item["action"]["id"] for item in details["actions"]}
        assert client.get("/api/people/table?situation=INTA").json()["total"] == 0
        assert client.get("/api/people/table?situation=CARE").json()["total"] == 1
        assert "INTA" not in client.get("/api/dashboard/situations").json()["counts"]
        transfer = add_action("graph-query-transfer-001", {
            "type": "TRANSFERRED", "source": source,
            "origin_location_id": rescue_site["id"],
            "destination_location_id": shelter["id"],
        })
        decision = client.post(
            f"/api/actions/{care['id']}/decisions",
            json={
                "expected_revision": 1, "status": "confirmed",
                "reason": "Confirmed by the care team", "source": source,
                "operator_id": operator["id"],
            },
        )
        assert decision.status_code == 201, decision.text

        catalog = client.get("/api/graph/queries")
        assert catalog.status_code == 200
        queries = catalog.json()
        assert len(queries) == 10
        assert all("CREATE" not in item["cypher"] and "DELETE" not in item["cypher"] for item in queries)

        def run(query_id, parameters=None):
            response = client.post(
                f"/api/graph/queries/{query_id}",
                json={"parameters": parameters or {}},
            )
            assert response.status_code == 200, response.text
            result = response.json()
            assert result["local_only"] is True
            assert result["id"] == query_id
            return result

        count_result = run("people-count")
        assert count_result["rows"] == [{"People": 1}]
        assert count_result["graph"]["nodes"] == []
        assert run("unidentified-people")["rows"][0]["Code"] == person["code"]
        missing_result = run("active-searches")
        assert [(row["Situation"], row["Action ID"]) for row in missing_result["rows"]] == [
            ("MISS", missing["id"]),
        ]
        assert missing["id"] in {node["id"] for node in missing_result["graph"]["nodes"]}
        care_result = run("active-care-shelter")
        assert {(row["Situation"], row["Action ID"]) for row in care_result["rows"]} == {
            ("CARE", care["id"]), ("HOME", homeless["id"]),
        }
        recent_result = run("recent-reports")
        assert recent_result["rows"][0]["Record ID"] == submission.json()["record_id"]
        recent_node_ids = {node["id"] for node in recent_result["graph"]["nodes"]}
        assert submission.json()["record_id"] in recent_node_ids
        assert not {missing["id"], care["id"], transfer["id"]} & recent_node_ids
        assert run("reports-at-location", {"location": "Rescue Site"})["count"] == 1
        assert {row["Action ID"] for row in run("actions-to-review")["rows"]} == {
            missing["id"], intake["id"], homeless["id"], transfer["id"],
        }
        assert {row["Action ID"] for row in run("transfers-awaiting-arrival")["rows"]} == {
            transfer["id"],
        }
        arrival = add_action("graph-query-arrival-0001", {
            "type": "ARRIVED", "source": source,
            "location_id": shelter["id"], "related_action_id": transfer["id"],
        })
        assert {row["Action ID"] for row in run("transfers-awaiting-arrival")["rows"]} == {
            transfer["id"],
        }
        arrival_decision = client.post(
            f"/api/actions/{arrival['id']}/decisions",
            json={
                "expected_revision": 1, "status": "confirmed",
                "reason": "Arrival confirmed at the shelter", "source": source,
                "operator_id": operator["id"],
            },
        )
        assert arrival_decision.status_code == 201, arrival_decision.text
        assert run("transfers-awaiting-arrival")["rows"] == []
        timeline = run("person-timeline", {"person_code": person["code"]})
        assert {row["Type"] for row in timeline["rows"]} == {"Record", "Action"}
        decision_ids = {row["Decision ID"] for row in run("review-decisions")["rows"]}
        assert decision.json()["decisions"][0]["id"] in decision_ids
        assert arrival_decision.json()["decisions"][0]["id"] in decision_ids
        decisions_graph = run("review-decisions")["graph"]
        decisions_node_ids = {node["id"] for node in decisions_graph["nodes"]}
        assert decision.json()["decisions"][0]["id"] in decisions_node_ids
        assert care["id"] in decisions_node_ids

        assert client.post("/api/graph/queries/arbitrary", json={"parameters": {}}).status_code == 404
        assert client.post(
            "/api/graph/queries/reports-at-location",
            json={"parameters": {"location": "Rescue Site", "cypher": "MATCH (n) RETURN n"}},
        ).status_code == 422
        assert client.post(
            "/api/graph/queries/person-timeline",
            json={"parameters": {"person_code": "MARAX-001' MATCH (n) DELETE n"}},
        ).status_code == 422


def test_person_timeline_is_capped_at_50_rows(monkeypatch, tmp_path):
    configured(monkeypatch, tmp_path)
    with TestClient(app) as client:
        operator = client.post("/api/operators", json={"declared_name": "Operadora"}).json()
        submission = client.post(
            "/api/submissions",
            files={"payload": (None, json.dumps({
                "operator_id": operator["id"],
                "person": {"characteristics": ["green coat"], "age": {"informed": 29}},
                "record": {"content": "Initial report"},
            }))},
            headers={"Idempotency-Key": "timeline-cap-initial-0001"},
        )
        assert submission.status_code == 201, submission.text
        person_id = submission.json()["person_id"]
        person = client.get(f"/api/people/{person_id}").json()["person"]
        for index in range(50):
            response = client.post(
                f"/api/people/{person_id}/records",
                json={"operator_id": operator["id"], "record": {"content": f"Update {index}"}},
                headers={"Idempotency-Key": f"timeline-cap-{index:04d}"},
            )
            assert response.status_code == 201, response.text

        response = client.post(
            "/api/graph/queries/person-timeline",
            json={"parameters": {"person_code": person["code"]}},
        )
        assert response.status_code == 200, response.text
        result = response.json()
        assert result["count"] == 50
        assert result["truncated"] is True
