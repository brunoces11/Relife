import {cases, records, signals, sites, links, candidateQuery, auditQuery, routeQuery} from './scenario.js';

export function run(db, statement, parameters) {
  const result = JSON.parse(db.execute(statement, parameters ? JSON.stringify(parameters) : null));
  if (result.error) throw new Error(result.error);
  return result.rows;
}

export function seed(db) {
  const groups = {Case:cases, Record:records, Evidence:signals, Place:sites};
  for (const [label, items] of Object.entries(groups)) {
    run(db, `UNWIND $items AS item CREATE (:${label} {id: item.id, name: item.name, kind: item.kind, points: item.points})`, {
      items: items.map(item => ({id:item.id,name:item.name ?? item.label,kind:item.kind ?? item.type ?? label,points:item.points ?? 0})),
    });
  }
  for (const type of new Set(links.map(link=>link[2]))) {
    const rows = links.filter(link=>link[2]===type).map(([source,target])=>({source,target}));
    run(db, `UNWIND $rows AS row MATCH (a {id: row.source}), (b {id: row.target}) CREATE (a)-[:${type}]->(b)`, {rows});
  }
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
