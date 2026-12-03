import demo from './demo-data.json' with {type:'json'};

export const {cases, records, sites, signals} = demo;
export const links = [
  ...cases.map(c=>[c.id,c.site,'LAST_SEEN_AT']),
  ...records.map(r=>[r.id,r.site,'RECORDED_AT']),
  ...demo.reports.map(([caseId,signal])=>[caseId,signal,'REPORTS']),
  ...demo.observations.map(([recordId,signal])=>[recordId,signal,'OBSERVES']),
  ...demo.transfers.map(([origin,destination])=>[origin,destination,'TRANSFERRED_TO']),
];

export const candidateQuery = `MATCH (c:Case)-[:REPORTS]->(e:Evidence)<-[:OBSERVES]-(r:Record)
WHERE c.id = $caseId
RETURN r.id AS candidate, r.kind AS kind, e.id AS evidence,
       e.name AS signal, e.kind AS category, e.points AS weight
ORDER BY candidate, evidence`;
export const auditQuery = `MATCH (c:Case {id: $caseId}), (r:Record {id: $recordId})
CREATE (c)-[:REVIEWED {decision: $decision, reason: $reason, at: $at}]->(r)`;
export const routeQuery = `MATCH (origin:Place)-[:TRANSFERRED_TO]->(destination:Place)
RETURN origin.id AS origin, destination.id AS destination ORDER BY origin, destination`;
export const visuals = {
  'RL-1042': ['mochila-relato','Backpack reported by family'],
  'NI-028': ['mochila-abrigo','Backpack photographed at intake'],
  'NI-031': ['mochila-abrigo','Reference photo of the item'],
};
export function nextCheck(candidate) {
  const conflict = candidate.evidence.find(e=>e.weight<0);
  if (conflict?.id==='E04') return 'Ask the care unit for the original wristband record and compare the code with the family report.';
  if (conflict?.id==='E10') return 'Compare the original intake timestamp with the evacuation manifest before referring this lead.';
  if (conflict?.id==='E26') return 'Compare the original equipment serial number with the employer inventory before referral.';
  if (conflict) return 'Ask the transfer coordinator to verify the destination and receiving site before referring this lead.';
  if (candidate.kind==='Forensic') return 'Refer the source records to the forensic team for review of ante-mortem and post-mortem documentation.';
  if (candidate.evidence.some(e=>e.type==='Route')) return 'Ask the field team to verify the departure from the rescue site and the shelter intake log.';
  return 'Ask the field team that recorded the observation for a second source.';
}
export const getItem = id => [...cases,...records,...sites,...signals].find(x=>x.id===id);
