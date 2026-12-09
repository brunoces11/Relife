'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const events = new Map();
const attrs = {};
const ctx = {scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText() {}, arc() {}, fill() {}};
const canvas = {
  getBoundingClientRect: () => ({width: 800, height: 150, left: 0}),
  getContext: () => ctx,
  setAttribute: (key, value) => { attrs[key] = value; },
  setPointerCapture() {},
  addEventListener: (name, handler) => events.set(name, handler),
  removeEventListener: name => events.delete(name),
};
const dialog = {open: false, addEventListener() {}, removeEventListener() {}};
const root = {innerHTML: '', querySelector: selector => selector === 'canvas' ? canvas : dialog,
  addEventListener() {}, removeEventListener() {}};
const sandbox = {window: {devicePixelRatio: 1}, Intl, Date, ResizeObserver: class {
  constructor(callback) { this.callback = callback; }
  observe() { this.callback(); }
  disconnect() {}
}};
vm.runInNewContext(fs.readFileSync('people-dashboard/overview_v92.js', 'utf8'), sandbox);
const unmount = sandbox.window.RelifeDashboardDemo.mount(root);

assert.match(attrs['aria-label'], /21\/12 to 19\/01/);
const table = root.innerHTML.match(/<table><thead><tr><th scope="col">Status<\/th>(.*?)<\/tr><\/thead>\s*<tbody>(.*?)<\/tbody><\/table>/s);
assert.ok(table);
assert.equal((table[1].match(/<th scope="col">/g) || []).length, 30);
for (const row of table[2].matchAll(/<tr><th scope="row">[^<]+<\/th>(.*?)<\/tr>/g)) {
  assert.equal((row[1].match(/<td>/g) || []).length, 30);
}
assert.equal((table[2].match(/<tr>/g) || []).length, 7);
assert.equal((root.innerHTML.match(/<li style="background:/g) || []).length, 7);

events.get('pointerdown')({button: 0, pointerId: 1, clientX: 400});
events.get('pointermove')({pointerId: 1, clientX: 640});
assert.notEqual(attrs['aria-label'], 'Seven simulated series, showing 21/12 to 19/01. Values are available in the following table.');
events.get('pointermove')({pointerId: 1, clientX: 200});
assert.match(attrs['aria-label'], /21\/12 to 19\/01/);
events.get('pointerup')({pointerId: 1});
events.get('keydown')({key: '+', preventDefault() {}});
assert.doesNotMatch(attrs['aria-label'], /21\/12 to 19\/01/);
events.get('keydown')({key: 'Home', preventDefault() {}});
assert.match(attrs['aria-label'], /21\/12 to 19\/01/);
unmount();
assert.equal(events.size, 0);
console.log('Dashboard: 30 dias, sete séries, zoom por arraste e teclado verificados.');
