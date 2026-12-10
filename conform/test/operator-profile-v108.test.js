import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const html = await readFile(new URL('../../index_v108.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../../app_v108.js', import.meta.url), 'utf8');
const template = app.match(/document\.querySelector\('#app'\)\.innerHTML = `([\s\S]*?)`;/)[1];
const markup = new Function('root', 'icon', 'tabMarkup', `return \`${template}\`;`)('.', () => '<svg></svg>', '');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('operator mockup shows the requested portrait and works in the collapsed sidebar', async () => {
  const dom = new JSDOM(html, {runScripts:'outside-only', url:'http://localhost/'});
  const {window} = dom;
  window.document.querySelector('#app').innerHTML = markup;
  const source = [...window.document.querySelectorAll('script')]
    .map(script => script.textContent).find(text => text.includes('relife.left-sidebar.collapsed.v1'));
  try {
    window.eval(source);
    await tick();
    const profile = window.document.querySelector('.sidebar .profile');
    assert.equal(profile.querySelector('img').getAttribute('src'), './images/community-18_aline.png');
    assert.equal(profile.querySelector('strong').textContent, 'Aline Martins');
    assert.equal(profile.querySelector('small').textContent, 'Rescue worker');
    assert.equal(profile.getAttribute('aria-controls'), 'profile-menu');
    window.document.querySelector('.left-sidebar__toggle').click();
    assert.equal(profile.title, 'Aline Martins');
    assert.equal(profile.querySelector('img').getAttribute('alt'), '');
    assert.equal(window.getComputedStyle(profile.querySelector('img')).objectFit, 'cover');
  } finally {
    window.close();
  }
});
