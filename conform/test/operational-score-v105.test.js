import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const html = await readFile(new URL('../public/index_v83.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../../match/operational_v105.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('score overlay has normal and alert states and preserves selection and Auto Mode', async () => {
  const dom = new JSDOM(html, {runScripts:'outside-only', url:'http://localhost/conform-demo/index_v83.html'});
  const {window} = dom;
  const target = {id:'target', code:'P', name:'Pessoa', age:{informed:30}, observations:{}, statuses:[], evidence:[]};
  const items = [
    {...target, id:'normal', statuses:['CARE'], score_percent:80, score_alert:false},
    {...target, id:'alert', statuses:['HOME'], score_percent:80.01, score_alert:true},
  ];
  window.fetch = async url => url === '/api/match/searches'
    ? {ok:true, json:async () => ({revision:1, searches:[{id:'s', name:'Busca'}], history:[]})}
    : {ok:true, json:async () => ({target, items, count:2, total:2, limit:20})};
  try {
    window.eval(script);
    await tick(); await tick();
    const doc = window.document;
    const cards = doc.querySelectorAll('.match-candidate');
    assert.equal(cards.length, 2);
    assert.match(cards[0].querySelector('.match-candidate-photo .match-score-overlay').textContent, /80%/);
    assert.equal(cards[0].querySelector('.match-review-tag'), null);
    assert.ok(cards[1].querySelector('.match-score-overlay.is-alert .match-review-tag svg'));
    assert.match(cards[1].getAttribute('aria-label'), /80.01%.*Review/);
    assert.equal(cards[1].querySelector('.match-card-status .match-score-overlay'), null);
    assert.equal(cards[1].querySelector('.match-situation').textContent, 'Homeless');
    cards[1].click();
    assert.equal(cards[1].getAttribute('aria-pressed'), 'true');
    const auto = doc.querySelector('[data-auto]');
    auto.checked = false;
    auto.dispatchEvent(new window.Event('change', {bubbles:true}));
    await tick(); await tick();
    assert.equal(doc.querySelector('.match-score-overlay'), null);
  } finally {
    window.close();
  }
});
