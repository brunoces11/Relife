'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('chat-sidebar/context_v49.js', 'utf8');

function harness() {
  const view = {innerWidth: 1200, innerHeight: 800, getComputedStyle: () => ({visibility: 'visible', overflow: 'visible'})};
  const element = (properties = {}) => ({dataset: {}, textContent: '', innerText: '', name: '', id: '', type: '',
    getClientRects: () => [{}], closest: () => null, ownerDocument: {defaultView: view},
    getBoundingClientRect: () => ({left: 0, top: 0, right: 40, bottom: 40}), getAttribute: () => null,
    ...properties});
  const nodes = new Map();
  const scope = element({innerText: 'Pessoas assistidas: 22', querySelectorAll: selector => nodes.get(selector) || [],
    querySelector: selector => selector === '.people-preview-note:not([hidden])' ? element() : null});
  const active = element({dataset: {tab: 'painel'}, textContent: 'Dashboard'});
  const context = {window: {}, location: {pathname: '/', hash: '#painel'}, innerWidth: 1200, innerHeight: 800, scrollX: 0, scrollY: 0,
    document: {title: 'RELIFE', documentElement: {lang: 'en'}, querySelector: selector => {
      if (selector === '#workspace' || selector === '.main-area') return scope;
      if (selector.startsWith('.tab.active')) return active;
      return null;
    }, querySelectorAll: () => []}};
  vm.runInNewContext(source, context);
  return {scope, nodes, active, element, capture: context.window.RelifeChatContext.capture};
}

test('captura o estado atual, os controles e a distinção entre página e viewport', () => {
  const h = harness();
  h.nodes.set('[data-person-id]', [h.element({dataset: {personId: 'first'}, getAttribute: () => 'Exemplo 1'}),
    h.element({dataset: {personId: 'second'}, getAttribute: () => 'Exemplo 2',
      getBoundingClientRect: () => ({left: 0, top: 900, right: 40, bottom: 940})})]);
  h.nodes.set('input,select,textarea', [h.element({name: 'q', value: 'Ana'}),
    h.element({name: 'OPENAI_API_KEY', value: 'do-not-collect'}), h.element({type: 'password', value: 'private'})]);
  let snapshot = h.capture();
  assert.equal(snapshot.components[0].pageCount, 2);
  assert.equal(snapshot.components[0].viewportCount, 1);
  assert.equal(snapshot.components[0].synthetic, true);
  assert.equal(snapshot.sections[0].controls.length, 1);
  assert.equal(snapshot.sections[0].controls[0].value, 'Ana');
  assert.doesNotMatch(JSON.stringify(snapshot), /do-not-collect|private/);
  h.active.dataset.tab = 'dados';
  h.scope.innerText = 'Nenhum cadastro encontrado';
  snapshot = h.capture();
  assert.equal(snapshot.screen.tab, 'dados');
  assert.equal(snapshot.sections[0].text, 'Nenhum cadastro encontrado');
});

test('inclui dados estruturados de canvas e explicita falhas e conteúdo não interpretado', () => {
  const h = harness();
  h.nodes.set('canvas', [h.element()]);
  let snapshot = h.capture();
  assert.equal(snapshot.complete, false);
  h.nodes.set('[data-chat-context]', [h.element({relifeChatContext: () => ({type: 'graph', nodes: [{id: 'person-one'}]})})]);
  snapshot = h.capture();
  assert.equal(snapshot.complete, true);
  assert.equal(snapshot.components[0].nodes[0].id, 'person-one');
  assert.match(snapshot.limitations[0], /pixels have not been interpreted/);
  h.nodes.set('[data-chat-context]', [h.element({relifeChatContext: () => {throw Error('removed');}})]);
  assert.equal(h.capture().complete, false);
});

test('contexto acima do limite é recusado sem truncamento silencioso', () => {
  const h = harness();
  h.scope.innerText = 'x'.repeat(220001);
  assert.throws(h.capture, /chat_context_too_large/);
});

test('o contexto distingue os cadastros da operação dos indicadores demonstrativos', () => {
  const h = harness();
  const original = h.scope.querySelector;
  h.scope.querySelector = selector => selector === '.people-grid'
    ? h.element({getAttribute: name => name === 'data-source' ? '/api/people' : null})
    : selector === '.people-preview-note:not([hidden])' ? null : original(selector);
  h.nodes.set('[data-metric]', [h.element({dataset: {metric: 'missing'}, textContent: 'Exemplo: 4',
    parentElement: {innerText: 'Pessoas desaparecidas Exemplo: 4'},
    getAttribute: name => name === 'data-source' ? '/api/dashboard/people' : name === 'data-synthetic' ? 'true' : null})]);
  const snapshot = h.capture();
  assert.equal(snapshot.components[0].source, '/api/people');
  assert.equal(snapshot.components[0].synthetic, false);
  assert.equal(snapshot.sections[0].metrics[0].synthetic, true);
  assert.equal(snapshot.sections[0].metrics[0].source, '/api/dashboard/people');
});
