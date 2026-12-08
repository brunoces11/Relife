import init, {RelateDb} from './engine/relate.js';
import {seed,rank,review,audit,routes,stats,statDetails} from './engine-core-v59.js';

import {loadSchoolGraph} from './school-graph.js';

const ready = init().then(() => {
  const db = new RelateDb();
  seed(db);
  return db;
});

self.onmessage = async ({data:{request, action, payload}}) => {
  try {
    const db = await ready;
    let result;
    if (action === 'restore') {
      loadSchoolGraph(db,payload.school);
      payload.history.forEach(entry=>review(db,entry));
      result = {audit:audit(db),routes:routes(db)};
    }
    if (action === 'rank') result = rank(db,payload);
    if (action === 'stats') result = stats(db);
    if (action === 'stat-details') result = statDetails(db,payload);
    if (action === 'review') {
      const candidate = rank(db,payload.caseId).find(item=>item.id===payload.recordId);
      const expected = candidate?.kind==='Forensic' ? 'Referred to forensic team' : 'Referred to search team';
      if (!candidate || !payload.reason.trim() || !['Under review','Dismissed',expected].includes(payload.decision)
        || (candidate.blocked && payload.decision===expected)) throw new Error('This decision conflicts with the evidence on file.');
      review(db,payload);
      result = audit(db);
    }
    self.postMessage({request,result});
  } catch (error) {
    self.postMessage({request,error:error.message});
  }
};
