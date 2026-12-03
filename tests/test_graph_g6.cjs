'use strict';

// Browser integration test: node tests/test_graph_g6.cjs [absolute path to Chrome/Edge] [--real-app]
// Uses a local HTTP server and fictitious responses; it never accesses the application database.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const executable = process.argv.slice(2).find(arg => !arg.startsWith('--')) || (process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/graph/graph_v14.css"></head><body>
<main id="root"></main><script src="/graph/g6-5.1.1.min.js"></script>
<script>
window.testEvents = {};
window.testEventLog = [];
const originalOn = G6.Graph.prototype.on;
G6.Graph.prototype.on = function(name, callback, ...args) {
  window.testGraph = this;
  if (name === 'node:click' || name === 'edge:click') {
    window.testEvents[name] = callback;
    const original = callback;
    callback = event => {window.testEventLog.push({name, id: event.target?.id, shape: event.originalTarget?.className}); return original(event);};
  }
  return originalOn.call(this, name, callback, ...args);
};
window.scenario = 'normal';
window.requests = 0;
window.fetch = async function(url, options) {
  if (url !== '/api/graph') throw new Error('Unexpected URL');
  window.requests++;
  if (window.scenario === 'failure') return {ok: false};
  if (window.scenario === 'pending') return new Promise(resolve => {
    window.resolvePending = () => resolve({ok: true, json: async () => ({nodes: [], edges: [], truncated: false})});
  });
  const nodes = window.scenario === 'empty' ? [] : [
    {id: 'p', type: 'person', label: 'Pessoa fictícia', details: {Referência: 'Pessoa fictícia', Código: 'COD-001', Revisão: 3}},
    {id: 'r', type: 'record', label: 'Registro fictício', details: {Relato: '<img src=x onerror=alert(1)>'}},
    {id: 'l', type: 'location', label: 'Local fictício', details: {Local: 'Tenda fictícia'}}
  ];
  return {ok: true, json: async () => ({nodes, edges: nodes.length ? [
    {id: 'e1', type: 'HAS_RECORD', source: 'p', target: 'r'},
    {id: 'e2', type: 'AT_LOCATION', source: 'r', target: 'l'}
  ] : [], truncated: window.scenario === 'truncated', limits: {records_or_people:100, nodes:300, edges:300}})};
};
</script><script src="/graph/graph_v19.js"></script></body></html>`;

async function main() {
  const files = new Map([
    ['/graph/graph_v14.css', 'graph/graph_v14.css'],
    ['/graph/graph_v19.js', 'graph/graph_v19.js'],
    ['/graph/g6-5.1.1.min.js', 'graph/g6-5.1.1.min.js'],
  ]);
  const server = http.createServer((req, res) => {
    if (req.url === '/') {res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}); res.end(html); return;}
    const file = files.get(req.url);
    if (!file) {res.writeHead(404); res.end(); return;}
    res.writeHead(200, {'Content-Type': file.endsWith('.css') ? 'text/css' : 'text/javascript'});
    fs.createReadStream(path.join(project, file)).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'relife-g6-browser-'));
  const browser = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    'about:blank'], {stdio: 'ignore'});
  browser.on('error', error => console.error('Browser error:', error.message));
  let socket, backend;
  try {
    let devtoolsPort;
    for (let i = 0; i < 200; i++) {
      try {devtoolsPort = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; break;}
      catch {await delay(50);}
    }
    assert.ok(devtoolsPort, 'Chrome/Edge did not start a DevTools session');
    const targets = await (await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`)).json();
    const target = targets.find(item => item.type === 'page');
    assert.ok(target, 'Browser page was not found');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {socket.onopen = resolve; socket.onerror = reject;});
    let nextId = 0;
    const pending = new Map();
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (!message.id || !pending.has(message.id)) return;
      const {resolve, reject} = pending.get(message.id); pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    };
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId; pending.set(id, {resolve, reject});
      socket.send(JSON.stringify({id, method, params}));
    });
    await command('Page.navigate', {url: `http://127.0.0.1:${server.address().port}/`});
    let ready = false;
    for (let i = 0; i < 200; i++) {
      const response = await command('Runtime.evaluate', {expression: 'document.readyState === "complete" && !!window.RelifeGraph', returnByValue: true});
      if (response.result.value) {ready = true; break;}
      await delay(50);
    }
    assert.ok(ready, 'G6 frontend did not load');

    const expression = `(async () => {
      const check = (condition, message) => {if (!condition) throw new Error(message)};
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      const until = async (fn, message) => {for (let i = 0; i < 200; i++) {if (fn()) return; await pause(50)} throw new Error(message)};
      const q = s => document.querySelector(s);
      const status = () => q('[data-graph-status]')?.textContent || '';
      const refresh = async scenario => {
        window.scenario = scenario;
        window.dispatchEvent(new Event('focus'));
        await until(() => status() && !status().includes('Carregando'), 'refresh timed out: ' + scenario);
      };
      check(window.G6 && typeof G6.Graph === 'function', 'G6 library unavailable');
      RelifeGraph.mount(q('#root'));
      await until(() => status().includes('3 nó(s)'), 'graph did not render: ' + status());
      check(!q('.relife-graph > h1') && !q('.relife-graph > button'), 'selected title or refresh button still visible');
      check(!q('.relife-graph > p:not([data-graph-limit])'), 'selected notices still visible');
      check(q('[data-graph-status]').classList.contains('sr-only'), 'success status remains visible');
      check(q('.relife-graph summary').hidden && q('[data-graph-list]') && !q('[data-graph-detail]'), 'selected controls remain visible');
      check(q('[data-graph-canvas] canvas'), 'G6 canvas missing');
      const canvasCount = q('[data-graph-canvas]').querySelectorAll('canvas').length;
      const positions = ['p', 'r', 'l'].map(id => window.testGraph.getElementPosition(id));
      for (let i = 0; i < positions.length; i++) for (let j = i + 1; j < positions.length; j++) {
        check(Math.hypot(positions[i][0] - positions[j][0], positions[i][1] - positions[j][1]) > 40,
          'nodes overlap in the initial layout');
      }
      check(q('[data-graph-list]').children.length === 5, 'nodes and edges missing from list');
      window.testEvents['node:click']({target: {id: 'p'}});
      window.testEvents['edge:click']({target: {id: 'e2'}});
      await refresh('truncated');
      check(q('[data-graph-limit]').textContent.includes('300 nós'), 'limit warning missing');
      await refresh('empty');
      check(status().includes('Nenhum cadastro') && !q('[data-graph-canvas] canvas'), 'empty state failed');
      await refresh('failure');
      check(status().includes('Não foi possível'), 'error state missing');
      await refresh('normal');
      check(status().includes('3 nó(s)') && q('[data-graph-canvas] canvas'), 'retry failed');
      for (let i = 0; i < 3; i++) {
        RelifeGraph.unmount();
        RelifeGraph.mount(q('#root'));
        await until(() => status().includes('3 nó(s)'), 'remount failed');
        check(q('[data-graph-canvas]').querySelectorAll('canvas').length === canvasCount, 'canvas count changed on remount');
      }
      window.scenario = 'pending';
      window.dispatchEvent(new Event('focus'));
      RelifeGraph.unmount();
      window.scenario = 'normal';
      RelifeGraph.mount(q('#root'));
      await until(() => status().includes('3 nó(s)'), 'remount after pending request failed');
      window.resolvePending();
      await pause(100);
      check(status().includes('3 nó(s)') && q('[data-graph-canvas] canvas'), 'stale response replaced the current graph');
      const before = window.requests;
      window.dispatchEvent(new Event('focus'));
      await until(() => window.requests > before && status().includes('3 nó(s)'), 'focus reload failed');
      return 'OK: G6 canvas, selection, limits, errors, refresh, focus and mount/unmount';
    })()`;
    const response = await command('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    console.log(response.result.value);
    await delay(1500);
    const coordinates = await command('Runtime.evaluate', {returnByValue: true,
      expression: `(() => {const positions = Object.fromEntries(['p','r','l'].map(id => [id, testGraph.getElementPosition(id)])); const view = Object.fromEntries(Object.entries(positions).map(([id, pos]) => [id, testGraph.getViewportByCanvas(pos)])); const p = view.p;
        const r = document.querySelector('[data-graph-canvas]').getBoundingClientRect();
        return {x: r.left + p[0], y: r.top + p[1], positions, view, rect: {x: r.x, y: r.y}, zoom: testGraph.getZoom()};})()`});
    if (coordinates.exceptionDetails) throw new Error(coordinates.exceptionDetails.exception?.description || coordinates.exceptionDetails.text);
    const click = async (x, y) => {
      await command('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
      await command('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, x, y});
      await command('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, x, y});
      await delay(50);
      return (await command('Runtime.evaluate', {expression: `({events: window.testEventLog})`, returnByValue: true})).result.value;
    };
    const {x, y} = coordinates.result.value;
    let clicked, selectedPoint;
    for (const [dx, dy] of [[0,0], [0,-20], [-20,0], [20,0], [0,20], [-20,-20], [20,-20], [-20,20], [20,20]]) {
      clicked = await click(x + dx, y + dy);
      if (clicked.events.some(event => event.name === 'node:click' && event.id === 'p')) {selectedPoint = {x: x + dx, y: y + dy}; break;}
    }
    assert.ok(clicked.events.some(event => event.name === 'node:click' && event.id === 'p'), `a real mouse click did not select the person node (${JSON.stringify(coordinates.result.value)}, ${JSON.stringify(clicked.events)})`);
    console.log('OK: click real no nó selecionou a pessoa');
    const donutRadius = 27 * coordinates.result.value.zoom * 0.76;
    for (const [index, expected, value] of [[0, 'Referência', 'Pessoa fictícia'], [1, 'Código', 'COD-001'], [2, 'Revisão', '3']]) {
      const angle = (index + 0.5) * 2 * Math.PI / 3;
      const currentPoint = (await command('Runtime.evaluate', {expression: `(() => {const pos=testGraph.getViewportByCanvas(testGraph.getElementPosition('p')); const rect=document.querySelector('[data-graph-canvas]').getBoundingClientRect(); return {x:rect.x+pos[0],y:rect.y+pos[1],zoom:testGraph.getZoom()}})()`, returnByValue:true})).result.value;
      await click(currentPoint.x + Math.sin(angle) * 27 * currentPoint.zoom * 0.76, currentPoint.y - Math.cos(angle) * 27 * currentPoint.zoom * 0.76);
      const popup = await command('Runtime.evaluate', {expression: `(() => {const p = document.querySelector('[data-graph-popup]'); return {hidden:p.hidden, title:p.querySelector('[data-popup-title]').textContent, value:p.querySelector('[data-popup-value]').textContent, events:window.testEventLog.slice(-2)}})()`, returnByValue: true});
      assert.deepEqual([popup.result.value.hidden, popup.result.value.title, popup.result.value.value], [false, expected, value], `donut slice ${index}: ${JSON.stringify(popup.result.value)}`);
    }
    console.log('OK: cada fatia do donut abriu os dados correspondentes');
    const dragDirection = coordinates.result.value.view.p[0] < coordinates.result.value.view.r[0] ? -1 : 1;
    await command('Input.dispatchMouseEvent', {type: 'mouseMoved', ...selectedPoint});
    await command('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...selectedPoint});
    for (let step = 1; step <= 10; step++) {
      await command('Input.dispatchMouseEvent', {type: 'mouseMoved', button: 'left', buttons: 1, x: selectedPoint.x + dragDirection * step * 12, y: selectedPoint.y});
      await delay(40);
    }
    await command('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, x: selectedPoint.x + dragDirection * 120, y: selectedPoint.y});
    await delay(100);
    const moved = await command('Runtime.evaluate', {expression: `(() => {const p = testGraph.getElementPosition('p'); return {position: p, neighbor: testGraph.getElementPosition('r'), p: testGraph.getViewportByCanvas(p), r: testGraph.getViewportByCanvas(testGraph.getElementPosition('r'))}})()`, returnByValue: true});
    const geometry = moved.result.value;
    assert.ok(Math.abs(geometry.position[0] - coordinates.result.value.positions.p[0]) > 5, 'dragging the person did not move the node');
    assert.ok(Math.hypot(geometry.neighbor[0] - coordinates.result.value.positions.r[0], geometry.neighbor[1] - coordinates.result.value.positions.r[1]) > 2, 'dragging did not move the connected node');
    console.log('OK: arrastar o nó atualizou sua posição e a do vizinho');
    await delay(3000);
    const stable = (await command('Runtime.evaluate', {expression: `(() => ({p:testGraph.getViewportByCanvas(testGraph.getElementPosition('p')), r:testGraph.getViewportByCanvas(testGraph.getElementPosition('r'))}))()`, returnByValue:true})).result.value;
    const {rect} = coordinates.result.value;
    let edgeHit;
    for (const fraction of [0.5, 0.4, 0.6, 0.3, 0.7]) {
      const px = rect.x + stable.p[0] * (1 - fraction) + stable.r[0] * fraction;
      const py = rect.y + stable.p[1] * (1 - fraction) + stable.r[1] * fraction;
      edgeHit = await click(px, py);
      if (edgeHit.events.some(event => event.name === 'edge:click' && event.id === 'e1')) break;
    }
    assert.ok(edgeHit.events.some(event => event.name === 'edge:click' && event.id === 'e1'), `a real mouse click did not select the edge: ${JSON.stringify(edgeHit.events)}`);
    console.log('OK: click real na relação selecionou a aresta');
    if (process.argv.includes('--real-app')) {
      const dbDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'relife-g6-data-'));
      const reservation = http.createServer();
      await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
      const appPort = reservation.address().port;
      await new Promise(resolve => reservation.close(resolve));
      const python = process.platform === 'win32' ? path.join(project, '.venv/Scripts/python.exe') : path.join(project, '.venv/bin/python');
      let errors = '';
      backend = spawn(python, ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', String(appPort)], {
        cwd: project,
        env: {...process.env, RELIFE_DATABASE_PATH: path.join(dbDirectory, 'test.rl'),
          RELIFE_ATTACHMENTS_PATH: path.join(dbDirectory, 'attachments'), RELATE_DURABILITY_MODE: 'full'},
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      backend.stderr.on('data', chunk => {errors += chunk.toString()});
      backend.on('error', error => {errors += error.message});
      const base = `http://127.0.0.1:${appPort}`;
      let ready = false;
      for (let i = 0; i < 300; i++) {
        try {if ((await fetch(base + '/ready')).ok) {ready = true; break;}} catch {}
        await delay(100);
      }
      assert.ok(ready, `isolated FastAPI did not start: ${errors}`);
      const operatorResponse = await fetch(base + '/api/operators', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({declared_name: 'Operador fictício'})});
      assert.equal(operatorResponse.status, 201);
      const operator = await operatorResponse.json();
      const payload = {operator_id: operator.id, person: {name: 'ANA FICTICIA', age: {informed: 10}},
        record: {content: 'Relato fictício', location: {description: 'Tenda fictícia'}}};
      const form = new FormData(); form.set('payload', JSON.stringify(payload));
      const submission = await fetch(base + '/api/submissions', {method: 'POST', headers: {'Idempotency-Key': 'g6-browser-fictitious-0001'}, body: form});
      assert.equal(submission.status, 201, `fictitious submission failed: ${await submission.text()}`);
      const projection = await (await fetch(base + '/api/graph')).json();
      assert.equal(projection.nodes.length, 4); assert.equal(projection.edges.length, 4);
      await command('Emulation.setDeviceMetricsOverride', {width: 1440, height: 900, deviceScaleFactor: 1, mobile: false});
      await command('Page.navigate', {url: base + '/'});
      let appReady = false;
      for (let i = 0; i < 200; i++) {
        try {
          const result = await command('Runtime.evaluate', {expression: `location.origin === ${JSON.stringify(base)} && document.readyState === 'complete' && !!document.querySelector('[data-tab="grafo"]')`, returnByValue: true});
          if (result.result.value) {appReady = true; break;}
        } catch {}
        await delay(50);
      }
      assert.ok(appReady, 'RELIFE dashboard did not load');
      const appTest = `(async () => {
        const check = (ok, message) => {if (!ok) throw new Error(message)};
        const wait = async (fn, message) => {for (let i=0;i<200;i++) {if (fn()) return; await new Promise(r=>setTimeout(r,50))} throw new Error(message)};
        const q = s => document.querySelector(s);
        check(window.G6 && !window.cytoscape, 'current dashboard did not use G6 exclusively');
        q('[data-tab="grafo"]').click();
        await wait(() => q('[data-graph-status]')?.textContent.includes('4 nó(s)'), 'G6 dashboard did not render');
        check(q('[data-graph-list]').children.length === 8, 'real database projection did not reach graph');
        check(q('[data-graph-canvas] canvas'), 'G6 canvas absent from dashboard');
        check(q('.relife-graph summary').hidden && !q('[data-graph-detail]'), 'selected controls remain visible');
        q('[data-tab="dados"]').click();
        await wait(() => q('#table-results')?.textContent.includes('ANA FICTICIA'), 'same person absent from table');
        for (let i=0;i<3;i++) {
          q('[data-tab="grafo"]').click();
          await wait(() => q('[data-graph-status]')?.textContent.includes('4 nó(s)'), 'graph did not remount');
          q('[data-tab="dados"]').click();
          await wait(() => q('#table-results')?.textContent.includes('ANA FICTICIA'), 'table did not remount');
        }
        q('[data-tab="grafo"]').click();
        await wait(() => q('[data-graph-status]')?.textContent.includes('4 nó(s)'), 'final graph did not render');
        return 'OK: FastAPI + Relate isolado + dashboard v19 + navegação Graph/tabela';
      })()`;
      const appResult = await command('Runtime.evaluate', {expression: appTest, awaitPromise: true, returnByValue: true});
      if (appResult.exceptionDetails) throw new Error(appResult.exceptionDetails.exception?.description || appResult.exceptionDetails.text);
      console.log(appResult.result.value);
      const screenshot = await command('Page.captureScreenshot', {format: 'png'});
      const screenshotPath = path.join(profile, 'relife-g6-dashboard.png');
      fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));
      console.log(`Captura: ${screenshotPath}`);
    }
  } finally {
    socket?.close();
    browser.kill();
    backend?.kill();
    server.close();
  }
}

main().catch(error => {console.error(error); process.exitCode = 1;});
