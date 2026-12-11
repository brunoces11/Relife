const reviewStorageKey = 'relife-demo-review-key-v1';
let reviewKey;

function browserReviewKey() {
  if (reviewKey) return reviewKey;
  const current = localStorage.getItem(reviewStorageKey);
  if (/^[a-f0-9]{64}$/.test(current ?? '')) return reviewKey = current;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(reviewStorageKey, key);
  return reviewKey = key;
}

export async function demoRequest(path = '', entries) {
  const headers = {};
  if (path === '/reviews') headers['X-Relife-Demo-Review-Key'] = browserReviewKey();
  const options = {headers};
  if (entries !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.method = 'POST';
    options.body = JSON.stringify(entries);
  }
  const response = await fetch('/api/demo/conform' + path, {...options, cache: 'no-store'});
  if (!response.ok) throw new Error('The synthetic Relate dataset is unavailable.');
  return response.json();
}

export let loadError;
const graph = await demoRequest().catch(error => {
  loadError = error;
  return {cases:[], records:[], sites:[], signals:[], links:[], people:[], actions:[]};
});
export const {cases, records, sites, signals, links, people, actions, schoolCaseId} = graph;
export const candidateQuery = `MATCH (c:RelifeDemoCase)-[:DEMO_REPORTS]->(e:RelifeDemoEvidence)<-[:DEMO_OBSERVES]-(r:RelifeDemoRecord)
WHERE c.id=$case_id AND c.dataset=$dataset AND c.version=1
  AND e.dataset=$dataset AND e.version=1 AND r.dataset=$dataset AND r.version=1
RETURN DISTINCT r.id AS candidate, r.payload AS record,
       e.id AS evidence, e.payload AS signal ORDER BY candidate, evidence`;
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
export const getItem = id => [...cases,...records,...sites,...signals,...people,...actions].find(x=>x.id===id);
