"""Importação persistente e repetível da base sintética escolar."""
import asyncio
import hashlib
import json
import re
from pathlib import Path

from backend import repository as repo
from backend.config import Settings
from backend.contracts import (ActionDecisionInput, ActionInput, ExistingPersonRecord,
                               InitialSubmission, LocationInput, OperatorCreate, submission_payload)
from backend.storage import Storage

DATASET = Path(__file__).resolve().parents[1] / 'datasets' / 'school-match.json'
PREFIX = 'relife-base-school-v1-'


def _fingerprint(value):
    encoded = json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    return hashlib.sha256(encoded).hexdigest()


def sync_image_filenames(conn, data):
    """Atualiza somente os nomes de retrato das pessoas da carga escolar."""
    records = data['people'] + [item for package in data['packages'] for item in package['records']]
    people = [item for item in records if 'person' not in item]
    if len(people) != 50 or len({item['id'] for item in people}) != len(people):
        raise ValueError('Pessoas da carga escolar inválidas')
    seen = set()
    updates = []
    for item in people:
        filename = item['image_filename']
        if not re.fullmatch(r'[a-z0-9-]+_[a-z0-9_]+\.png', filename) or len(filename) > 100:
            raise ValueError('Nome de imagem inválido')
        rows = conn.execute(
            "MATCH (s:Submission {idempotency_key: $key}) "
            "RETURN s.person_id AS person, s.status AS status", {'key': PREFIX + item['id']}).data()
        if len(rows) != 1 or rows[0]['status'] != 'completed' or rows[0]['person'] in seen:
            raise RuntimeError('Vínculo da pessoa escolar ausente ou ambíguo')
        person_id = rows[0]['person']
        seen.add(person_id)
        current = repo._get(conn, 'Person', person_id)
        previous = current.get('image_filename')
        if previous is not None and previous != filename:
            raise RuntimeError('Nome de imagem existente difere do dataset')
        if previous is None:
            updates.append((person_id, filename))
    if updates:
        def work():
            for person_id, filename in updates:
                conn.execute('MATCH (p:Person {id: $id}) SET p.image_filename = $filename',
                             {'id': person_id, 'filename': filename}).consume()
        repo._transaction(conn, work)
    return len(people)


def seed(conn, data):
    if data.get('synthetic') is not True:
        raise ValueError('A carga base precisa estar identificada como sintética')
    markers = conn.execute("MATCH (b:BaseDataset {key: $key}) RETURN b.people AS people, b.records AS records", {'key': PREFIX}).data()
    if len(markers) > 1:
        raise RuntimeError('Marcador de carga base duplicado')
    if markers:
        sync_image_filenames(conn, data)
        return markers[0]['people'], markers[0]['records']
    previous = conn.execute("MATCH (s:Submission) WHERE s.idempotency_key STARTS WITH 'relife-school-' RETURN s.id AS id LIMIT 1").data()
    if previous:
        raise RuntimeError('O banco já contém a carga escolar antiga; é necessária uma migração antes de importar')
    rows = conn.execute('MATCH (o:Operator {declared_name: $name}) RETURN o.id AS id',
                        {'name': data['scenario_operators'][0]['declared_name']}).data()
    if len(rows) > 1:
        raise RuntimeError('Operador da carga base ambíguo')
    operator = rows[0]['id'] if rows else str(repo.create_operator(conn, OperatorCreate.model_validate({
        k: v for k, v in data['scenario_operators'][0].items() if k != 'id'})).id)
    locations = {}
    names = {}
    for item in data['locations']:
        loc, _ = repo.create_location(conn, LocationInput.model_validate({k: v for k, v in item.items() if k != 'id'}))
        locations[item['id']] = str(loc.id)
        names[item['description']] = str(loc.id)
    records = data['people'] + [item for package in data['packages'] for item in package['records']]
    people = {}
    for item in records:
        source = {'supplied_by': item['source'], 'classification': 'Exercício sintético'}
        when = f"2026-12-03T{item['time']}:00-03:00"
        payload = {'operator_id': operator,
                   'record': {'content': item['description'], 'source': source, 'occurred_at': when,
                              'time_precision': 'approximate', 'location_id': names[item['location']]},
                   'action': {'type': item['action'], 'source': source, 'occurred_at': when,
                              'time_precision': 'approximate', 'location_id': names[item['location']]}}
        person_id = people.get(item.get('person'))
        if 'person' in item:
            if person_id is None:
                raise ValueError('Relato anterior ao cadastro da pessoa')
            parsed = ExistingPersonRecord.model_validate(payload)
        else:
            payload['record']['traits'] = item['traits']
            characteristics = [data['evidence'][key][0] for key in item['evidence'] if key != 'age']
            payload['person'] = {'name': item.get('name'), 'age': {'informed': item['age']},
                                 'characteristics': characteristics}
            parsed = InitialSubmission.model_validate(payload)
        fingerprint = _fingerprint([person_id, submission_payload(parsed)])
        result = repo.create_submission(conn, parsed, PREFIX + item['id'], fingerprint, person_id)
        if 'person' not in item:
            people[item['id']] = str(result.person_id)
    actions = {}
    for item in data['scenario_actions']:
        payload = ActionInput.model_validate({
            'type': item['type'], 'occurred_at': item['occurred_at'], 'time_precision': item['time_precision'],
            'source': item['source'], 'location_id': locations[item['location']],
            'related_action_id': actions[item['related_action']].id if item.get('related_action') else None})
        person_id = people[item['person']]
        fingerprint = _fingerprint({'person_id': person_id, 'operator_id': str(operator),
                                    'payload': payload.model_dump(mode='json')})
        actions[item['id']] = repo.create_action(conn, person_id, operator, payload,
                                                 PREFIX + 'action-' + item['id'], fingerprint)
    for decision in data['scenario_decisions']:
        current = repo.action_details(conn, actions[decision['action']].id)
        marker = PREFIX + decision['id']
        if any(entry.source.note == marker for entry in current['decisions']):
            continue
        source = {**decision['source'], 'note': marker}
        repo.decide_action(conn, actions[decision['action']].id, ActionDecisionInput.model_validate({
            'expected_revision': current['action'].revision, 'status': decision['status'],
            'reason': decision['reason'], 'source': source, 'operator_id': operator}))
    sync_image_filenames(conn, data)
    def mark_complete():
        conn.execute("CREATE (:BaseDataset {key: $key, people: $people, records: $records})",
                     {'key': PREFIX, 'people': len(people), 'records': len(records)}).consume()
    repo._transaction(conn, mark_complete)
    return len(people), len(records)


async def run(path):
    data = json.loads(DATASET.read_text(encoding='utf-8'))
    storage = Storage(path)
    await storage.start()
    try:
        await storage.run(repo.ensure_schema)
        return await storage.run(lambda conn: seed(conn, data))
    finally:
        await storage.close()


if __name__ == '__main__':
    settings = Settings()
    people_count, record_count = asyncio.run(run(settings.database_path))
    print(f'Carga base sintética: {people_count} pessoas, {record_count} relatos.')
