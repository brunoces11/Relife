import {cases, records, signals, sites, links, people, actions, candidateQuery, auditQuery, routeQuery} from './scenario_v59.js';
import {statistics} from './operations_v59.js';

export function run(db, statement, parameters) {
  const result = JSON.parse(db.execute(statement, parameters ? JSON.stringify(parameters) : null));
  if (result.error) throw new Error(result.error);
  return result.rows;
}

export function seed(db) {
  const groups = {Case:cases, Record:records, Evidence:signals, Place:sites};
  for (const [label, items] of Object.entries(groups)) {
    run(db, `UNWIND $items AS item CREATE (:${label} {id: item.id, name: item.name, kind: item.kind, points: item.points, source: item.source})`, {
      items: items.map(item => ({id:item.id,name:item.name ?? item.label,kind:item.kind ?? item.type ?? label,points:item.points ?? 0,source:item.source})),
    });
  }
  run(db, `UNWIND $items AS item CREATE (:Person {
    id:item.id, name:item.name, age:item.age, height:item.height, weight:item.weight,
    hair:item.hair, eyes:item.eyes, glasses:item.glasses, clothing:item.clothing,
    photoPath:item.photoPath
  })`, {items:people});
  run(db, `UNWIND $items AS item CREATE (:Action {
    id:item.id, type:item.type, metricCategory:item.metricCategory, summary:item.summary,
    confirmation:item.confirmation, source:item.source, relatedActionId:item.relatedActionId
  })`, {items:actions});
  for (const type of new Set(links.map(link=>link[2]))) {
    const rows = links.filter(link=>link[2]===type).map(([source,target])=>({source,target}));
    run(db, `UNWIND $rows AS row MATCH (a {id: row.source}), (b {id: row.target}) CREATE (a)-[:${type}]->(b)`, {rows});
  }
  run(db, `UNWIND $rows AS row MATCH (a:Action {id: row.actionId}), (p:Person {id: row.personId})
    CREATE (a)-[:CONCERNS]->(p)`, {
    rows:actions.map(action=>({actionId:action.id,personId:action.personId})),
  });
  const closures=actions.filter(action=>action.relatedActionId)
    .map(action=>({actionId:action.id,relatedActionId:action.relatedActionId}));
  run(db, `UNWIND $rows AS row MATCH (a:Action {id: row.actionId}), (related:Action {id: row.relatedActionId})
    CREATE (a)-[:DISCHARGES_FROM]->(related)`, {rows:closures});
}

export function rank(db, caseId) {
  const candidates = new Map();
  for (const row of run(db, candidateQuery, {caseId})) {
    const item = candidates.get(row.candidate) ?? {id:row.candidate, kind:row.kind, score:0, evidence:[], blocked:false};
    item.evidence.push({id:row.evidence,label:row.signal,type:row.category,weight:row.weight});
    item.score += row.weight;
    item.blocked ||= row.weight < 0;
    candidates.set(item.id,item);
  }
  return [...candidates.values()].sort((a,b)=>Number(a.blocked)-Number(b.blocked) || b.score-a.score || a.id.localeCompare(b.id));
}

export const review = (db, entry) => run(db, auditQuery, entry);
export const routes = db => run(db, routeQuery);
export const audit = db => run(db,`MATCH (c:Case)-[a:REVIEWED]->(r:Record)
RETURN c.id AS caseId, r.id AS recordId, a.decision AS decision, a.reason AS reason, a.at AS at ORDER BY at DESC`);

export function stats(db) {
  return statistics.map(metric => {
    const query = metric.kind === 'people'
      ? 'MATCH (p:Person) RETURN count(p) AS total'
      : 'MATCH (a:Action {metricCategory: $category}) RETURN count(a) AS total';
    const parameters = metric.metricCategory ? {category:metric.metricCategory} : undefined;
    return {...metric, value:run(db, query, parameters)[0].total};
  });
}

export function statDetails(db, id) {
  const metric = statistics.find(item=>item.id===id);
  if (!metric) throw new Error('Unknown statistics category.');
  if (metric.kind === 'people') {
    return run(db, `MATCH (p:Person)
      RETURN p.id AS personId, p.name AS name, p.age AS age, p.height AS height,
      p.weight AS weight, p.hair AS hair, p.eyes AS eyes, p.glasses AS glasses,
      p.clothing AS clothing, p.photoPath AS photoPath
      ORDER BY p.id`);
  }
  return run(db, `MATCH (a:Action {metricCategory: $category})-[:CONCERNS]->(p:Person)
    RETURN p.id AS personId, p.name AS name, p.age AS age, p.height AS height,
    p.weight AS weight, p.hair AS hair, p.eyes AS eyes, p.glasses AS glasses,
    p.clothing AS clothing, p.photoPath AS photoPath,
    a.id AS actionId, a.type AS actionType, a.summary AS summary, a.source AS actionSource,
    a.relatedActionId AS relatedActionId, a.confirmation AS confirmation
    ORDER BY p.id`, {category:metric.metricCategory});
}
