'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('people-dashboard/people_v45.js', 'utf8');
const dataset = JSON.parse(fs.readFileSync('backend/dashboard_demo.json', 'utf8'));
const tick = () => new Promise(resolve => setImmediate(resolve));
const payload = (people = dataset) => ({ok: true, json: async () => ({people, synthetic: true})});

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
function harness(fetch) {
  const window = {};
  vm.runInNewContext(source, {window, fetch});
  return window.RelifePeople;
}
function galleryCounts(view) {
  const html = view.querySelector('.people-grid').innerHTML;
  return {cards: (html.match(/data-person-id=/g) || []).length, photos: (html.match(/<img /g) || []).length};
}

test('monta sem conteúdo estático e exibe somente os 22 exemplos recebidos da API', async () => {
  let finish;
  const response = new Promise(resolve => {finish = resolve;});
  const requests = [];
  const dashboard = harness(url => {requests.push(url); return response;});
  const view = root();
  dashboard.mount(view);
  assert.deepEqual(galleryCounts(view), {cards: 0, photos: 0});
  assert.match(view.querySelector('[data-people-status]').textContent, /Carregando/);
  finish(payload());
  await tick();
  assert.deepEqual(requests, ['/api/dashboard/people']);
  assert.deepEqual(galleryCounts(view), {cards: 22, photos: 12});
  assert.equal(view.querySelector('[data-metric="assisted"]').textContent, '22');
  assert.match(view.querySelector('[data-person-detail]').innerHTML, /men-64\.jpg/);
});

test('Atualizar usa os novos dados persistidos devolvidos pela API', async () => {
  let response = payload();
  const view = root();
  harness(async () => response).mount(view);
  await tick();
  response = payload([{...dataset[0], name: '<Nome atualizado>', situation: 'Alta'}]);
  await view.querySelector('.people-refresh').events.click();
  assert.deepEqual(galleryCounts(view), {cards: 1, photos: 1});
  assert.match(view.querySelector('[data-person-detail]').innerHTML, /&lt;Nome atualizado&gt;/);
  assert.equal(view.querySelector('[data-metric="discharged"]').textContent, '1');
});

test('troca de aba descarta a resposta antiga e faz nova consulta ao retornar', async () => {
  let finishOld;
  let calls = 0;
  const pending = new Promise(resolve => {finishOld = resolve;});
  const dashboard = harness(() => ++calls === 1 ? pending : Promise.resolve(payload()));
  const old = root();
  dashboard.mount(old);
  old.isConnected = false;
  const next = root();
  dashboard.mount(next);
  await tick();
  finishOld(payload(dataset.slice(0, 1)));
  await tick();
  assert.equal(calls, 2);
  assert.deepEqual(galleryCounts(old), {cards: 0, photos: 0});
  assert.deepEqual(galleryCounts(next), {cards: 22, photos: 12});
});

test('erro da API não substitui o banco por exemplos estáticos; nova tentativa funciona', async () => {
  let failed = true;
  const view = root();
  harness(async () => failed ? {ok: false} : payload()).mount(view);
  await tick();
  assert.deepEqual(galleryCounts(view), {cards: 0, photos: 0});
  assert.match(view.querySelector('[data-people-status]').textContent, /Não foi possível/);
  assert.equal(view.querySelector('.people-refresh').disabled, false);
  failed = false;
  await view.querySelector('.people-refresh').events.click();
  assert.deepEqual(galleryCounts(view), {cards: 22, photos: 12});
});

test('snapshot contém somente os 22 últimos exemplos e seus retratos locais', () => {
  assert.equal(dataset.length, 22);
  assert.equal(dataset[0].code, 'DEMOX-060');
  assert.equal(dataset.at(-1).code, 'DEMOX-039');
  for (const person of dataset) if (person.image) assert.ok(fs.existsSync('.' + person.image), person.image);
});
