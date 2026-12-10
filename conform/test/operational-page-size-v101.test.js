import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const html = await readFile(new URL('../public/index_v80.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../../match/operational_v101.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('Match changes page size, resets page and keeps controls available on one page', async () => {
  const dom = new JSDOM(html, {runScripts:'outside-only', url:'http://localhost/conform-demo/index_v80.html'});
  const {window} = dom;
  const person = {id:'target', code:'P', name:'Pessoa', age:{informed:30}, observations:{}, statuses:[], evidence:[], score:1};
  const requests = [];
  window.fetch = async url => {
    if (url === '/api/match/searches') return {ok:true, json:async () => ({revision:1, searches:[{id:'s', name:'Busca'}], history:[]})};
    const query = new URL(url, window.location.href).searchParams;
    const page = Number(query.get('page')), limit = Number(query.get('limit'));
    requests.push({page, limit});
    const length = Math.min(limit, Math.max(0, 29 - (page - 1) * limit));
    return {ok:true, json:async () => ({target:person, items:Array.from({length}, (_, i) => ({...person, id:`${page}-${i}`})), count:29, total:59, limit})};
  };
  try {
    window.eval(script);
    await tick(); await tick();
    const doc = window.document, select = doc.querySelector('[data-page-size]');
    assert.deepEqual(Array.from(select.options, option => option.value), ['10','20','50']);
    assert.equal(select.value, '20');
    assert.equal(doc.querySelector('[data-count]').textContent, 'Results - 20 / 59');
    select.value = '10'; select.dispatchEvent(new window.Event('change', {bubbles:true}));
    await tick(); await tick();
    assert.deepEqual(requests.at(-1), {page:1, limit:10});
    assert.equal(doc.querySelectorAll('.match-candidate').length, 10);
    assert.equal(doc.querySelector('[data-page-indicator]').textContent, '1 / 3');
    doc.querySelector('[data-next]').click();
    await tick(); await tick();
    assert.deepEqual(requests.at(-1), {page:2, limit:10});
    select.value = '50'; select.dispatchEvent(new window.Event('change', {bubbles:true}));
    await tick(); await tick();
    assert.deepEqual(requests.at(-1), {page:1, limit:50});
    assert.equal(doc.querySelectorAll('.match-candidate').length, 29);
    assert.equal(doc.querySelector('[data-page-indicator]').textContent, '1 / 1');
    assert.equal(doc.querySelector('[data-pagination]').hidden, false);
    assert.equal(doc.querySelector('[data-prev]').disabled, true);
    assert.equal(doc.querySelector('[data-next]').disabled, true);
    select.value = '20'; select.dispatchEvent(new window.Event('change', {bubbles:true}));
    await tick(); await tick();
    assert.deepEqual(requests.at(-1), {page:1, limit:20});
    assert.equal(doc.querySelectorAll('.match-candidate').length, 20);
  } finally {
    window.close();
  }
});
