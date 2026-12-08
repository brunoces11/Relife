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
        batches = client.get(endpoint).json()
        assert all(batch["applied"] for batch in batches[:4])
        assert not batches[4]["applied"]
        assert client.get("/api/people/table").json()["total"] == 23


def test_school_packages_are_unavailable_on_operational_database(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "operational.rl"))
    with TestClient(app) as client:
        assert client.get("/api/demo/school/batches").json() == []
        assert client.post("/api/demo/school/batches/school").status_code == 404
        assert client.get("/api/people/table").json()["total"] == 0


def test_school_community_expansion_preserves_existing_batches(monkeypatch, tmp_path):
    from backend.school_demo import DATASET

    records = DATASET["people"] + [record for package in DATASET["packages"] for record in package["records"]]
    people = [record for record in records if "person" not in record]
    children = [person for person in people if person["age"] < 12]
    girls = [person for person in children if person["perfil_sintetico"]["genero"] == "feminino"]
    assert len(records) == 50
    assert len(people) == 46
    assert sum(record["age"] < 12 for record in records) == 25
    assert len({record["id"] for record in records}) == 50
    assert sum(person["perfil_sintetico"]["ascendencia_informada"] == "europeia" for person in children) / len(children) >= .55
    assert len(girls) / len(children) >= .60
    european_girls = [person for person in girls if person["perfil_sintetico"]["ascendencia_informada"] == "europeia"]
    assert sum(person["perfil_sintetico"]["cor_cabelo"] == "loiro" for person in european_girls) > len(european_girls) / 2
    assert sum(person["perfil_sintetico"]["usa_oculos"] for person in girls) / len(girls) >= .50
    assert all({"altura_cm_aproximada", "peso_kg_aproximado", "usa_oculos"} <= person["perfil_sintetico"].keys() for person in people)

    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "relife-demo.rl"))
    endpoint = "/api/demo/school/batches"
    with TestClient(app) as client:
        assert client.post(f"{endpoint}/school").status_code == 200
        response = client.post(f"{endpoint}/package-4")
        assert response.status_code == 200, response.text
        assert response.json()[-1]["created"] == 23
        assert response.json()[-1]["applied"]
        assert client.post(f"{endpoint}/package-4").json() == response.json()
        assert client.get("/api/people/table").json()["total"] == 43
        assert len(client.get("/api/demo/school/match").json()["records"]) == 6


def test_school_observations_and_locations_follow_contracts():
    from backend.contracts import LocationInput, ObservedTraits
    from backend.school_demo import DATASET

    locations = {item["description"]: item for item in DATASET["locations"]}
    assert DATASET["location_coordinates_are_synthetic"] is True
    assert len(locations) == len(DATASET["locations"]) == 5
    for item in locations.values():
        location = LocationInput.model_validate({key: value for key, value in item.items() if key != "id"})
        assert location.latitude is not None and location.longitude is not None

    records = DATASET["people"] + [record for package in DATASET["packages"] for record in package["records"]]
    people = {record["id"]: record for record in records if "person" not in record}
    assert len(people) == 46
    for record in records:
        assert record["location"] in locations
        if "person" in record:
            assert record["person"] in people
            continue
        profile = record["perfil_sintetico"]
        traits = ObservedTraits.model_validate(record["traits"])
        assert traits.gender == profile["genero"]
        assert traits.hair == profile["cor_cabelo"]
        assert traits.glass is profile["usa_oculos"]
        assert traits.height_cm.minimum <= profile["altura_cm_aproximada"] <= traits.height_cm.maximum
        assert traits.weight_kg.minimum <= profile["peso_kg_aproximado"] <= traits.weight_kg.maximum
