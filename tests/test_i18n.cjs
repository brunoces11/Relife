const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const dictionary = fs.readFileSync(path.join(root, 'i18n/relife-dictionary_v13.js'), 'utf8');
const engine = fs.readFileSync(path.join(root, 'i18n/relife-i18n_v16.js'), 'utf8');
const sharedDictionary = fs.readFileSync(path.join(root, 'i18n/relife-dictionary.js'), 'utf8');
const sharedEngine = fs.readFileSync(path.join(root, 'i18n/relife-i18n.js'), 'utf8');

// Minimal DOM: elements with attributes, text nodes, closest/matches for the skip selector.
class Text { constructor(value) { this.nodeType = 3; this.nodeValue = value; this.parentElement = null; } }
class Element {
  constructor(tag, attributes = {}, children = []) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attributes = {...attributes}; this.children = []; this.parentElement = null; this.dataset = {}; this.style = {scrollBehavior: ''};
    children.forEach(child => this.append(child));
  }
  append(child) { child.parentElement = this; this.children.push(child); }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  hasAttribute(name) { return name in this.attributes; }
  get textContent() { return this.children.map(child => child.nodeType === 3 ? child.nodeValue : child.textContent).join(''); }
  matches(selector) {
    return selector.split(',').some(part => {
      part = part.trim();
      const attribute = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(part);
      if (attribute) return this.hasAttribute(attribute[1]) && (attribute[2] === undefined || this.getAttribute(attribute[1]) === attribute[2]);
      if (part.startsWith('.')) return (this.getAttribute('class') || '').split(/\s+/).includes(part.slice(1));
      return part.toUpperCase() === this.tagName;
    });
  }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  addEventListener() {}
  querySelectorAll(selector) {
    const found = [];
    const visit = node => node.children.forEach(child => { if (child.nodeType === 1) { if (child.matches(selector)) found.push(child); visit(child); } });
    visit(this); return found;
  }
}
function setup(url, body, {referrer = '', storage = new Map(), parent, scrollX = 0, scrollY = 0, dictionarySource = dictionary, engineSource = engine} = {}) {
  const html = new Element('html', {}, [body]);
  const document = {
    documentElement: html, readyState: 'complete', referrer, title: '',
    addEventListener() {}, querySelectorAll: selector => html.querySelectorAll(selector),
    createTreeWalker(start, mask, filter) {
      const nodes = [];
      const visit = node => node.children.forEach(child => {
        if (child.nodeType === 1) { if (filter.acceptNode(child) === 2) return; nodes.push(child); visit(child); } else nodes.push(child);
      });
      if (start.nodeType === 1) visit(start);
      let index = 0;
      return {nextNode: () => nodes[index++] || null};
    },
  };
  let destination = null, replaced = null, scrollCall = null;
  const window = {
    document, location: {href: url, search: new URL(url).search, origin: new URL(url).origin, pathname: new URL(url).pathname, assign(value) { destination = value; }},
    history: {state: null, replaceState(state, title, value) { replaced = value; }},
    sessionStorage: {getItem: key => storage.has(key) ? storage.get(key) : null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key)},
    scrollX, scrollY, scrollTo(left, top) { scrollCall = {left, top, behavior: html.style.scrollBehavior}; window.scrollX = left; window.scrollY = top; }, open: (value) => value, alert: value => value, confirm: value => value, prompt: value => value,
  };
  window.parent = parent || window;
  vm.runInNewContext(dictionarySource + '\n' + engineSource, {window, document, URL, URLSearchParams, Intl, Date, Map, Set, RegExp, JSON, Number, Array, String, Object, NodeFilter: {SHOW_TEXT: 4}});
  return {window, document, html, destination: () => destination, replaced: () => replaced, scrollCall: () => scrollCall};
}
const page = () => {
  const title = new Element('h1', {}, [new Text(' Painel ')]);
  const button = new Element('button', {'aria-label': 'Export data', title: 'Exportar dados'}, [new Text('Notifications')]);
  const userData = new Element('p', {}, [new Text('Ana Silva')]);
  const skipped = new Element('div', {'data-i18n-skip': ''}, [new Text('Sim')]);
  const option = new Element('option', {}, [new Text('Hospital')]);
  const link = new Element('a', {href: '/dashboard#conform?case=RL-2001'}, [new Text('Open RELIFE')]);
  const hash = new Element('a', {href: '#contribua'}, [new Text('Contribua')]);
  const facility = new Element('span', {}, [new Text('Central Hospital')]);
  const body = new Element('body', {}, [title, button, userData, skipped, option, link, hash, facility]);
  return {body, title, button, userData, skipped, option, link, hash, facility};
};

test('Portuguese translates English interface copy when requested', () => {
  const p = page(); const {window, html} = setup('http://127.0.0.1:18878/dashboard?lang=pt', p.body);
  assert.equal(window.RelifeI18n.lang, 'pt');
  assert.equal(html.lang, 'pt-BR');
  assert.equal(p.title.children[0].nodeValue, ' Painel ');
  assert.equal(p.button.children[0].nodeValue, 'Notificações');
  assert.equal(p.button.getAttribute('aria-label'), 'Exportar dados');
  assert.equal(p.link.children[0].nodeValue, 'Abrir RELIFE');
  assert.equal(p.link.getAttribute('href'), 'http://127.0.0.1:18878/dashboard?lang=pt#conform?case=RL-2001');
  assert.equal(window.RelifeI18n.formatNumber(1234.5), '1.234,5');
});

test('?lang=en translates Portuguese copy, keeps data, and propagates the language in links', () => {
  const p = page(); const {window, html} = setup('http://127.0.0.1:18878/dashboard?lang=en', p.body);
  assert.equal(window.RelifeI18n.lang, 'en');
  assert.equal(html.lang, 'en');
  assert.equal(p.title.children[0].nodeValue, ' Dashboard ');
  assert.equal(p.button.getAttribute('title'), 'Export data');
  assert.equal(p.userData.children[0].nodeValue, 'Ana Silva');
  assert.equal(p.skipped.children[0].nodeValue, 'Sim');
  assert.equal(p.option.getAttribute('value'), 'Hospital', 'an option without value keeps its submitted text');
  assert.equal(p.link.getAttribute('href'), 'http://127.0.0.1:18878/dashboard?lang=en#conform?case=RL-2001');
  assert.equal(p.hash.getAttribute('href'), '#contribua');
  assert.equal(p.facility.children[0].nodeValue, 'Central Hospital', 'explicit-only terms are not applied to arbitrary text');
  assert.equal(window.RelifeI18n.t('Hospital Central'), 'Central Hospital');
  assert.equal(window.RelifeI18n.formatNumber(1234.5), '1,234.5');
  assert.equal(window.open('/import'), 'http://127.0.0.1:18878/import?lang=en');
  assert.equal(window.open('/api/people'), '/api/people');
  assert.equal(window.confirm('Informe um nome.'), 'Please enter a name.');
});

test('patterns translate the fixed part and keep the variable values', () => {
  const {window} = setup('http://127.0.0.1:18878/dashboard?lang=en', page().body);
  assert.equal(window.RelifeI18n.t('Decisão não confirmada (HTTP 409). Atualize os detalhes para verificar o histórico.'), 'Decision not confirmed (HTTP 409). Refresh the details to check the history.');
  assert.equal(window.RelifeI18n.t('Pessoa: Maria Julia'), 'Person: Maria Julia');
  const pt = setup('http://127.0.0.1:18878/dashboard?lang=pt', page().body);
  assert.equal(pt.window.RelifeI18n.t('Page 2 of 7'), 'Página 2 de 7');
  assert.equal(pt.window.RelifeI18n.t('Selecionar Ana, RL-1, Match Score: 80%, Review'), 'Selecionar Ana, RL-1, Pontuação do Match: 80%, Revisar');
});

test('landing v13 contribution heading has its versioned Portuguese and English copy', () => {
  const portuguese = 'Conectando os dados certos às pessoas certas, no momento certo.';
  const english = 'Connecting the right data to the right people at the right time.';
  const heading = new Element('h2', {}, [new Text(portuguese)]);
  setup('http://127.0.0.1:18878/?lang=pt', heading);
  assert.equal(heading.textContent, portuguese);
  const englishHeading = new Element('h2', {}, [new Text(portuguese)]);
  setup('http://127.0.0.1:18878/?lang=en', englishHeading);
  assert.equal(englishHeading.textContent, english);
  const landing = fs.readFileSync(path.join(root, 'landing/index_v13.html'), 'utf8');
  assert.match(landing, /relife-dictionary_v13\.js/);
  assert.match(landing, /<h2>Conectando os dados certos às pessoas certas, no momento certo\.<\/h2>/);
});

test('landing v14 keeps its historical content and the root serves the current version', () => {
  const landing = fs.readFileSync(path.join(root, 'landing/index_v14.html'), 'utf8');
  const previousLanding = fs.readFileSync(path.join(root, 'landing/index_v13.html'), 'utf8');
  assert.doesNotMatch(landing, /<p class="hero-note">/);
  assert.doesNotMatch(landing, /<p class="network-hint">/);
  assert.match(landing, /<p class="lead">/);
  assert.match(landing, /id="network-card"/);
  assert.match(previousLanding, /<p class="hero-note">/);
  assert.match(previousLanding, /<p class="network-hint">/);
  const backend = fs.readFileSync(path.join(root, 'backend/main.py'), 'utf8');
  assert.match(backend, /FileResponse\(ROOT \/ "landing3\/index_v16\.html"/);
  assert.match(backend, /"\/landing\/index_v14\.html": "landing\/index_v14\.html"/);
});

test('landing2 pain copy remains available in Portuguese and translates to English', () => {
  const headingPt = 'Em situações de emergência, pessoas e equipes enfrentam barreiras que dificultam a resposta coordenada.';
  const paragraphPt = 'Durante um desastre, informações sobre pessoas desaparecidas, necessidades de assistência, relatos de campo e locais de atendimento chegam por canais e equipes diferentes. Quando ficam em registros isolados, uma pista que complementa outra pode passar despercebida. As equipes repetem verificações, perdem o contexto do que já foi apurado e têm dificuldade para saber onde concentrar a atenção. A resposta atrasa mesmo quando informações úteis já existem.';
  const heading = new Element('h2', {}, [new Text(headingPt)]);
  const paragraph = new Element('p', {}, [new Text(paragraphPt)]);
  const body = new Element('body', {}, [heading, paragraph]);
  const landing = fs.readFileSync(path.join(root, 'landing2/index_v1.html'), 'utf8');
  assert.ok(landing.includes(`<h2 id="l2-problems-title">${headingPt}</h2>`));
  assert.ok(landing.includes(`<p>${paragraphPt}</p>`));
  setup('http://127.0.0.1:18878/landing2?lang=en', body, {dictionarySource: sharedDictionary, engineSource: sharedEngine});
  assert.equal(heading.textContent, 'During emergencies, people and response teams face barriers that make a coordinated response harder.');
  assert.equal(paragraph.textContent, 'During a disaster, information about missing people, assistance needs, field reports, and service locations comes in through different channels and reaches different teams. When records remain isolated, a clue that could complement another may go unnoticed. Teams repeat checks, lose context about what has already been investigated, and struggle to decide where to focus their attention. The response is delayed even when useful information already exists.');
});

test('the language is inherited from a same-origin referrer or parent page and written to the address', () => {
  const inherited = setup('http://127.0.0.1:18878/import', page().body, {referrer: 'http://127.0.0.1:18878/dashboard?lang=en#painel'});
  assert.equal(inherited.window.RelifeI18n.lang, 'en');
  assert.equal(inherited.replaced(), 'http://127.0.0.1:18878/import?lang=en');
  const foreign = setup('http://127.0.0.1:18878/import', page().body, {referrer: 'https://example.com/?lang=en'});
  assert.equal(foreign.window.RelifeI18n.lang, 'en');
  const parent = {RelifeI18n: {lang: 'en'}};
  const frame = setup('http://127.0.0.1:18878/conform-demo/index_v84.html?embed=1', page().body, {parent});
  assert.equal(frame.window.RelifeI18n.lang, 'en');
});

test('language changes restore exact scroll coordinates immediately without smooth scrolling', () => {
  const storage = new Map([['relife-i18n-state', JSON.stringify({path: '/', scrollX: 24, scrollY: 1280, open: []})]]);
  const {html, scrollCall} = setup('http://127.0.0.1:18878/?lang=en', page().body, {storage});
  assert.deepEqual(scrollCall(), {left: 24, top: 1280, behavior: 'auto'});
  assert.equal(html.style.scrollBehavior, '', 'original CSS scroll behavior is restored after the immediate scroll');
});

test('English defaults and Portuguese is remembered only when selected for the session', () => {
  for (const [dictionarySource, engineSource] of [[dictionary, engine], [sharedDictionary, sharedEngine]]) {
    const storage = new Map();
    const first = setup('http://127.0.0.1:18878/?ref=x#recursos', page().body, {storage, dictionarySource, engineSource});
    assert.equal(first.window.RelifeI18n.lang, 'en');
    assert.equal(storage.has('relife-i18n-language'), false);
    first.window.RelifeI18n.switchLanguage('pt');
    assert.equal(first.destination(), 'http://127.0.0.1:18878/?ref=x&lang=pt#recursos');
    assert.equal(storage.get('relife-i18n-language'), 'pt');
    const next = setup('http://127.0.0.1:18878/dashboard', page().body, {storage, dictionarySource, engineSource});
    assert.equal(next.window.RelifeI18n.lang, 'pt');
    assert.equal(next.replaced(), 'http://127.0.0.1:18878/dashboard?lang=pt');
    const explicitEnglish = setup('http://127.0.0.1:18878/?lang=en', page().body, {storage, dictionarySource, engineSource});
    assert.equal(explicitEnglish.window.RelifeI18n.lang, 'en');
    const portuguese = setup('http://127.0.0.1:18878/?lang=pt#recursos', page().body, {storage, dictionarySource, engineSource});
    portuguese.window.RelifeI18n.switchLanguage('en');
    assert.equal(portuguese.destination(), 'http://127.0.0.1:18878/?lang=en#recursos');
    assert.equal(storage.has('relife-i18n-language'), false);
    assert.equal(setup('http://127.0.0.1:18878/dashboard', page().body, {storage, dictionarySource, engineSource}).window.RelifeI18n.lang, 'en');
    const urlOnly = new Map();
    assert.equal(setup('http://127.0.0.1:18878/?lang=pt', page().body, {storage: urlOnly, dictionarySource, engineSource}).window.RelifeI18n.lang, 'pt');
    assert.equal(urlOnly.has('relife-i18n-language'), false);
  }
});

test('the dictionary has no empty or contradictory entries', () => {
  const window = {}; vm.runInNewContext(dictionary, {window});
  const {pairs, patterns, terms} = window.RELIFE_I18N_DICTIONARY;
  const norm = value => value.replace(/\s+/g, ' ').trim();
  for (const [pt, en] of [...pairs, ...patterns, ...terms]) { assert.ok(norm(pt) && norm(en), JSON.stringify([pt, en])); }
  const toEnglish = new Map(), toPortuguese = new Map();
  for (const [pt, en] of pairs) { if (!toEnglish.has(norm(pt))) toEnglish.set(norm(pt), norm(en)); if (!toPortuguese.has(norm(en))) toPortuguese.set(norm(en), norm(pt)); }
  for (const [english, portuguese] of toPortuguese) {
    if (toEnglish.has(english)) assert.equal(toEnglish.get(english), english, `English copy "${english}" would be retranslated in English mode`);
    if (toPortuguese.has(portuguese)) assert.equal(toPortuguese.get(portuguese), portuguese, `Portuguese copy "${portuguese}" would be retranslated in Portuguese mode`);
  }
  for (const [pt, en] of patterns) {
    const names = value => (value.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(names(pt), names(en), `placeholders differ: ${pt}`);
  }
});

test('every current page loads the dictionary before the engine', () => {
  for (const file of ['index_v120.html', 'landing/index_v12.html', 'landing/index_v13.html', 'landing/index_v14.html', 'landing/index_v16.html', 'landing2/index_v1.html', 'landing3/index_v16.html', 'credits/index_v5.html', 'import-page/index_v14.html',
    'style-guide/index_v2.html', 'conform/dist/index_v85.html', 'conform/dist/index_v86.html']) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    const dictionaryAt = html.search(/i18n\/relife-dictionary(?:_v\d+)?\.js"><\/script>/), engineAt = html.search(/i18n\/relife-i18n(?:_v\d+)?\.js"><\/script>/);
    assert.ok(dictionaryAt > 0 && engineAt > dictionaryAt, file);
  }
  const landing = fs.readFileSync(path.join(root, 'landing/index_v14.html'), 'utf8');
  assert.match(landing, /data-lang-switch="pt"[^>]*>.*flag-brazil\.svg/);
  assert.match(landing, /data-lang-switch="en"[^>]*>.*flag-usa\.svg/);
});
