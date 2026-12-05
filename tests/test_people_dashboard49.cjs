'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('people-dashboard/people_v49.js', 'utf8');
const examples = JSON.parse(fs.readFileSync('backend/dashboard_demo.json', 'utf8'));
const tick = () => new Promise(resolve => setImmediate(resolve));
const person = (id, name = null) => ({id, code: 'BRUNO-001', initial: {name}, identification: null,
  reference: `BRUNO-001 | ${name || 'NI_CAMISA_AZUL'} | 20A30`});
const ok = data => ({ok: true, json: async () => data});
function root() {
  const nodes = new Map();
  function element(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      innerHTML: '', textContent: '', hidden: false, events: {}, attributes: {},
      addEventListener(name, fn) { this.events[name] = fn; },
      setAttribute(name, value) { this.attributes[name] = value; },
      querySelector(child) { return element(`${selector} ${child}`); },
    });
    return nodes.get(selector);
  }
  return {isConnected: true, querySelector: element};
}
function mount(fetch, view = root()) {
  const window = {};
  vm.runInNewContext(source, {window, fetch});
  window.RelifePeople.mount(view);
  return view;
}
const cards = view => (view.querySelector('.people-grid').innerHTML.match(/data-person-id=/g) || []).length;

test('cadastros operacionais e métricas demonstrativas permanecem separados', async () => {
  const view = mount(async url => ok(url === '/api/people' ? [person('one'), person('two', '<Ana>')]
    : {people: examples, synthetic: true}));
  await tick();
  assert.equal(cards(view), 2);
  assert.doesNotMatch(view.querySelector('.people-grid').innerHTML, /DEMOX|<img /);
  assert.equal(view.querySelector('[data-metric="assisted"]').textContent, '2');
  assert.equal(view.querySelector('[data-metric="identified"]').textContent, '1');
  const demo = view.querySelector('[data-metric="discharged"]');
  assert.match(demo.textContent, /^Exemplo: /);
  assert.equal(demo.attributes['data-synthetic'], 'true');
  assert.match(view.querySelector('[data-person-detail]').innerHTML, /20A30/);
  assert.match(view.querySelector('[data-person-detail]').innerHTML, /Não informada de forma estruturada/);
  assert.equal(view.querySelector('.people-grid').relifeChatContext().total, 2);
});

test('a falha dos exemplos não impede a consulta de pessoas nem converte desconhecido em zero', async () => {
  const view = mount(async url => url === '/api/people' ? ok([person('one')]) : {ok: false});
  await tick();
  assert.equal(cards(view), 1);
  assert.equal(view.querySelector('[data-metric="discharged"]').textContent, '—');
  assert.equal(view.querySelector('[data-metric="assisted"]').textContent, '1');
});

test('a falha operacional não exibe os exemplos como cadastros e pode ser recuperada', async () => {
  let failed = true;
  const view = mount(async url => url === '/api/people' ? (failed ? {ok: false} : ok([person('one', '<Nome>')]))
    : ok({people: examples, synthetic: true}));
  await tick();
  assert.equal(cards(view), 0);
  assert.equal(view.querySelector('[data-metric="assisted"]').textContent, '—');
  assert.equal(view.querySelector('.people-grid').relifeChatContext().error, 'people_unavailable');
  failed = false;
  await view.querySelector('.people-refresh').events.click();
  assert.equal(cards(view), 1);
  assert.match(view.querySelector('[data-person-detail]').innerHTML, /&lt;Nome&gt;/);
});

test('atualização e identificação posterior usam a referência canônica; resposta de aba abandonada é descartada', async () => {
  let pending;
  const view = root();
  mount(url => url === '/api/people' ? new Promise(resolve => {pending = resolve;}) : Promise.resolve(ok(null)), view);
  view.isConnected = false;
  pending(ok([person('old')]));
  await tick();
  assert.equal(cards(view), 0);
  const updated = {...person('new'), identification: {name: 'Ana'}, reference: 'BRUNO-001 | I_Ana | 28A'};
  const next = mount(async url => ok(url === '/api/people' ? [updated] : null));
  await tick();
  assert.equal(cards(next), 1);
  assert.equal(next.querySelector('[data-metric="identified"]').textContent, '1');
  assert.match(next.querySelector('[data-person-detail]').innerHTML, /I_Ana/);
});
