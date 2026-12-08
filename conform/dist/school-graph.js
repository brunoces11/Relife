import {run} from './engine-core-v59.js';

export function loadSchoolGraph(db, school) {
  if (!school?.case) return;
  run(db, 'CREATE (:Case {id: $id, name: $name, kind: "Case"})', school.case);
  run(db, `UNWIND $records AS item
    CREATE (:Record {id: item.id, name: item.name, kind: item.kind, source: item.source})`,
    {records: school.records});
  run(db, `UNWIND $signals AS item
    CREATE (:Evidence {id: item.id, name: item.label, kind: item.type, points: item.points})`,
    {signals: school.signals});
  run(db, `UNWIND $links AS link MATCH (c:Case {id: link[0]}), (e:Evidence {id: link[1]})
    CREATE (c)-[:REPORTS]->(e)`, {links: school.links.filter(link => link[2] === 'REPORTS')});
  run(db, `UNWIND $links AS link MATCH (r:Record {id: link[0]}), (e:Evidence {id: link[1]})
    CREATE (r)-[:OBSERVES]->(e)`, {links: school.links.filter(link => link[2] === 'OBSERVES')});
}
