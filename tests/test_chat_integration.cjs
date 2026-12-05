'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {mount, storage} = require('./chat_harness.cjs');
const options = extra => ({source: 'chat-sidebar/chat-sidebar_v48.js', ...extra});
const answer = (body, text = 'Resposta real de teste') => ({ok: true, json: async () => ({
  chatId: body.chatId, messageId: body.messageId, requestId: body.requestId, text, model: 'test-model'})});

test('envia contexto novo em cada mensagem, persiste localmente e inclui só o histórico ativo', async () => {
  let count = 22;
  const seen = [];
  const chat = mount(storage(), options({capture: () => ({capturedAt: String(count), screen: {tab: 'painel'}, count}),
    fetch: async (url, request) => {
      assert.equal(url, '/api/chat');
      const body = JSON.parse(request.body); seen.push(body); return answer(body);
    }}));
  await chat.send('Primeira pergunta');
  const firstId = chat.sessions.value;
  assert.match(chat.messages.textContent, /Resposta real de teste/);
  count = 4;
  await chat.send('Segunda pergunta');
  assert.equal(seen[0].uiContext.count, 22);
  assert.equal(seen[1].uiContext.count, 4);
  assert.deepEqual(seen[1].history.map(item => item.role), ['user', 'assistant']);
  const reopened = mount(chat.store, options({}));
  assert.equal(reopened.sessions.value, firstId);
  assert.match(reopened.messages.textContent, /Segunda pergunta/);
  chat.newChat();
  await chat.send('Outra sessão');
  assert.equal(seen[2].history.length, 0);
});

test('trocar sessão durante a chamada não muda o destino da resposta', async () => {
  let resolve;
  const chat = mount(storage(), options({fetch: (url, request) => new Promise(done => {
    resolve = () => done(answer(JSON.parse(request.body), 'Resposta do primeiro chat'));
  })}));
  const first = chat.newChat();
  const pending = chat.send('Pergunta do primeiro');
  const second = chat.newChat();
  resolve(); await pending;
  assert.equal(chat.sessions.value, second);
  assert.doesNotMatch(chat.messages.textContent, /Resposta do primeiro/);
  chat.select(first);
  assert.match(chat.messages.textContent, /Resposta do primeiro chat/);
});

test('falha de configuração fica salva e retry atualiza o contexto sem duplicar pergunta', async () => {
  let configured = false, count = 22;
  const chat = mount(storage(), options({capture: () => ({capturedAt: String(count), screen: {tab: 'dados'}}),
    fetch: async (url, request) => configured ? answer(JSON.parse(request.body))
      : {ok: false, status: 503, json: async () => ({detail: {code: 'chat_not_configured'}})}}));
  await chat.send('Minha pergunta');
  assert.match(chat.messages.textContent, /OPENAI_API_KEY/);
  configured = true; count = 5;
  await chat.retry();
  assert.match(chat.messages.textContent, /Resposta real de teste/);
  assert.equal(chat.messages.textContent.split('Minha pergunta').length - 1, 1);
  assert.equal(JSON.parse(Object.values(chat.store.data).find(value => value.includes('Minha pergunta'))).uiContext.capturedAt, '5');
});

test('falha da captura ou da persistência inicial impede transmissão e preserva texto', async () => {
  let calls = 0;
  const chat = mount(storage(), options({capture: () => {throw Error('chat_context_unavailable');},
    fetch: () => {calls++;}}));
  await chat.send('Não perder');
  assert.equal(chat.input.value, 'Não perder');
  assert.equal(calls, 0);
  const store = storage(); store.faults.write = true;
  const denied = mount(store, options({fetch: () => {calls++;}}));
  await denied.send('Não transmitir');
  assert.equal(denied.input.value, 'Não transmitir');
  assert.equal(calls, 0);
});

test('reload de resposta pendente não reenvia e informa interrupção', async () => {
  let resolve;
  const chat = mount(storage(), options({fetch: (url, request) => new Promise(done => {
    resolve = () => done(answer(JSON.parse(request.body)));
  })}));
  const pending = chat.send('Mensagem pendente');
  let calls = 0;
  const reopened = mount(chat.store, options({fetch: () => {calls++;}}));
  assert.match(reopened.messages.textContent, /Response interrupted/);
  assert.equal(calls, 0);
  resolve(); await pending;
});

test('falha ao salvar a resposta mantém conteúdo em memória com aviso explícito', async () => {
  const store = storage();
  const chat = mount(store, options({fetch: async (url, request) => {
    store.faults.write = true;
    return answer(JSON.parse(request.body), 'Resposta para copiar');
  }}));
  await chat.send('Pergunta salva');
  assert.match(chat.messages.textContent, /Resposta para copiar/);
  assert.match(chat.messages.textContent, /could not be saved/);
});
