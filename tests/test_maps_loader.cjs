'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('maps/maps_v2.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness(fetchImpl) {
  const window = {};
  const scripts = [], timers = [];
  const context = {window, URLSearchParams, fetch: fetchImpl,
    document: {createElement: () => ({}), head: {append(script) {scripts.push(script);}}},
    setTimeout(fn) {timers.push(fn); return timers.length - 1;}, clearTimeout() {}};
  vm.runInNewContext(source, context);
  return {window, scripts, timers};
}
const ok = key => ({ok: true, json: async () => ({browser_key: key})});

test('falha antes do script permite nova consulta e compartilha chamadas simultâneas', async () => {
  let calls = 0;
  const h = harness(async () => ok(++calls === 1 ? '' : 'fake-test-key'));
  const first = h.window.RelifeMaps.load();
  assert.equal(first, h.window.RelifeMaps.load());
  await assert.rejects(first, /missing_key/);
  assert.equal(calls, 1); assert.equal(h.scripts.length, 0);
  const second = h.window.RelifeMaps.load();
  assert.equal(second, h.window.RelifeMaps.load());
  await tick(); assert.equal(calls, 2); assert.equal(h.scripts.length, 1);
  h.window.google = {maps: {fake: true}}; h.window.relifeMapsReady();
  assert.equal((await second).fake, true);
  assert.equal(await h.window.RelifeMaps.load(), h.window.google.maps);
  assert.equal(calls, 2); assert.equal(h.scripts.length, 1);
});

test('falhas de rede, HTTP e JSON da configuração permitem nova tentativa', async () => {
  let calls = 0;
  const h = harness(async () => {
    calls++;
    if (calls === 1) throw Error('network');
    if (calls === 2) return {ok: false};
    if (calls === 3) return {ok: true, json: async () => {throw Error('json');}};
    return ok('');
  });
  for (const error of [/network/, /configuration/, /json/, /missing_key/])
    await assert.rejects(h.window.RelifeMaps.load(), error);
  assert.equal(calls, 4); assert.equal(h.scripts.length, 0);
});

for (const failure of ['network', 'timeout', 'authentication']) {
  test(`falha ${failure} após inserção não insere outro script`, async () => {
    let calls = 0;
    const h = harness(async () => {calls++; return ok('fake-test-key');});
    const first = h.window.RelifeMaps.load();
    await tick();
    const lateCallback = h.window.relifeMapsReady;
    assert.equal(h.scripts.length, 1);
    if (failure === 'network') h.scripts[0].onerror();
    if (failure === 'timeout') h.timers[0]();
    if (failure === 'authentication') h.window.gm_authFailure();
    await assert.rejects(first, new RegExp(failure));
    h.window.google = {maps:{fake:true}};
    lateCallback();
    await assert.rejects(h.window.RelifeMaps.load(), new RegExp(failure));
    assert.equal(calls, 1); assert.equal(h.scripts.length, 1);
  });
}
