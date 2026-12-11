import json
from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import app

DATASET = json.loads((Path(__file__).resolve().parents[1] / "datasets/school-match.json").read_text(encoding="utf-8"))


def test_school_packages_update_data_and_match_evidence(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "combined.rl"))
    endpoint = "/api/demo/school/batches"

    with TestClient(app) as client:
        assert client.post(f"{endpoint}/package-1").status_code == 409
        expected_evidence = {"school-school", "school-age", "school-uniform", "school-hair"}
        for index, batch_id in enumerate(("school", "package-1", "package-2", "package-3")):
            response = client.post(f"{endpoint}/{batch_id}")
            assert response.status_code == 200
            assert response.json()[index]["applied"]
            assert client.post(f"{endpoint}/{batch_id}").json() == response.json()
            assert client.get("/api/people/table").json()["total"] == 0

            notices = client.get("/api/notifications").json()
            assert sum(notice["area"] == "supply" for notice in notices) == index
            snapshot = client.get("/api/demo/school/match").json()
            assert snapshot["case"]["id"] == "RL-2001"
            assert len(snapshot["records"]) == 6
            assert snapshot["personCount"] == 20 + index
            candidate = snapshot["records"][0]
            if index:
                expected_evidence.add(("school-backpack", "school-wristband", "school-manifest")[index - 1])
            assert {signal for source, signal, relation in snapshot["links"]
                    if relation == "OBSERVES" and source == candidate["id"]} == expected_evidence

            assert len(candidate["history"]) == 1 + index
            assert candidate["status"] == candidate["history"][-1]["action"]
            assert client.get(f"/api/people/{candidate['personId']}").status_code == 404
            assert client.get(candidate["photoPath"]).status_code == 200

    with TestClient(app) as client:
        batches = client.get(endpoint).json()
        assert all(batch["applied"] for batch in batches[:4])
        assert not batches[4]["applied"]
        assert client.get("/api/people/table").json()["total"] == 0
        assert client.get("/api/demo/school/match").json()["personCount"] == 23


def test_school_packages_can_be_disabled(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "operational.rl"))
    monkeypatch.setenv("RELIFE_SCHOOL_DEMO_ENABLED", "false")
    with TestClient(app) as client:
        assert client.get("/api/demo/school/batches").json() == []
        assert client.post("/api/demo/school/batches/school").status_code == 404
        assert client.get("/api/people/table").json()["total"] == 0


def test_school_community_expansion_preserves_existing_batches(monkeypatch, tmp_path):

    records = DATASET["people"] + [record for package in DATASET["packages"] for record in package["records"]]
    people = [record for record in records if "person" not in record]
    children = [person for person in people if person["age"] < 12]
    girls = [person for person in children if person["perfil_sintetico"]["genero"] == "feminino"]
    assert len(records) == 54
    assert len(people) == 50
    assert sum(record["age"] < 12 for record in records) == 25
    assert len({record["id"] for record in records}) == 54
    assert sum(person["perfil_sintetico"]["ascendencia_informada"] == "europeia" for person in children) / len(children) >= .55
    assert len(girls) / len(children) >= .60
    european_girls = [person for person in girls if person["perfil_sintetico"]["ascendencia_informada"] == "europeia"]
    assert sum(person["perfil_sintetico"]["cor_cabelo"] == "loiro" for person in european_girls) > len(european_girls) / 2
    assert sum(person["perfil_sintetico"]["usa_oculos"] for person in girls) / len(girls) >= .50
    assert all({"altura_cm_aproximada", "peso_kg_aproximado", "usa_oculos"} <= person["perfil_sintetico"].keys() for person in people)

    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "combined.rl"))
    endpoint = "/api/demo/school/batches"
    with TestClient(app) as client:
        assert client.post(f"{endpoint}/school").status_code == 200
        response = client.post(f"{endpoint}/package-4")
        assert response.status_code == 200, response.text
        assert response.json()[4]["created"] == 23
        assert response.json()[4]["applied"]
        assert client.post(f"{endpoint}/package-4").json() == response.json()
        assert client.get("/api/people/table").json()["total"] == 0
        assert client.get("/api/demo/school/match").json()["personCount"] == 43
        assert client.post(f"{endpoint}/package-5").status_code == 200
        assert client.get("/api/people/table").json()["total"] == 0
        assert client.get("/api/demo/school/match").json()["personCount"] == 47
        assert len(client.get("/api/demo/school/match").json()["records"]) == 6


def test_school_observations_and_locations_follow_contracts():
    from backend.contracts import LocationInput, ObservedTraits

    locations = {item["description"]: item for item in DATASET["locations"]}
    assert DATASET["location_coordinates_are_synthetic"] is True
    assert len(locations) == len(DATASET["locations"]) == 5
    for item in locations.values():
        location = LocationInput.model_validate({key: value for key, value in item.items() if key != "id"})
        assert location.latitude is not None and location.longitude is not None

    records = DATASET["people"] + [record for package in DATASET["packages"] for record in package["records"]]
    people = {record["id"]: record for record in records if "person" not in record}
    assert len(people) == 50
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


def test_school_scenario_actions_produce_valid_situations():
    from collections import Counter, defaultdict
    from datetime import datetime
    from types import SimpleNamespace
    from uuid import NAMESPACE_URL, uuid5

    from backend.contracts import Action, ActionDecisionInput, ActionInput, Source
    from backend.repository import situations_for_person

    identifier = lambda value: uuid5(NAMESPACE_URL, f"school-scenario:{value}")
    records = DATASET["people"] + [record for package in DATASET["packages"] for record in package["records"]]
    people = {record["id"]: record for record in records if "person" not in record}
    locations = {item["id"] for item in DATASET["locations"]}
    operators = {item["id"] for item in DATASET["scenario_operators"]}
    action_items = DATASET["scenario_actions"]
    by_id = {item["id"]: item for item in action_items}
    assert len(by_id) == len(action_items)
    decisions = {item["action"]: item for item in DATASET["scenario_decisions"]}
    assert len(decisions) == 2
    for action_id, decision in decisions.items():
        assert action_id in by_id and decision["operator"] in operators
        ActionDecisionInput.model_validate({"expected_revision": 1, "status": decision["status"],
            "reason": decision["reason"], "source": decision["source"], "operator_id": identifier(decision["operator"])})

    actions = defaultdict(list)
    for item in action_items:
        assert item["person"] in people and item["operator"] in operators and item["location"] in locations
        related_id = item.get("related_action")
        if related_id:
            related = by_id[related_id]
            assert related["person"] == item["person"] and related["type"] == "CARE_STARTED"
            assert item["type"] == "DISCHARGED" and related["occurred_at"] < item["occurred_at"]
        payload = {"type": item["type"], "occurred_at": item["occurred_at"], "time_precision": item["time_precision"],
                   "location_id": identifier(item["location"]), "source": item["source"],
                   "related_action_id": identifier(related_id) if related_id else None}
        parsed = ActionInput.model_validate(payload)
        action = Action(id=identifier(item["id"]), person_id=identifier(item["person"]),
                        recorded_by=identifier(item["operator"]), received_at=datetime.fromisoformat(item["occurred_at"]),
                        confirmation=decisions.get(item["id"], {}).get("status", "reported"), **parsed.model_dump())
        actions[item["person"]].append({"action": action})

    first = people["p01"]
    actions["p01"].append({"action": Action(id=identifier("original-p01"), person_id=identifier("p01"),
        recorded_by=identifier("school-team"), type=first["action"], received_at=datetime.fromisoformat("2026-12-03T08:15:00-03:00"),
        source=Source(supplied_by=first["source"]))})
    codes = Counter()
    for person_id, person in people.items():
        simulated_person = SimpleNamespace(initial=SimpleNamespace(name=person["name"]), identification=None)
        situations = situations_for_person(simulated_person, actions[person_id])
        assert situations, person_id
        codes.update({situation.code for situation in situations})
    assert codes["DISC"] == 2
    assert codes["DECE"] == 2
    assert codes["MISS"] == 1
    assert codes["UNID"] == 1
    assert all(codes[code] > 0 for code in ("CARE", "INTA", "HOME"))
