'use strict';

// Browser integration test using fictitious map records and local image assets.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const chrome = process.argv[2] || (process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}[hidden]{display:none!important}html,body{margin:0;height:100%}
  #root{height:100%;width:100%}</style><link rel="stylesheet" href="/maps/demo_v20.css">
  <link rel="stylesheet" href="/maps/demo_v25.css"><link rel="stylesheet" href="/maps/demo_v96.css"></head>
  <body><div id="root"></div><script>
  window.fetch = async () => ({ok:true,json:async()=>({items:[{location:{description:'Local fictício',latitude:1,longitude:1},reference:'TEST',record:{source:{classification:'Missing-person report'}}}],actions:[]})});
  </script><script src="/maps/demo_v96.js"></script><script>RelifeMap.mount(document.getElementById('root'))</script></body></html>`;

async function main() {
  const files = new Map([
    ['/maps/demo_v20.css','maps/demo_v20.css'], ['/maps/demo_v25.css','maps/demo_v25.css'],
    ['/maps/demo_v96.css','maps/demo_v96.css'], ['/maps/demo_v96.js','maps/demo_v96.js'],
    ['/maps/mapa_vertical_v20.png','maps/mapa_vertical_v20.png'],
    ['/maps/satelite_vertical_v20.png','maps/satelite_vertical_v20.png'],
    ['/assets/degradacao1.png','assets/degradacao1.png'], ['/assets/degradacao2.png','assets/degradacao2.png'],
  ]);
  const server = http.createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, {'Content-Type':'text/html'}); res.end(html); return; }
    const file = files.get(req.url);
    if (!file) {res.writeHead(404); res.end(); return;}
    res.writeHead(200, {'Content-Type':file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'image/png'});
    fs.createReadStream(path.join(root, file)).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'relife-compare-'));
  const browser = spawn(chrome, ['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], {stdio:'ignore'});
  let socket;
  try {
    let port;
    for (let i=0; i<200; i++) {
      try {port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]; break;} catch {await delay(50);}
    }
    assert.ok(port, 'Chrome did not start');
    const target=(await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x=>x.type==='page');
    socket=new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen=resolve; socket.onerror=reject;});
    let seq=0; const pending=new Map();
    socket.onmessage=e=>{const msg=JSON.parse(e.data); if(!msg.id || !pending.has(msg.id)) return;
      const {resolve,reject}=pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(Error(msg.error.message)) : resolve(msg.result);};
    const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq; pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params}));});
    const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;};
    await command('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
    for(let i=0;i<200;i++){if(await evaluate("document.querySelector('[data-view=map]')?.getAttribute('aria-pressed') !== undefined")) break; await delay(50);}
    await evaluate(`new Promise((resolve,reject)=>{const img=document.querySelector('[data-layer=satellite]'); if(img.complete) return resolve(); img.onload=resolve; img.onerror=reject})`);
    const act = expression => evaluate(`(()=>{${expression}})()`);
    await act(`document.querySelector('[data-view=map]').click(); document.querySelector('[data-view=map]').click();
      const input=document.querySelector('[data-opacity-control] input'); input.value=0; input.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-view=satellite]').click(); document.querySelector('[data-view=satellite]').click();
      input.value=40; input.dispatchEvent(new Event('input',{bubbles:true}));`);
    const saved=await evaluate("localStorage.getItem('relife.map.demo.v20.preferences')");
    await act(`document.querySelector('[data-compare-toggle]').click(); document.querySelector('[data-view=map]').click(); document.querySelector('[data-view=satellite]').click();`);
    for(let i=0;i<100;i++){if(await evaluate("!document.querySelector('[data-compare-divider]').hidden")) break; await delay(50);}
    let state=await evaluate(`(()=>{const m=document.querySelector('.relife-map');return {ctx:m.relifeChatContext().compare,
      opacity:[...m.querySelectorAll('.relife-map__image')].map(x=>x.style.opacity),clip:m.querySelector('[data-layer=satellite]').parentElement.style.clipPath,
      disabled:m.querySelector('[data-opacity-control] input').disabled,labels:[m.querySelector('[data-compare-left]').textContent,m.querySelector('[data-compare-right]').textContent]}})()`);
    assert.equal(state.ctx.status,'ready'); assert.deepEqual(state.ctx.displayed,['map','satellite']);
    assert.deepEqual(state.opacity,['1','1']); assert.equal(state.clip,'inset(0px 0px 0px 50%)'); assert.equal(state.disabled,true);
    assert.deepEqual(state.labels,['Map','D0']); assert.equal(await evaluate("localStorage.getItem('relife.map.demo.v20.preferences')"),saved);
    const point=await evaluate(`(()=>{const h=document.querySelector('[data-compare-handle]').getBoundingClientRect();
      const m=document.querySelector('.relife-map').getBoundingClientRect(); return {x:h.left+h.width/2,y:h.top+h.height/2,target:m.left+m.width*0.75}})()`);
    const beforeDrag=await evaluate("(()=>{let c=document.querySelector('.relife-map').relifeChatContext();return [c.x,c.y,c.zoom]})()");
    await command('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',buttons:1,clickCount:1});
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.target,y:point.y,button:'left',buttons:1});
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.target,y:point.y,button:'left',buttons:0,clickCount:1});
    assert.ok(Math.abs(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.position")-75)<1);
    assert.deepEqual(await evaluate("(()=>{let c=document.querySelector('.relife-map').relifeChatContext();return [c.x,c.y,c.zoom]})()"),beforeDrag);
    await act(`document.querySelector('[data-zoom=in]').click()`);
    assert.ok(await evaluate("document.querySelector('.relife-map').relifeChatContext().zoom")>beforeDrag[2]);
    await command('Emulation.setDeviceMetricsOverride',{width:420,height:720,deviceScaleFactor:1,mobile:true});
    await command('Emulation.setTouchEmulationEnabled',{enabled:true});
    const touch=await evaluate(`(()=>{const h=document.querySelector('[data-compare-handle]').getBoundingClientRect();
      const m=document.querySelector('.relife-map').getBoundingClientRect(); return {x:h.left+h.width/2,y:h.top+h.height/2,target:m.left+m.width*0.25}})()`);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touch.x,y:touch.y,id:1}]});
    await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touch.target,y:touch.y,id:1}]});
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.ok(Math.abs(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.position")-25)<1);
    await command('Emulation.setTouchEmulationEnabled',{enabled:false});
    await command('Emulation.clearDeviceMetricsOverride');
    await act(`document.querySelector('[data-compare-handle]').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));`);
    assert.equal(await evaluate("document.querySelector('[data-compare-handle]').getAttribute('aria-valuenow')"),'100');
    await act(`document.querySelector('[data-compare-toggle]').click();`);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.relife-map__image')].map(x=>x.style.opacity)"),['0','0.4']);
    assert.equal(await evaluate("localStorage.getItem('relife.map.demo.v20.preferences')"),saved);
    await act(`document.querySelector('[data-compare-toggle]').click(); document.querySelector('[data-add-image]').click(); document.querySelector('[data-load-image]').click();
      document.querySelector('[data-add-image]').click(); document.querySelector('[data-load-image]').click();`);
    assert.deepEqual(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.selected"),[]);
    for (const [a,b] of [['map','satellite'],['map','flood-1'],['map','flood-2'],['satellite','flood-1'],['satellite','flood-2'],['flood-1','flood-2']]) {
      await act(`document.querySelector('[data-view="${a}"], [data-simulated-view="${a}"]').click(); document.querySelector('[data-view="${b}"], [data-simulated-view="${b}"]').click();`);
      for(let i=0;i<100;i++){if(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.status === 'ready'")) break; await delay(30);}
      state=await evaluate("document.querySelector('.relife-map').relifeChatContext().compare");
      assert.equal(state.status,'ready'); assert.deepEqual(state.displayed,[a,b]);
      assert.equal(await evaluate("[...document.querySelectorAll('.relife-map__views [role=checkbox]:disabled')].length"),2);
      await act(`document.querySelector('[data-view="${a}"], [data-simulated-view="${a}"]').click(); document.querySelector('[data-view="${b}"], [data-simulated-view="${b}"]').click();`);
    }
    await act(`document.querySelector('[data-compare-toggle]').click(); document.querySelector('.relife-map__marker').click();`);
    assert.equal(await evaluate("document.querySelector('.relife-map__popup').hidden"),false);
    await act(`document.querySelector('[data-compare-toggle]').click(); document.querySelector('[data-view=map]').click();
      document.querySelector('[data-view=satellite]').click(); document.querySelector('[data-layer=map]').src='/unavailable.png';`);
    for(let i=0;i<100;i++){if(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.status === 'error'")) break; await delay(30);}
    assert.equal(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.status"),'error');
    assert.equal(await evaluate("document.querySelector('[data-compare-divider]').hidden"),true);
    await act(`RelifeMap.unmount(); RelifeMap.mount(document.getElementById('root'));`);
    assert.equal(await evaluate("document.querySelector('.relife-map').relifeChatContext().compare.enabled"),false);
    console.log('Compare: seis pares, seleção, mouse, toque, redimensionamento, zoom, teclado, opacidade, erro, desmontagem e card verificados.');
  } finally {if(socket) socket.close(); browser.kill(); server.close();}
}
main().catch(error=>{console.error(error); process.exitCode=1;});
