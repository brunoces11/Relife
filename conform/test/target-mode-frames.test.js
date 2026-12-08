import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const source = await readFile(new URL('../../target-mode/target-mode_v62.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

function setup() {
  const dom = new JSDOM('<!doctype html><html lang="pt-BR"><body><main id="app"></main></body></html>', {
    url: 'http://localhost:18878/', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const { window } = dom;
  let copied = '';
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async value => { copied = value; } } });
  const rootTarget = window.document.createElement('button');
  rootTarget.id = 'parent-button';
  rootTarget.textContent = 'Parent';
  window.document.querySelector('#app').append(rootTarget);
  rect(rootTarget, 10, 20, 100, 30);
  window.document.elementFromPoint = () => rootTarget;
  window.eval(source);
  return { dom, window, rootTarget, copied: () => copied };
}

function rect(element, left, top, width, height) {
  element.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height });
}

function shortcut(view) {
  view.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'H', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
}

function pointer(view, target, type, options = {}) {
  target.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 8, clientY: 9, button: 0, ...options }));
}

function addFrame(document, id, left, top) {
  const frame = document.createElement('iframe');
  frame.id = id;
  document.querySelector('#app').append(frame);
  const getAttribute = frame.getAttribute.bind(frame);
  frame.getAttribute = name => name === 'src' ? '/conform-demo/index_v61.html?embed=1' : getAttribute(name);
  rect(frame, left, top, 400, 300);
  const child = frame.contentDocument;
  child.documentElement.lang = 'en';
  child.body.innerHTML = '<main id="app"><button id="inner">Inner label</button><img id="portrait" alt="Reference portrait"></main>';
  const target = child.querySelector('#inner');
  rect(target, 15, 25, 80, 24);
  child.elementFromPoint = () => target;
  return { frame, child, target, view: frame.contentWindow };
}

test('inspects iframe elements, preserves multiselection and leaves normal clicks intact', async () => {
  const ctx = setup();
  const inner = addFrame(ctx.window.document, 'match', 100, 150);
  await settle();
  let clicks = 0;
  inner.target.addEventListener('click', () => { clicks += 1; });

  pointer(inner.view, inner.target, 'click');
  assert.equal(clicks, 1);
  shortcut(inner.view);
  assert.ok(ctx.window.document.querySelector('.target-mode-layer'));
  pointer(inner.view, inner.target, 'pointermove');
  const hover = ctx.window.document.querySelector('.target-mode-box');
  assert.equal(hover.style.left, '115px');
  assert.equal(hover.style.top, '175px');

  pointer(inner.view, inner.target, 'pointerdown');
  pointer(inner.view, inner.target, 'click');
  await settle();
  assert.equal(clicks, 1);
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 1);
  assert.match(ctx.copied(), /lang:"en"/);
  assert.match(ctx.copied(), /frame:"#app > #match \(\/conform-demo\/index_v61\.html\)"/);
  assert.match(ctx.copied(), /node:"button#inner"/);
  assert.match(ctx.copied(), /text:"Inner label"/);

  pointer(ctx.window, ctx.rootTarget, 'pointerdown', { ctrlKey: true });
  await settle();
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 2);
  assert.match(ctx.copied(), /^Targets\[/);
  assert.match(ctx.copied(), /node:"button#parent-button"/);
  assert.match(ctx.copied(), /lang:"pt-BR"/);

  inner.frame.remove();
  await settle();
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 1);
  shortcut(ctx.window);
  assert.equal(ctx.window.document.querySelector('.target-mode-layer'), null);
  ctx.dom.window.close();
});

test('handles iframes added while active, nested frames and repeated loads', async () => {
  const ctx = setup();
  shortcut(ctx.window);
  const outer = addFrame(ctx.window.document, 'outer', 100, 150);
  await settle();
  const inner = addFrame(outer.child, 'nested', 30, 40);
  await settle();
  inner.frame.dispatchEvent(new outer.view.Event('load'));
  pointer(inner.view, inner.target, 'pointerdown');
  await settle();
  const box = ctx.window.document.querySelector('.target-mode-selected-box');
  assert.equal(box.style.left, '145px');
  assert.equal(box.style.top, '215px');
  assert.match(ctx.copied(), /#outer.* -> .*#nested/);
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 1);
  pointer(outer.view, outer.target, 'pointerdown', { ctrlKey: true });
  await settle();
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 2);
  assert.equal((ctx.copied().match(/node:"button#inner"/g) || []).length, 2);
  outer.frame.remove();
  await settle();
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 0);
  shortcut(ctx.window);
  assert.equal(ctx.window.document.querySelector('.target-mode-layer'), null);
  ctx.dom.window.close();
});

test('resolves cross-document image labels and tracks scroll offsets', async () => {
  const ctx = setup();
  const inner = addFrame(ctx.window.document, 'match', 100, 150);
  const image = inner.child.querySelector('#portrait');
  let top = 30;
  image.getBoundingClientRect = () => ({ left: 10, top, width: 70, height: 80, right: 80, bottom: top + 80 });
  inner.child.elementFromPoint = () => image;
  await settle();
  shortcut(ctx.window);
  pointer(inner.view, image, 'pointerdown');
  await settle();
  assert.match(ctx.copied(), /node:"img#portrait"/);
  assert.match(ctx.copied(), /description:"Reference portrait"/);
  const selected = () => ctx.window.document.querySelector('.target-mode-selected-box');
  assert.equal(selected().style.top, '180px');
  top = 12;
  inner.view.dispatchEvent(new inner.view.Event('scroll'));
  assert.equal(selected().style.top, '162px');
  shortcut(ctx.window);
  assert.equal(inner.child.querySelector('[data-target-mode-ignore]'), null);
  ctx.dom.window.close();
});

test('inaccessible iframe stays a selectable frame without breaking inspection', async () => {
  const ctx = setup();
  const frame = ctx.window.document.createElement('iframe');
  frame.id = 'external';
  ctx.window.document.querySelector('#app').append(frame);
  rect(frame, 50, 60, 300, 200);
  Object.defineProperty(frame, 'contentDocument', { get() { throw new Error('Blocked by origin'); } });
  ctx.window.document.elementFromPoint = () => frame;
  await settle();
  shortcut(ctx.window);
  pointer(ctx.window, frame, 'pointerdown');
  await settle();
  assert.match(ctx.copied(), /node:"iframe#external"/);
  assert.equal(ctx.window.document.querySelectorAll('.target-mode-selected-box').length, 1);
  shortcut(ctx.window);
  ctx.dom.window.close();
});
