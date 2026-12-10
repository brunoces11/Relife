import hashlib
import json
from uuid import uuid4

import pytest
from pydantic import ValidationError

from backend.contracts import (Age, AttachmentFingerprint, ExistingPersonRecord,
                               Identification, IdentifyPerson, InitialPerson,
                               InitialSubmission, LocationInput, Operator, Person,
                               MapAnchorInput, Record, RecordInput, Source, SubmissionKey,
                               identify_person, parse_submission_payload,
                               submission_fingerprint)


def person_input(name=None):
    return InitialPerson(name=name, characteristics=() if name else ("loira", "óculos"),
                         age=Age(estimated_min=8, estimated_max=12))


def person(name=None):
    initial = person_input(name)
    return Person(id=uuid4(), code="MARAX-001", operator_id=uuid4(), sequence=1,
                  initial=initial, current_age=initial.age)


def identification():
    return Identification(name="ANA", identified_at="2026-01-02T12:00:00Z",
                          source=Source(supplied_by="Pessoa"), operator_id=uuid4())


def payload():
    return InitialSubmission(operator_id=uuid4(), person=person_input(),
                             record=RecordInput(content="Relato fictício"))


def test_known_unknown_and_later_identified_are_distinct_and_preserve_history():
    unknown = person()
    assert unknown.reference == "MARAX-001 | NI_LOIRA_ÓCULOS | 08A12"
    known = person("ANA")
    assert known.reference == "MARAX-001 | ANA | 08A12"
    request = IdentifyPerson(expected_revision=1, identification=identification(), age=Age(informed=10))
    updated = identify_person(unknown, request)
    assert updated.reference == "MARAX-001 | I_ANA | 10A"
    assert updated.id == unknown.id and updated.code == unknown.code
    assert updated.initial == unknown.initial and updated.initial.initial_label == "NI_LOIRA_ÓCULOS"
    assert updated.identification == request.identification
    assert updated.age_history[0].previous == unknown.current_age
    assert updated.age_history[0].source == request.identification.source
    assert updated.age_history[0].changed_at == request.identification.identified_at
    assert unknown.revision == 1 and updated.revision == 2
    with pytest.raises(ValueError, match="revision_conflict"):
        identify_person(updated, request)
    with pytest.raises(ValueError, match="person_already_identified"):
        identify_person(updated, request.model_copy(update={"expected_revision": 2}))
    with pytest.raises(ValueError, match="person_already_identified"):
        identify_person(known, request)


def test_unchanged_age_is_not_invented_and_does_not_create_history():
    before = person()
    after = identify_person(before, IdentifyPerson(expected_revision=1, identification=identification()))
    assert after.current_age == before.current_age and after.age_history == ()


@pytest.mark.parametrize("fields", [{}, {"informed": 10, "estimated_min": 8, "estimated_max": 12},
                                   {"estimated_min": 8}, {"estimated_min": 12, "estimated_max": 8},
                                   {"informed": -1}, {"informed": 131}, {"informed": True},
                                   {"informed": 10.5}])
def test_invalid_age_is_rejected(fields):
    with pytest.raises(ValidationError):
        Age(**fields)


def test_age_boundaries_and_ranges():
    assert Age(informed=0).display == "00A"
    assert Age(informed=130).display == "130A"
    assert Age(estimated_min=50, estimated_max=70).display == "50A70"


def test_input_and_codes_validation():
    for values in ({"age": Age(informed=10)}, {"name": "NI_ANA", "age": Age(informed=10)},
                   {"name": "ANA | OUTRA", "age": Age(informed=10)},
                   {"characteristics": ["---"], "age": Age(informed=10)},
                   {"characteristics": ["a", "b", "c", "d"], "age": Age(informed=10)}):
        with pytest.raises(ValidationError):
            InitialPerson(**values)
    with pytest.raises(ValidationError):
        Person(id=uuid4(), code="MARAX-002", operator_id=uuid4(), sequence=1,
               initial=person_input(), current_age=Age(estimated_min=8, estimated_max=12))
    with pytest.raises(ValidationError):
        Operator(id=uuid4(), code="MARA1", declared_name="Nome")
    assert Operator(id=uuid4(), code="MARAX", declared_name="Nome").declared_name == "Nome"


def test_person_does_not_allow_silent_age_or_identity_changes():
    obj = person()
    data = obj.model_dump()
    data["current_age"] = {"informed": 10}
    with pytest.raises(ValidationError):
        Person.model_validate(data)
    data = person("ANA").model_dump()
    data["identification"] = identification().model_dump()
    with pytest.raises(ValidationError):
        Person.model_validate(data)
    with pytest.raises(ValidationError):
        Source()


def test_timestamps_and_location_context_are_explicit():
    loc = LocationInput(description="Tenda A", latitude=-23.5, longitude=-46.6)
    received = "2026-01-01T12:00:00Z"
    event = "2026-01-01T09:00:00Z"
    record = Record(id=uuid4(), person_id=uuid4(), operator_id=uuid4(), submission_id=uuid4(),
                    content="Relato", occurred_at=event, time_precision="approximate",
                    received_at=received, location_id=uuid4(), location_context="visto")
    assert record.occurred_at < record.received_at
    assert loc.description == "Tenda A"
    with pytest.raises(ValidationError):
        RecordInput(content="Relato", occurred_at=event)
    with pytest.raises(ValidationError):
        RecordInput(content="Relato", occurred_at="2026-01-01T09:00:00", time_precision="exact")
    with pytest.raises(ValidationError):
        RecordInput(content="Relato", location_context="visto")
    with pytest.raises(ValidationError):
        LocationInput(description="Tenda", latitude=10)
    assert ExistingPersonRecord(operator_id=uuid4(), record=RecordInput(content="Outro relato"))


def test_map_anchor_uses_only_finite_normalized_image_coordinates():
    assert MapAnchorInput(x=0, y=1).model_dump() == {"x": 0.0, "y": 1.0}
    for values in ({"x": -0.01, "y": 0.5}, {"x": 0.5, "y": 1.01},
                   {"x": float("nan"), "y": 0.5}, {"x": 0.5, "y": float("inf")}):
        with pytest.raises(ValidationError):
            MapAnchorInput(**values)


def test_multipart_payload_schema_enforces_one_person_one_record_and_no_extra_fields():
    item = payload()
    data = item.model_dump(mode="json")
    assert parse_submission_payload(json.dumps(data)) == item
    data["people"] = [data["person"]]
    with pytest.raises(ValidationError):
        parse_submission_payload(json.dumps(data))
    with pytest.raises(ValueError, match="duplicada"):
        parse_submission_payload('{"operator_id":"x","operator_id":"y"}')
    with pytest.raises(ValueError, match="inválida"):
        parse_submission_payload('{"number":NaN}')


def test_idempotency_and_fingerprint_include_bytes_order_names_and_types():
    item = payload()
    a = AttachmentFingerprint(name=" a.jpg ", content_type="image/jpeg", size=1,
                              sha256=hashlib.sha256(b"a").hexdigest())
    b = AttachmentFingerprint(name="b.jpg", content_type="image/jpeg", size=1,
                              sha256=hashlib.sha256(b"b").hexdigest())
    assert a.name == " a.jpg "
    digest = submission_fingerprint(item, (a, b))
    assert digest == submission_fingerprint(parse_submission_payload(item.model_dump_json()), (a, b))
    assert digest != submission_fingerprint(item, (b, a))
    assert digest != submission_fingerprint(item, (a,))
    assert digest != submission_fingerprint(item, (a.model_copy(update={"name": "a.jpg"}), b))
    assert digest != submission_fingerprint(item, (a.model_copy(update={"content_type": "x"}), b))
    assert digest != submission_fingerprint(item, (a.model_copy(update={"sha256": b.sha256}), b))
    altered = item.model_dump(mode="json")
    altered["record"]["content"] = "Relato diferente"
    assert digest != submission_fingerprint(InitialSubmission.model_validate(altered), (a, b))
    assert SubmissionKey(key="12345678-1234-1234-1234-123456789abc")
    for bad in ("short", "x" * 129, "x" * 15 + " ", "x" * 16 + " "):
        with pytest.raises(ValidationError):
            SubmissionKey(key=bad)
