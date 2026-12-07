import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import init, {RelateDb} from '@relate/relate-wasm';
import {run,seed,rank,stats,statDetails} from '../src/engine_v59.js';
import {cases} from '../src/scenario_v59.js';
import {actions} from '../src/operations_v59.js';

const module_or_path=await readFile(new URL('../node_modules/@relate/relate-wasm/relate_bg.wasm',import.meta.url));
await init({module_or_path});

function getDb() {
  const db=new RelateDb();
  seed(db);
  return db;
}

test('STATS values and drill-down records are derived from the synthetic graph',()=>{
  const db=getDb();
  assert.deepEqual(stats(db).map(({id,value})=>[id,value]),[
    ['people-assisted',100],
    ['service-encounters',33],
    ['people-discharged',22],
    ['fatalities',19],
    ['missing-persons',15],
    ['people-located',7],
    ['displaced-persons',6],
    ['people-in-shelters',8],
  ]);
  const missing=statDetails(db,'missing-persons');
  const located=statDetails(db,'people-located');
  const discharged=statDetails(db,'people-discharged');
  assert.equal(statDetails(db,'people-assisted').length,100);
  assert.equal(missing.length,15);
  assert.equal(located.length,7);
  assert.equal(discharged.length,22);
  assert.ok(located.every(person=>missing.some(report=>report.personId===person.personId)));
  const allowedTypes=new Set([
    'MISSING_REPORTED','SIGHTED','RESCUED','IDENTIFIED','CARE_STARTED','CARE_ENDED',
    'INTAKE_STARTED','INTAKE_ENDED','HOMELESS_REPORTED','HOUSING_RESTORED','DISCHARGED',
    'TRANSFERRED','ARRIVED','DEATH_REPORTED','SEARCH_CLOSED',
  ]);
  assert.ok(actions.every(action=>allowedTypes.has(action.type)));
  assert.equal(run(db,`MATCH (ended:Action {type:'DISCHARGED'})-[:DISCHARGES_FROM]->(care:Action {type:'CARE_STARTED'})
    RETURN count(ended) AS total`)[0].total,22);
  assert.throws(()=>statDetails(db,'unknown-metric'),/Unknown statistics category/);
});

test('Maria Julia is the default synthetic case with a linked Match candidate',()=>{
  const db=getDb();
  const maria=statDetails(db,'people-assisted').find(person=>person.name==='Maria Julia');
  assert.deepEqual(
    [maria.age,maria.height,maria.weight,maria.hair,maria.eyes,maria.glasses,maria.clothing],
    ['9 years','1.43 m','52 kg','Blonde','Blue','Yes','Red sleeveless dress'],
  );
  assert.equal(cases.find(item=>item.id==='RL-1062').site,null);
  assert.equal(cases.find(item=>item.id==='RL-1062').time,'Not provided');
  assert.equal(run(db,`MATCH (c:Case {id:$id}) RETURN c.source AS source`,{id:'RL-1062'})[0].source,'Synthetic visual reference');
  assert.deepEqual(rank(db,'RL-1062').map(({id,score,blocked})=>[id,score,blocked]),[['NI-062',6,false]]);
});
