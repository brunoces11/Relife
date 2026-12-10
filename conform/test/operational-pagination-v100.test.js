import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const html = await readFile(new URL('../public/index_v79.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../../match/operational_v100.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('Match paginates 20 candidates in its results heading and reports errors', async () => {
  const dom = new JSDOM(html, {runScripts:'outside-only', url:'http://localhost/conform-demo/index_v79.html'});
  const {window} = dom;
  const person = {id:'target', code:'P', name:'Pessoa', age:{informed:30}, observations:{}, statuses:[], evidence:[], score:1};
  const requests = [];
  let fail = false;
  window.fetch = async url => {
    if (url === '/api/match/searches') return {ok:true, json:async () => ({revision:1, searches:[{id:'s', name:'Busca'}], history:[]})};
    requests.push(new URL(url, window.location.href));
    if (fail) return {ok:false, status:500, json:async () => ({})};
    const page = Number(requests.at(-1).searchParams.get('page'));
    const length = page === 1 ? 20 : 9;
    return {ok:true, json:async () => ({target:person, items:Array.from({length}, (_, i) => ({...person, id:`${page}-${i}`})), count:29, total:59, limit:20})};
  };
  try {
    window.eval(script);
    await tick(); await tick();
    const doc = window.document;
    assert.equal(requests[0].searchParams.get('limit'), '20');
    assert.equal(doc.querySelector('[data-count]').textContent, 'Results - 20 / 59');
    assert.equal(doc.querySelectorAll('.match-candidate').length, 20);
    assert.equal(doc.querySelector('#auto-mode-note'), null);
    assert.equal(doc.querySelector('.match-results-heading [data-pagination]').hidden, false);
    assert.equal(doc.querySelector('[data-page-indicator]').textContent, '1 / 2');
    assert.equal(doc.querySelector('[data-prev]').disabled, true);
    doc.querySelector('[data-next]').click();
    await tick(); await tick();
    assert.equal(requests.at(-1).searchParams.get('page'), '2');
    assert.equal(doc.querySelector('[data-count]').textContent, 'Results - 9 / 59');
    assert.equal(doc.querySelector('[data-page-indicator]').textContent, '2 / 2');
    assert.equal(doc.querySelector('[data-next]').disabled, true);
    fail = true;
    doc.querySelector('[data-prev]').click();
    await tick(); await tick();
    assert.equal(doc.querySelector('[data-count]').textContent, 'Results');
    assert.equal(doc.querySelector('[data-results-status]').hidden, false);
    assert.match(doc.querySelector('[data-results-status]').textContent, /Não foi possível carregar/);
    assert.equal(doc.querySelector('[data-pagination]').hidden, true);
  } finally {
    window.close();
  }
});
