import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import init, {RelateDb} from '@relate/relate-wasm';
import {seed,rank,review,audit,routes} from '../src/engine.js';
import {nextCheck} from '../src/scenario.js';

const module_or_path=await readFile(new URL('../node_modules/@relate/relate-wasm/relate_bg.wasm',import.meta.url));
await init({module_or_path});
function getDb() {const db=new RelateDb();seed(db);return db;}

test('Relate consulta evidências compartilhadas e expõe a contradição',()=>{
  const [first,second]=rank(getDb(),'RL-1042');
  assert.deepEqual([first.id,first.score,first.blocked],['NI-028',5,false]);
  assert.deepEqual(first.evidence.map(e=>e.id),['E01','E02','E03']);
  assert.deepEqual([second.id,second.score,second.blocked],['NI-031',0,true]);
  assert.match(nextCheck(second),/wristband/);
});

test('Distingue trilha pericial, ausência de hipóteses e ligação entre locais',()=>{
  const db=getDb();
  assert.equal(rank(db,'RL-1044')[0].kind,'Forensic');
  assert.deepEqual(rank(db,'RL-1045'),[]);
  assert.deepEqual(routes(db),[
    {origin:'S2',destination:'A3'},{origin:'S6',destination:'A7'},{origin:'S6',destination:'H8'},
  ]);
  const [first,second]=rank(db,'RL-1046');
  assert.deepEqual([first.id,second.id,second.blocked],['NI-044','NI-045',true]);
  assert.match(nextCheck(second),/timestamp/);
  assert.match(nextCheck(rank(db,'RL-1049')[0]),/destination/);
  assert.equal(rank(db,'RL-1052')[0].kind,'Forensic');
  assert.deepEqual(rank(db,'RL-1054').map(candidate=>[candidate.id,candidate.score]),[['NI-053',4],['NI-054',2]]);
  const [plausible,blocked]=rank(db,'RL-1055');
  assert.equal(plausible.id,'NI-056');
  assert.equal(blocked.blocked,true);
  assert.match(nextCheck(blocked),/serial number/);
  assert.deepEqual(rank(db,'RL-1056'),[]);
  assert.deepEqual(new Set(rank(db,'RL-1057').map(candidate=>candidate.kind)),new Set(['Living','Forensic']));
});

test('Grava e recupera eventos de revisão como relações com justificativa',()=>{
  const db=getDb();
  const entry={caseId:'RL-1042',recordId:'NI-031',decision:'Under review',
    reason:'Check wristband',at:'2026-12-03T17:00:00.000Z'};
  review(db,entry);
  assert.deepEqual(audit(db),[entry]);
});
