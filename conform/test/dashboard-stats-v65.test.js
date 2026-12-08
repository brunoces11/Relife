import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import init, {RelateDb} from '@relate/relate-wasm';
import {seed,stats,statDetails} from '../src/engine_v59.js';

const bytes = await readFile(new URL('../node_modules/@relate/relate-wasm/relate_bg.wasm',import.meta.url));
await init({module_or_path:bytes});
const db = new RelateDb();
seed(db);
const script = await readFile(new URL('../../people-dashboard/stats_v65.js',import.meta.url),'utf8');
const script66 = await readFile(new URL('../../people-dashboard/stats_v66.js',import.meta.url),'utf8');
const script68 = await readFile(new URL('../../people-dashboard/stats_v68.js',import.meta.url),'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve,0));

function setup({failure=false,component=script}={}) {
  const dom = new JSDOM('<!doctype html><div id="host"></div>',{runScripts:'outside-only',url:'http://localhost/'});
  const {window} = dom;
  window.HTMLDialogElement.prototype.showModal = function() { this.setAttribute('open',''); };
  window.HTMLDialogElement.prototype.close = function() { this.removeAttribute('open'); this.dispatchEvent(new window.Event('close')); };
  const instances=[];
  window.Worker = class {
    constructor(url,options) { assert.equal(url,'/conform-demo/worker_v59.js'); assert.equal(options.type,'module'); this.terminated=false; instances.push(this); }
    postMessage({request,action,payload}) {
      queueMicrotask(() => {
        if (this.terminated) return;
        if (failure) { this.onerror(); return; }
        try { this.onmessage({data:{request,result:action==='stats'?stats(db):statDetails(db,payload)}}); }
        catch(error) { this.onmessage({data:{request,error:error.message}}); }
      });
    }
    terminate() { this.terminated=true; }
  };
  window.eval(component);
  return {dom,window,host:window.document.querySelector('#host'),instances};
}

test('STATS shows synthetic graph totals, opens records, and cleans up on tab change',async()=>{
  const {dom,window,host,instances}=setup();
  window.RelifeStats.mount(host);
  assert.match(host.textContent,/Loading graph metrics/);
  await tick();
  assert.equal(host.querySelectorAll('tbody tr').length,8);
  assert.deepEqual([...host.querySelectorAll('tbody tr td')].map(cell=>Number(cell.textContent)),[100,33,22,19,15,7,6,8]);
  const context=host.querySelector('[data-chat-context]').relifeChatContext();
  assert.equal(context.synthetic,true);
  assert.equal(context.metrics.length,8);
  const dialog=host.querySelector('dialog');
  for (const metric of stats(db)) {
    host.querySelector(`[data-stat="${metric.id}"]`).click();
    await tick();
    assert.equal(dialog.open,true);
    assert.equal(dialog.querySelectorAll('li').length,metric.value);
    assert.match(dialog.textContent,/not live operational records/);
    if (metric.id==='people-assisted') assert.match(dialog.textContent,/Maria Julia/);
    dialog.querySelector('[data-close-stat]').click();
    assert.equal(dialog.open,false);
  }
  window.RelifeStats.unmount();
  assert.equal(instances[0].terminated,true);
  window.RelifeStats.mount(host);
  await tick();
  assert.equal(host.querySelectorAll('.dashboard-stats').length,1);
  window.RelifeStats.unmount();
  dom.window.close();
});

test('STATS exposes initialization failures without affecting the dashboard',async()=>{
  const {dom,window,host,instances}=setup({failure:true});
  window.RelifeStats.mount(host);
  await tick();
  assert.match(host.querySelector('[role="alert"]').textContent,/Could not load the synthetic metrics/);
  window.RelifeStats.unmount();
  assert.equal(instances[0].terminated,true);
  dom.window.close();
});


test('Dashboard places synthetic STATS before the existing directory and details',async()=>{
  const {dom,window,host,instances}=setup();
  const peopleScript=await readFile(new URL('../../people-dashboard/people_v65.js',import.meta.url),'utf8');
  window.fetch=async url=>({ok:true,json:async()=>url==='/api/dashboard/situations'?{revision:1,counts:{}}:[]});
  window.eval(peopleScript);
  window.RelifePeople.mount(host);
  await tick();
  const children=[...host.querySelector('.people-layout').children];
  assert.equal(children.length,3);
  assert.ok(children[0].querySelector('.dashboard-stats'));
  assert.ok(children[1].matches('.people-directory'));
  assert.ok(children[2].matches('.people-overview'));
  assert.match(children[1].textContent,/Nenhuma pessoa disponível/);
  assert.equal(children[0].querySelectorAll('tbody tr').length,8);
  window.RelifeStats.unmount();
  assert.equal(instances[0].terminated,true);
  dom.window.close();
});


test('v66 removes redundant labels and keeps both controls on every statistic working',async()=>{
  const {dom,window,host}=setup({component:script66});
  window.RelifeStats.mount(host);
  await tick();
  const rows=[...host.querySelectorAll('tbody tr')];
  assert.equal(rows.length,8);
  assert.equal(host.querySelectorAll('tbody small').length,0);
  assert.doesNotMatch(host.querySelector('tbody').textContent,/View records/i);
  const dialog=host.querySelector('dialog');
  for (const [index,metric] of stats(db).entries()) {
    const buttons=rows[index].querySelectorAll('button');
    assert.equal(buttons.length,2);
    for (const button of buttons) {
      button.click();
      await tick();
      assert.equal(dialog.open,true);
      assert.equal(dialog.querySelectorAll('li').length,metric.value);
      dialog.querySelector('[data-close-stat]').click();
    }
  }
  window.RelifeStats.unmount();
  dom.window.close();
});


test('v68 keeps statistics accessible and both controls working after the visual changes',async()=>{
  const {dom,window,host}=setup({component:script68});
  window.RelifeStats.mount(host);
  await tick();
  const heading=host.querySelector('thead th:last-child');
  assert.equal(heading.textContent,'#');
  assert.equal(heading.getAttribute('aria-label'),'Count');
  assert.equal(host.querySelector('.dashboard-stats__note'),null);
  assert.equal(host.querySelector('[data-chat-context]').relifeChatContext().synthetic,true);
  const rows=[...host.querySelectorAll('tbody tr')];
  const dialog=host.querySelector('dialog');
  assert.equal(rows.length,8);
  for (const [index,metric] of stats(db).entries()) {
    for (const button of rows[index].querySelectorAll('button')) {
      button.click();
      await tick();
      assert.equal(dialog.open,true);
      assert.equal(dialog.querySelectorAll('li').length,metric.value);
      dialog.querySelector('[data-close-stat]').click();
    }
  }
  window.RelifeStats.unmount();
  dom.window.close();
});
