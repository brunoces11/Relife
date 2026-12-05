'use strict';
const {webcrypto} = require('node:crypto');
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

function mount(store = storage(), options = {}) {
  const source = require('node:fs').readFileSync(options.source || 'chat-sidebar/chat-sidebar_v47.js', 'utf8');
  const nodes = new Map();
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector);
  };
  const main = {after(panel) { panel.querySelector = node; }};
  const frame = {querySelector: selector => selector.includes('main-area') ? main : new Element()};
  const events = {};
  const context = {
    crypto: webcrypto, Uint32Array, AbortController, setTimeout, clearTimeout, fetch: options.fetch,
    document: {
      querySelector: selector => selector === '#app > .app-frame' ? frame : node(selector),
      documentElement: {clientWidth: 1440}, body: {style: {}},
      createElement: tag => {
        const element = new Element(tag);
        element.querySelector = node;
        return element;
      },
    },
    window: {RelifeChatContext: {capture: options.capture || (() => ({capturedAt: 'now', screen: {tab: 'painel'}}))}, addEventListener: (name, callback) => { events[name] = callback; }},
    Option: class extends Element {
      constructor(text, value) { super('option'); this.textContent = text; this.value = value; }
    },
  };
  Object.defineProperty(context, 'localStorage', {get() {
    if (store.faults.read) throw new Error('Storage blocked');
    return store.data;
  }});
  require('node:vm').runInNewContext(source, context);
  const input = node('.chat-sidebar__input');
  const sessions = node('.chat-sidebar__sessions');
  return {
    store, input, sessions,
    messages: node('.chat-sidebar__messages'),
    options: () => sessions.children.filter(option => option.value),
    newChat() { node('.chat-sidebar__new').events.click(); return sessions.value; },
    send(text) { input.value = text; return node('form').events.submit({preventDefault() {}}); },
    retry() { return node('.chat-sidebar__messages').children.find(child => child.className === 'chat-sidebar__retry').events.click(); },
    select(id) { sessions.value = id; sessions.events.change(); },
    sync() { events.storage({key: null, storageArea: store.data}); },
  };
}


module.exports = {mount, storage};
