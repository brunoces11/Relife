import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import * as scenario from '../src/scenario_v59.js';
import * as views from '../src/views_v59.js';

const chatScript = await readFile(new URL('../../chat-sidebar/chat-sidebar_v71.js', import.meta.url), 'utf8');
const matchSource = await readFile(new URL('../src/app_v71.js', import.meta.url), 'utf8');
const fixture = {type:'matchSearch', synthetic:true, case:{id:'RL-1062',name:'Maria Julia'},
  filters:{age:'compatible'}, counts:{shown:1,total:2},
  candidates:[{id:'NI-028',record:{id:'NI-028'},evidence:[{label:'Example'}]}]};

function setup(tab = 'conform') {
  const dom = new JSDOM('<div id="app"><div class="app-frame"><main class="main-area"><div id="workspace"><iframe class="conform-frame"></iframe></div></main></div></div>',
    {url:'http://localhost:18878/',runScripts:'outside-only'});
  const {window} = dom;
  const sent = [];
  window.localStorage.setItem('relife.chat-sidebar.v1', JSON.stringify({collapsed:true}));
  window.RelifeChatContext = {capture:()=>({capturedAt:'2026-01-01T00:00:00Z',screen:{tab},components:[]})};
  window.fetch = async (_url, options) => {
    const data = JSON.parse(options.body); sent.push(data);
    return {ok:true,json:async()=>({chatId:data.chatId,messageId:data.messageId,requestId:data.requestId,text:'OK'})};
  };
  window.eval(chatScript);
  const frame = window.document.querySelector('iframe');
  const sendEvent = (origin = window.location.origin, source = frame.contentWindow) =>
    window.dispatchEvent(new window.MessageEvent('message', {origin,source,data:{type:'relife.match.askAI',payload:fixture}}));
  return {window,sent,sendEvent,document:window.document};
}

test('Ask AI opens chat, preserves the question and sends the attached search only on submit', async () => {
  const {window,document,sent,sendEvent} = setup();
  const panel = document.querySelector('.chat-sidebar');
  const input = document.querySelector('.chat-sidebar__input');
  input.value = 'Compare the visible results';
  sendEvent('https://foreign.invalid');
  assert.equal(panel.classList.contains('is-collapsed'), true);
  sendEvent();
  assert.equal(panel.classList.contains('is-collapsed'), false);
  assert.match(document.querySelector('.chat-sidebar__match-context').textContent, /will be sent to OpenAI/);
  assert.equal(input.value, 'Compare the visible results');
  assert.equal(sent.length, 0);
  document.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(sent.length,1);
  assert.equal(sent[0].message,'Compare the visible results');
  assert.deepEqual(sent[0].uiContext.components[0], fixture);
  assert.equal(document.querySelector('.chat-sidebar__match-context').hidden,true);
  window.close();
});

test('the attachment can be removed, and Graph never sends it', async () => {
  const graph = setup('grafo');
  graph.sendEvent();
  graph.document.querySelector('.chat-sidebar__input').value = 'Compare';
  graph.document.querySelector('form').dispatchEvent(new graph.window.Event('submit',{cancelable:true}));
  assert.equal(graph.sent.length,0);
  assert.match(graph.document.querySelector('.chat-sidebar__status').textContent,/Graph data stays local/);
  graph.window.close();
  const normal = setup();
  normal.sendEvent();
  normal.document.querySelector('.chat-sidebar__match-context button').click();
  normal.document.querySelector('.chat-sidebar__input').value = 'No attachment';
  normal.document.querySelector('form').dispatchEvent(new normal.window.Event('submit',{cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(normal.sent[0].uiContext.components,[]);
  normal.window.close();
});

test('Match attaches the actual filtered results and selected case', async () => {
  const dom = new JSDOM('<div id="app"></div><dialog id="dialog"><div id="dialog-content"></div></dialog><div id="toast"></div>',
    {url:'http://localhost:18878/conform-demo/index_v71.html?embed=1#conform',runScripts:'outside-only'});
  const {window} = dom;
  let message;
  Object.defineProperty(window,'parent',{value:{postMessage:(data,origin)=>{message={data,origin};}}});
  Object.assign(window,scenario,views,{esc:views.escape,scrollTo:()=>{}, drawMap:()=>{},Graph:class {},NodeEvent:{}});
  const ranked = [
    {id:scenario.records[0].id,kind:'Living',score:2,blocked:false,evidence:[{id:'E01',label:'Example',type:'Description',weight:2}]},
    {id:scenario.records[1].id,kind:'Living',score:1,blocked:false,evidence:[{id:'E02',label:'Other',type:'Age',weight:1}]},
  ];
  window.Worker = class {
    postMessage({request,action}) { queueMicrotask(()=>this.onmessage({data:{request,result:action==='restore'?{audit:[],routes:[]}:ranked}})); }
  };
  const source = matchSource.replace(/^import .*;\s*$/gm,'')
    .replace("new URL('./worker_v59.js',import.meta.url)", "'worker_v59.js'");
  await window.eval(`(async()=>{${source}\n})()`);
  const characteristic = window.document.querySelector('[data-match-filter="characteristics"]');
  characteristic.value = 'Description';
  characteristic.dispatchEvent(new window.Event('change',{bubbles:true}));
  const button = window.document.querySelector('[data-action="ask-ai"]');
  assert.equal(button.previousElementSibling.textContent.trim(),'Cypher');
  assert.equal(button.disabled,false);
  button.click();
  assert.equal(message.origin,window.location.origin);
  assert.equal(message.data.type,'relife.match.askAI');
  assert.equal(message.data.payload.case.id,'RL-1062');
  assert.equal(message.data.payload.filters.characteristics,'Description');
  assert.equal(message.data.payload.counts.shown,1);
  assert.equal(message.data.payload.candidates[0].id,ranked[0].id);
  assert.equal(message.data.payload.candidates[0].evidence[0].label,'Example');
  assert.equal(message.data.payload.query.cypher,scenario.candidateQuery);
  window.close();
});
