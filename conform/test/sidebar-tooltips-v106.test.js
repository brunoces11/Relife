import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const html = await readFile(new URL('../../index_v106.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../../app_v105.js', import.meta.url), 'utf8');
const template = app.match(/document\.querySelector\('#app'\)\.innerHTML = `([\s\S]*?)`;/)[1];
const markup = new Function('root', 'icon', 'tabMarkup', `return \`${template}\`;`)('.', () => '<svg></svg>', '');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('collapsed sidebar gives each icon a tooltip and restores original titles', async () => {
  const dom = new JSDOM(`<!doctype html><div id="app">${markup}</div>`, {runScripts:'outside-only', url:'http://localhost/'});
  const {window} = dom;
  const source = [...new JSDOM(html).window.document.querySelectorAll('script')]
    .map(script => script.textContent).find(text => text.includes('relife.left-sidebar.collapsed.v1'));
  try {
    window.eval(source);
    await tick();
    const sidebar = window.document.querySelector('.sidebar');
    const toggle = sidebar.querySelector('.left-sidebar__toggle');
    const targets = [...sidebar.querySelectorAll('.brand, .intro-nav-link, .add-button, .profile')];
    assert.equal(targets.length, 9);
    assert.equal(sidebar.classList.contains('is-collapsed'), false);
    toggle.click();
    assert.equal(sidebar.classList.contains('is-collapsed'), true);
    assert.deepEqual(targets.map(target => target.title), [
      'RELIFE, return to dashboard', 'How it works', 'Chat', 'Notifications', 'Guided tour',
      'Field Operator', 'Field data', 'Supply', 'User profile'
    ]);
    assert.equal(toggle.title, 'Expand navigation sidebar');
    toggle.click();
    assert.equal(targets[1].hasAttribute('title'), false);
    assert.equal(targets[3].title, 'See activity in Map, Match and Supply');
    assert.equal(targets[6].title, 'Register a person or load demonstration data');
    assert.equal(targets[7].title, 'Create and track supply requests');
    assert.equal(toggle.title, 'Collapse navigation sidebar');
  } finally {
    window.close();
  }
});
