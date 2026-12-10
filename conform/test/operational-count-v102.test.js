import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const html = await readFile(new URL('../public/index_v81.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../../match/operational_v102.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('results heading uses returned and total counts across pages and filter changes', async () => {
  const dom = new JSDOM(html, {runScripts:'outside-only', url:'http://localhost/conform-demo/index_v81.html'});
  const {window} = dom;
  const person = {id:'target', code:'P', name:'Pessoa', age:{informed:30}, observations:{}, statuses:[], evidence:[], score:1};
  window.fetch = async url => {
    if (url === '/api/match/searches') return {ok:true, json:async () => ({revision:1, searches:[{id:'s', name:'Busca'}], history:[]})};
    const query = new URL(url, window.location.href).searchParams;
    const page = Number(query.get('page')), limit = Number(query.get('limit'));
    const count = query.get('status') === 'CARE' ? 7 : query.get('status') === 'DECE' ? 0 : 29;
    const length = Math.min(limit, Math.max(0, count - (page - 1) * limit));
    return {ok:true, json:async () => ({target:person, items:Array.from({length}, (_, i) => ({...person, id:`${page}-${i}`})), count, total:59, limit})};
  };
  try {
    window.eval(script);
    await tick(); await tick();
    const doc = window.document, heading = doc.querySelector('[data-count]');
    assert.equal(doc.querySelectorAll('.match-candidate').length, 20);
    assert.equal(heading.textContent, 'Results - 29 / 59');
    doc.querySelector('[data-next]').click();
    await tick(); await tick();
    assert.equal(doc.querySelectorAll('.match-candidate').length, 9);
    assert.equal(heading.textContent, 'Results - 29 / 59');
    const filter = doc.querySelector('[data-match-filter="status"]');
    filter.value = 'CARE'; filter.dispatchEvent(new window.Event('change', {bubbles:true}));
    await tick(); await tick();
    assert.equal(heading.textContent, 'Results - 7 / 59');
    filter.value = 'DECE'; filter.dispatchEvent(new window.Event('change', {bubbles:true}));
    await tick(); await tick();
    assert.equal(heading.textContent, 'Results - 0 / 59');
  } finally {
    window.close();
  }
});
