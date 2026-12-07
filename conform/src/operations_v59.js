const personId = value => `SYN-P-${String(value).padStart(4, '0')}`;

export const people = Array.from({length: 100}, (_, index) => {
  const id = personId(index + 1);
  return {id, name: `Person ${id}`};
});

people[0] = {
  id: personId(1),
  name: 'Maria Julia',
  age: '9 years',
  height: '1.43 m',
  weight: '52 kg',
  hair: 'Blonde',
  eyes: 'Blue',
  glasses: 'Yes',
  clothing: 'Red sleeveless dress',
  photoPath: 'maria-julia-synthetic.png',
};

const actions = [];
function addAction(type, personId, metricCategory, summary, relatedActionId) {
  const action = {
    id: `SYN-A-${String(actions.length + 1).padStart(4, '0')}`,
    type,
    personId,
    metricCategory,
    summary,
    confirmation: 'reported',
    source: 'Synthetic exercise data',
  };
  if (relatedActionId) action.relatedActionId = relatedActionId;
  actions.push(action);
  return action;
}

const careActions = new Map();
for (const person of people.slice(1, 34)) {
  careActions.set(person.id, addAction('CARE_STARTED', person.id, 'SERVICE_ENCOUNTER', 'Care episode started; synthetic encounter reported').id);
}
for (const person of people.slice(1, 23)) {
  addAction('DISCHARGED', person.id, 'PEOPLE_DISCHARGED', 'Discharge reported', careActions.get(person.id));
}
for (const person of people.slice(34, 53)) {
  addAction('DEATH_REPORTED', person.id, 'FATALITY', 'Death reported; not independently verified');
}
for (const person of [people[0], ...people.slice(53, 67)]) {
  addAction('MISSING_REPORTED', person.id, 'MISSING_PERSON', 'Missing-person report recorded');
}
for (const person of people.slice(53, 60)) {
  addAction('SIGHTED', person.id, 'PEOPLE_LOCATED', 'Sighting reported; identity not inferred');
}
for (const person of people.slice(67, 73)) {
  addAction('HOMELESS_REPORTED', person.id, 'DISPLACED_PERSON', 'Displacement or housing loss reported');
}
for (const person of people.slice(73, 81)) {
  addAction('INTAKE_STARTED', person.id, 'PEOPLE_IN_SHELTERS', 'Shelter intake reported; arrival not confirmed');
}

export {actions};

export const statistics = [
  {id: 'people-assisted', label: 'People Assisted', description: 'Synthetic person profiles in this exercise.', kind: 'people'},
  {id: 'service-encounters', label: 'Service Encounters', description: 'Synthetic care-start actions; a person may also appear in other metrics.', kind: 'action', metricCategory: 'SERVICE_ENCOUNTER'},
  {id: 'people-discharged', label: 'People Discharged', description: 'Synthetic discharge reports linked to the care episode they close.', kind: 'action', metricCategory: 'PEOPLE_DISCHARGED'},
  {id: 'fatalities', label: 'Fatalities', description: 'Synthetic death reports; not independently verified.', kind: 'action', metricCategory: 'FATALITY'},
  {id: 'missing-persons', label: 'Missing Persons', description: 'Synthetic missing-person reports.', kind: 'action', metricCategory: 'MISSING_PERSON'},
  {id: 'people-located', label: 'People Located', description: 'Synthetic sightings; these do not establish identity.', kind: 'action', metricCategory: 'PEOPLE_LOCATED'},
  {id: 'displaced-persons', label: 'Displaced Persons', description: 'Synthetic reports of displacement or housing loss.', kind: 'action', metricCategory: 'DISPLACED_PERSON'},
  {id: 'people-in-shelters', label: 'People in Shelters', description: 'Synthetic intake reports; shelter arrival is not confirmed.', kind: 'action', metricCategory: 'PEOPLE_IN_SHELTERS'},
];
