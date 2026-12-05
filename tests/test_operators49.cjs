'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('operators/operators_v49.js', 'utf8');
const item = {id: 'one', declared_name: 'Ana Silva', role: 'Volunteer', code: 'ANASI'};
const ok = data => ({ok: true, status: 200, json: async () => data});
function harness(fetch) {
  const nodes = new Map();
  class Element {
    constructor() {this.children = []; this.events = {}; this.values = {};}
    append(...items) {this.children.push(...items);}
    replaceChildren(...items) {this.children = items;}
    setAttribute() {}
    focus() {}
    addEventListener(name, fn) {this.events[name] = fn;}
    querySelector(selector) {return node(selector);}
    querySelectorAll() {return [node('[type="submit"]')];}
    showModal() {this.open = true;}
    close() {this.open = false; this.events.close?.();}
    reset() {this.values = {};}
  }
  function node(selector) {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector);
  }
  const form = node('[data-operator-form]');
  form.elements = {declared_name: new Element()};
  const window = {};
  vm.runInNewContext(source, {window, fetch,
    document: {body: new Element(), createElement: () => new Element()},
    FormData: class {constructor(form) {this.values = form.values;} [Symbol.iterator]() {return Object.entries(this.values)[Symbol.iterator]();}},
  });
  return {window, node, form,
    open: () => window.RelifeOperators.open(new Element()),
    submit: () => form.events.submit({preventDefault() {}}),
    draft(values = {declared_name: ' Ana Silva ', role: 'Volunteer', email: ''}) {form.values = values;},
  };
}

test('o diretório mostra somente operadores da API; o cadastro envia dados e usa o código do servidor', async () => {
  let records = [], posted;
  const h = harness(async (url, options) => {
    assert.equal(url, '/api/operators');
    if (options.method === 'POST') {posted = JSON.parse(options.body); records = [item]; return ok(item);}
    return ok(records);
  });
  await h.open();
  assert.equal(h.node('[data-operator-list]').children.length, 0);
  h.draft(); await h.submit();
  assert.deepEqual(posted, {declared_name: 'Ana Silva', role: 'Volunteer'});
  assert.equal(h.node('[data-operator-list]').children.length, 1);
  assert.match(h.node('[data-operator-list]').children[0].children[1].children[1].textContent, /ANASI/);
  await h.open();
  assert.equal(h.node('[data-operator-list]').children.length, 1);
});

test('uma submissão pendente bloqueia duplicação e 422 preserva o preenchimento', async () => {
  let finish, posts = 0;
  const h = harness(async (_, options) => {
    if (options.method !== 'POST') return ok([]);
    posts++;
    return new Promise(resolve => {finish = resolve;});
  });
  await h.open(); h.draft();
  const pending = h.submit();
  await h.submit();
  assert.equal(posts, 1);
  finish({ok: false, status: 422});
  await pending;
  assert.equal(h.form.values.declared_name, ' Ana Silva ');
  assert.match(h.node('[data-operator-error]').textContent, /check the operator details/);
  assert.equal(h.node('[type="submit"]').disabled, false);
});

test('falhas de consulta e resultado desconhecido não criam operadores locais nem reenviam automaticamente', async () => {
  let failGet = true, posts = 0;
  const h = harness(async (_, options) => {
    if (options.method === 'POST') {posts++; throw Error('network');}
    if (failGet) throw Error('network');
    return ok([item]);
  });
  await h.open();
  assert.match(h.node('[data-operator-error]').textContent, /Could not load/);
  h.draft(); await h.submit();
  assert.equal(posts, 1);
  assert.equal(h.node('[data-operator-list]').children.length, 0);
  assert.match(h.node('[data-operator-error]').textContent, /result is unknown/);
  failGet = false;
  await h.open();
  assert.equal(posts, 1);
  assert.equal(h.node('[data-operator-list]').children.length, 1);
});
