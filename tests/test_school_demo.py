from fastapi.testclient import TestClient

from backend.main import app


def test_school_packages_update_data_and_match_evidence(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "relife-demo.rl"))
    endpoint = "/api/demo/school/batches"

    with TestClient(app) as client:
        assert client.post(f"{endpoint}/package-1").status_code == 409
        expected_evidence = {"school-school", "school-age", "school-uniform", "school-hair"}
        for index, batch_id in enumerate(("school", "package-1", "package-2", "package-3")):
            response = client.post(f"{endpoint}/{batch_id}")
            assert response.status_code == 200
            assert response.json()[index]["applied"]
            assert client.post(f"{endpoint}/{batch_id}").json() == response.json()
            assert client.get("/api/people/table").json()["total"] == 20 + index

            snapshot = client.get("/api/demo/school/match").json()
            assert snapshot["case"]["id"] == "RL-2001"
            assert len(snapshot["records"]) == 6
            candidate = snapshot["records"][0]
            if index:
                expected_evidence.add(("school-backpack", "school-wristband", "school-manifest")[index - 1])
            assert {signal for source, signal, relation in snapshot["links"]
                    if relation == "OBSERVES" and source == candidate["id"]} == expected_evidence

            person = client.get(f"/api/people/{candidate['personId']}").json()
            assert len(person["records"]) == 1 + index
            situations = {situation["code"] for situation in person["situations"]}
            assert ("INTA" in situations) == (index >= 1)
            assert ("CARE" in situations) == (index >= 2)
            assert client.get(candidate["photoPath"]).status_code == 200

    with TestClient(app) as client:
        assert all(batch["applied"] for batch in client.get(endpoint).json())
        assert client.get("/api/people/table").json()["total"] == 23


def test_school_packages_are_unavailable_on_operational_database(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "operational.rl"))
    with TestClient(app) as client:
        assert client.get("/api/demo/school/batches").json() == []
        assert client.post("/api/demo/school/batches/school").status_code == 404
        assert client.get("/api/people/table").json()["total"] == 0
