'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const source = fs.readFileSync('chat-sidebar/chat-sidebar_v47.js', 'utf8');

function storage() {
  const faults = {read: false, write: false};
  const data = Object.create({
    getItem(key) {
      if (faults.read) throw new Error('Storage blocked');
      return Object.hasOwn(this, key) ? this[key] : null;
    },
    setItem(key, value) {
      if (faults.write) throw new Error('Storage full');
      this[key] = String(value);
    },
  });
  return {data, faults};
}

class Element {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.events = {};
    this.attributes = {};
    this.value = '';
    this.className = '';
    this.style = {setProperty() {}};
    this.classList = {
      contains: name => this.className.split(' ').includes(name),
      toggle: (name, enabled) => {
        const names = new Set(this.className.split(' ').filter(Boolean));
        if (enabled) names.add(name); else names.delete(name);
        this.className = [...names].join(' ');
      },
    };
  }
  set textContent(value) { this.text = String(value); this.children = []; }
  get textContent() { return (this.text ?? '') + this.children.map(child => child.textContent).join(''); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.text = ''; this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.events[name] = callback; }
  focus() { this.focused = true; }
  getBoundingClientRect() { return {width: 230}; }
}

function mount(store = storage()) {
  const nodes = new Map();
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector);
  };
  const main = {after(panel) { panel.querySelector = node; }};
  const frame = {querySelector: selector => selector.includes('main-area') ? main : new Element()};
  const events = {};
  const context = {
    crypto: webcrypto, Uint32Array,
    document: {
      querySelector: selector => selector === '#app > .app-frame' ? frame : node(selector),
      documentElement: {clientWidth: 1440}, body: {style: {}},
      createElement: tag => {
        const element = new Element(tag);
        element.querySelector = node;
        return element;
      },
    },
    window: {addEventListener: (name, callback) => { events[name] = callback; }},
    Option: class extends Element {
      constructor(text, value) { super('option'); this.textContent = text; this.value = value; }
    },
  };
  Object.defineProperty(context, 'localStorage', {get() {
    if (store.faults.read) throw new Error('Storage blocked');
    return store.data;
  }});
  vm.runInNewContext(source, context);
  const input = node('.chat-sidebar__input');
  const sessions = node('.chat-sidebar__sessions');
  return {
    store, input, sessions,
    messages: node('.chat-sidebar__messages'),
    options: () => sessions.children.filter(option => option.value),
    newChat() { node('.chat-sidebar__new').events.click(); return sessions.value; },
    send(text) { input.value = text; node('form').events.submit({preventDefault() {}}); },
    select(id) { sessions.value = id; sessions.events.change(); },
    sync() { events.storage({key: null, storageArea: store.data}); },
  };
}

test('primeiro acesso começa vazio e não recebe histórico de outro navegador', () => {
  const first = mount();
  assert.equal(first.options().length, 0);
  assert.match(first.messages.textContent, /Start a new conversation/);
  first.send('Conversation in browser X');
  const second = mount();
  assert.equal(second.options().length, 0);
  assert.doesNotMatch(second.messages.textContent, /browser X/);
});

test('mensagens e sessão ativa sobrevivem à remontagem com o mesmo armazenamento', () => {
  const first = mount();
  first.send('Find the shelter');
  const id = first.sessions.value;
  first.send('Continue this conversation');
  const reopened = mount(first.store);
  assert.equal(reopened.sessions.value, id);
  assert.equal(reopened.options().length, 1);
  assert.match(reopened.messages.textContent, /Find the shelter/);
  assert.match(reopened.messages.textContent, /Continue this conversation/);
  assert.match(reopened.messages.textContent, /preview reply/);
});

test('mais cria sessões vazias distintas e o seletor restaura apenas a conversa escolhida', () => {
  const chat = mount();
  const firstId = chat.newChat();
  const secondId = chat.newChat();
  assert.notEqual(firstId, secondId);
  assert.equal(new Set(chat.options().map(option => option.textContent)).size, 2);
  assert.equal(mount(chat.store).options().length, 2);
  chat.select(firstId);
  chat.send('First conversation');
  chat.select(secondId);
  assert.doesNotMatch(chat.messages.textContent, /First conversation/);
  chat.send('Second conversation');
  chat.select(firstId);
  assert.match(chat.messages.textContent, /First conversation/);
  assert.doesNotMatch(chat.messages.textContent, /Second conversation/);
  assert.equal(mount(chat.store).sessions.value, firstId);
});

test('duas abas acrescentam mensagens sem sobrescrever as mensagens uma da outra', () => {
  const first = mount();
  const id = first.newChat();
  const second = mount(first.store);
  first.send('From tab one');
  second.send('From tab two');
  first.sync();
  assert.equal(first.sessions.value, id);
  assert.match(first.messages.textContent, /From tab one/);
  assert.match(first.messages.textContent, /From tab two/);
  second.newChat();
  first.sync();
  assert.equal(first.options().length, 2);
  assert.equal(first.sessions.value, id);
});

test('quota esgotada preserva o texto e o histórico; nova tentativa salva uma única vez', () => {
  const chat = mount();
  chat.send('Already saved');
  chat.store.faults.write = true;
  chat.send('Do not lose this message');
  assert.equal(chat.input.value, 'Do not lose this message');
  assert.match(chat.messages.textContent, /Could not save this chat/);
  assert.match(chat.messages.textContent, /Already saved/);
  chat.store.faults.write = false;
  chat.send(chat.input.value);
  assert.equal(chat.input.value, '');
  assert.equal(chat.messages.textContent.split('Do not lose this message').length - 1, 1);
  assert.doesNotMatch(chat.messages.textContent, /Could not save this chat/);
});

test('armazenamento bloqueado não quebra o painel nem afirma ter salvo mensagens', () => {
  const store = storage();
  store.faults.read = true;
  const chat = mount(store);
  assert.match(chat.messages.textContent, /Chat history is unavailable/);
  chat.send('Keep my text');
  assert.equal(chat.input.value, 'Keep my text');
  assert.equal(chat.options().length, 0);
});

test('ignora JSON inválido e registros incompletos, preservando históricos válidos', () => {
  const store = storage();
  store.data.setItem('relife.chat.v1.event.broken', '{broken');
  store.data.setItem('relife.chat.v1.event.partial', JSON.stringify({chatId: 'bad', at: 1, user: 'Incomplete'}));
  store.data.setItem('unrelated.history', JSON.stringify({chatId: 'unrelated', at: 1}));
  store.data.setItem('relife.chat.v1.active', 'missing-chat');
  const chat = mount(store);
  assert.equal(chat.options().length, 0);
  chat.send('Valid conversation');
  assert.equal(mount(store).options().length, 1);
  assert.equal(store.data.getItem('relife.chat.v1.event.broken'), '{broken');
});

test('conteúdo recebido vira texto e não HTML; títulos longos são abreviados', () => {
  const chat = mount();
  const content = '<img src=x onerror=alert(1)> ' + 'Long title '.repeat(10);
  chat.send(content);
  const userMessage = chat.messages.children.find(child => child.className.includes('is-user'));
  const bubble = userMessage.children[1];
  assert.equal(bubble.textContent, content.trim());
  assert.equal(bubble.children.length, 0);
  const title = Array.from(content).slice(0, 50).join('') + '…';
  assert.equal(chat.options()[0].textContent, title);
  assert.equal(chat.sessions.title, title);
});

test('mensagem vazia não cria sessão nem grava uma resposta', () => {
  const chat = mount();
  chat.send('   ');
  assert.equal(chat.options().length, 0);
  assert.doesNotMatch(chat.messages.textContent, /preview reply/);
});
