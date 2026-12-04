(() => {
  const root = document.body.dataset.root;
  const isGuide = document.body.dataset.page === 'style-guide';
  let introLanguage = 'en';
  const icons = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    person: '<circle cx="12" cy="8" r="3.2"/><path d="M5.5 19c.6-3 2.8-4.6 6.5-4.6s5.9 1.6 6.5 4.6"/>',
    chat: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4 2v-4a7.5 7.5 0 1 1 15-5.5Z"/><path d="M8.5 11.5h7M8.5 14.5h4"/>',
    pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
    file: '<path d="M6 3.5h8l4 4V20H6zM14 3.5V8h4M9 12h6M9 15.5h6"/>',
    package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.5 7.7 7.5 4.2 7.5-4.2M12 12v9M8 5.2l8 4.5"/>',
    grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    map: '<path d="m3.5 6 5.5-2 6 2 5.5-2v14L15 20l-6-2-5.5 2zM9 4v14M15 6v14"/>',
    graph: '<circle cx="5.5" cy="7" r="2"/><circle cx="18" cy="5.5" r="2"/><circle cx="12.5" cy="18" r="2"/><path d="m7.5 6.8 8.5-1M6.8 8.6l4.5 7.8M17.1 7.3l-3.8 8.8"/>',
    table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M9 9.5v10M15 9.5v10"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.5 2.5L16.5 9"/>',
    export: '<path d="M12 14V3.5m-3.5 3.5L12 3.5 15.5 7M5 13.5V19h14v-5.5"/>',
    chevron: '<path d="m9 10 3 3 3-3"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    spark: '<path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3ZM19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15Z"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4 1.7 1.7 0 0 1 1.2-2.9H18A3 3 0 0 0 21 12a9 9 0 0 0-9-9Z"/><circle cx="7.5" cy="11" r=".7"/><circle cx="10" cy="7" r=".7"/><circle cx="15" cy="7.5" r=".7"/>',
    back: '<path d="M19 12H5m5 5-5-5 5-5"/>'
  };
  const icon = (name, className = '') => `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  const tabs = [
    ['painel', 'Dashboard', 'grid'],
    ['mapa', 'Local map', 'map'],
    ['grafo', 'Graph', 'graph'],
    ['dados', 'Tabular data', 'table'],
    ['conform', 'Conform', 'check']
  ];
  const tabMarkup = tabs.map(([id, label, glyph]) => `<button class="tab${id === 'painel' && !isGuide ? ' active' : ''}" type="button" role="tab" aria-selected="${id === 'painel' && !isGuide}" data-tab="${id}">${icon(glyph)}<span>${label}</span></button>`).join('');

  document.querySelector('#app').innerHTML = `
    <div class="app-frame">
      <aside class="sidebar" aria-label="Sidebar">
        <a class="brand" href="${root}/" aria-label="RELIFE, return to dashboard"><span class="brand-mark">${icon('plus')}</span><span>RELIFE<small>connect to find</small></span></a>
        <div class="sidebar-content">
          <nav class="intro-nav" aria-label="Introduction"><a href="#intro" class="intro-nav-link" data-tab="intro"><span class="add-icon">${icon('file')}</span><span>How it works</span></a><button class="intro-nav-link" type="button" data-open-chat aria-controls="chat-sidebar-body"><span class="add-icon">${icon('chat')}</span><span>Chat</span></button></nav>
          <div class="section-label"><span>ADD</span><span class="label-line"></span></div>
          <div class="add-list">
            <button class="add-button" type="button" data-action="Operator"><span class="add-icon">${icon('person')}</span><span>Field Operator</span>${icon('plus', 'add-plus')}</button>
            <button class="add-button" type="button" data-action="Location"><span class="add-icon">${icon('pin')}</span><span>Assistance location</span>${icon('plus', 'add-plus')}</button>
            <button class="add-button" type="button" data-action="Field data"><span class="add-icon">${icon('file')}</span><span>Field data</span>${icon('plus', 'add-plus')}</button>
            <button class="add-button" type="button" data-action="Supply" aria-expanded="false" aria-controls="supply-dialog"><span class="add-icon">${icon('package')}</span><span>Supply</span>${icon('plus', 'add-plus')}</button>
          </div>
          <div class="sidebar-note"><span class="note-symbol">✳</span><p>Information that brings people closer.</p></div>
        </div>
        <div class="profile-wrap">
          <div class="profile-menu" id="profile-menu" hidden><span class="menu-label">PROFILE MENU</span><a href="${root}/style-guide/">${icon('palette')}<span>Style guide<small>Visual identity</small></span>${icon('arrow', 'menu-arrow')}</a></div>
          <button class="profile" type="button" aria-expanded="false" aria-controls="profile-menu"><span class="avatar">${icon('person')}</span><span class="profile-copy"><strong>User profile</strong><small>Code · status</small></span>${icon('chevron', 'profile-chevron')}</button>
        </div>
      </aside>
      <main class="main-area">
        <nav class="navigation" aria-label="Workspaces"><div class="tabs" role="tablist" aria-label="Views">${tabMarkup}</div><button class="export-button" type="button" data-action="Save / export" aria-label="Save or export" title="Save / export">${icon('export')}</button></nav>
        <section class="workspace" id="workspace" aria-live="polite"></section>
      </main>
    </div><div class="toast" role="status" aria-live="polite" hidden></div>`;

  const workspace = document.querySelector('#workspace');
  document.querySelector('[data-open-chat]').addEventListener('click', () => {
    document.querySelector('[data-tab="intro"]').removeAttribute('data-intro-selected');
    const toggle = document.querySelector('.chat-sidebar__toggle');
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
  });
  const mainArea = document.querySelector('.main-area');
  const dashboard = `
    <div class="welcome-card"><div class="welcome-illustration" aria-hidden="true"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><span class="orbit-center">${icon('person')}</span><span class="orbit-node node-one">${icon('pin')}</span><span class="orbit-node node-two">${icon('file')}</span><span class="orbit-dot dot-one"></span><span class="orbit-dot dot-two"></span></div><div class="welcome-copy"><span class="eyebrow">WELCOME TO RELIFE</span><h2>A connection starts<br>with a piece of information.</h2><p>Organize reports, locations, and people in one place to support the search for missing people.</p><span class="welcome-hint"><span></span> Start with the options on the side</span></div></div>
    <div class="steps"><div><span class="step-number">01</span><span><strong>Professional</strong><small>Identify who is contributing</small></span>${icon('person')}</div><div><span class="step-number">02</span><span><strong>Location</strong><small>Add context about the location</small></span>${icon('pin')}</div><div><span class="step-number">03</span><span><strong>Field data</strong><small>Gather information received</small></span>${icon('file')}</div></div>
    <section class="assistant-panel" aria-labelledby="assistant-title">
      <header class="assistant-header"><span class="assistant-mark">${icon('spark')}</span><div><span class="assistant-eyebrow">RELIFE · DADOS DO EXERCÍCIO</span><h2 id="assistant-title">Assistente de dados</h2><p>Consulte os registros sintéticos desta demonstração.</p></div><span class="assistant-status" data-assistant-status>Carregando dados…</span></header>
      <div class="assistant-layout">
        <aside class="assistant-prompts"><h3>Perguntas sugeridas</h3><button type="button" data-assistant-question="Quantas pessoas desapareceram?" disabled>Quantas pessoas desapareceram?</button><button type="button" data-assistant-question="Quantos atendimentos foram feitos?" disabled>Quantos atendimentos foram feitos?</button><button type="button" data-assistant-question="Quantos locais têm registros?" disabled>Quantos locais têm registros?</button><button type="button" data-assistant-question="Quantos encaminhamentos periciais existem?" disabled>Quantos encaminhamentos periciais existem?</button><p class="assistant-source-note">As respostas são calculadas dos registros locais. Não é uma IA generativa.</p></aside>
        <div class="assistant-chat"><div class="assistant-messages" data-assistant-messages role="log" aria-live="polite" aria-relevant="additions"></div><form class="assistant-form" data-assistant-form><label class="sr-only" for="assistant-question">Pergunte sobre os dados</label><input id="assistant-question" name="question" type="text" placeholder="Pergunte sobre os dados do exercício…" autocomplete="off" disabled><button type="submit" disabled>Enviar ${icon('arrow')}</button></form></div>
      </div>
    </section>`;
  let assistantData = null;
  let assistantRequest = null;
  const assistantMessages = [];
  const assistantQuestions = [
    'Quantas pessoas desapareceram?',
    'Quantos atendimentos foram feitos?',
    'Quantos locais têm registros?',
    'Quantos encaminhamentos periciais existem?'
  ];
  const normalizeQuestion = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  function assistantAnswer(question) {
    const text = normalizeQuestion(question);
    if (/desaparec|missing.person|relato de desaparecimento/.test(text)) {
      return `O exercício contém ${assistantData.missing} registros classificados como relatos de desaparecimento. São dados sintéticos, não uma contagem de um evento real.${assistantData.truncated ? ' A contagem considera somente os primeiros registros carregados.' : ''}`;
    }
    if (/atend|registro de campo|registros de campo|pessoas localizadas/.test(text)) {
      return `Há ${assistantData.located} registros de pessoas localizadas/em atendimento. Separadamente, existem ${assistantData.forensic} encaminhamentos periciais; somando as duas categorias, são ${assistantData.field} registros de campo.${assistantData.truncated ? ' A contagem considera somente os primeiros registros carregados.' : ''}`;
    }
    if (/loca(?:l|is)|mapa|ponto/.test(text)) {
      return `Há registros em ${assistantData.locations} locais distintos. No mapa, os pontos representam locais informados nos relatos, não a posição atual confirmada das pessoas.${assistantData.truncated ? ' A contagem considera somente os primeiros registros carregados.' : ''}`;
    }
    if (/peric|forens/.test(text)) {
      return `O conjunto contém ${assistantData.forensic} registros classificados como encaminhamentos periciais.${assistantData.truncated ? ' A contagem considera somente os primeiros registros carregados.' : ''}`;
    }
    return 'Ainda não reconheço essa pergunta. Posso responder sobre relatos de desaparecimento, atendimentos/registros de campo, locais registrados e encaminhamentos periciais.';
  }
  function renderAssistantMessages() {
    const list = workspace.querySelector('[data-assistant-messages]');
    if (!list) return;
    list.replaceChildren();
    const messages = assistantMessages.length ? assistantMessages : [{
      role: 'assistant',
      text: 'Olá! Posso consultar os dados desta demonstração. Escolha uma pergunta sugerida ou escreva sobre desaparecimentos, atendimentos, locais ou encaminhamentos periciais.'
    }];
    for (const message of messages) {
      const bubble = document.createElement('article');
      bubble.className = `assistant-message ${message.role}`;
      const label = document.createElement('strong');
      label.textContent = message.role === 'user' ? 'Você' : 'RELIFE';
      const content = document.createElement('p');
      content.textContent = message.text;
      bubble.append(label, content);
      if (message.role === 'assistant' && assistantData && message.source) {
        const source = document.createElement('small');
        source.textContent = `Fonte: ${assistantData.total} registros carregados${assistantData.truncated ? ' (limite da API; o total pode ser maior)' : ' do exercício'}`;
        bubble.append(source);
      }
      list.append(bubble);
    }
    list.scrollTop = list.scrollHeight;
  }
  function setAssistantStatus(text, isError = false) {
    const status = workspace.querySelector('[data-assistant-status]');
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-error', isError);
  }
  function setAssistantControlsEnabled(enabled) {
    workspace.querySelectorAll('[data-assistant-form] input,[data-assistant-form] button,[data-assistant-question]')
      .forEach(element => { element.disabled = !enabled; });
  }
  async function loadAssistantData() {
    if (assistantData) {
      setAssistantStatus(assistantData.truncated
        ? `Exibindo ${assistantData.total} registros (amostra)`
        : `${assistantData.total} registros carregados`);
      setAssistantControlsEnabled(true);
      renderAssistantMessages();
      return;
    }
    if (!assistantRequest) {
      assistantRequest = fetch('/api/map-records', {cache: 'no-store'})
        .then(response => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        })
        .then(data => {
          if (!Array.isArray(data.items)) throw new Error('Formato de registros inesperado');
          const classifications = data.items.map(item => item.record?.source?.classification ?? '');
          const missing = classifications.filter(value => value === 'Missing-person report').length;
          const located = classifications.filter(value => value === 'Located-person report').length;
          const forensic = classifications.filter(value => value === 'Forensic referral').length;
          const locations = new Set(data.items.map(item => {
            const place = item.location;
            return place ? `${place.latitude},${place.longitude}` : null;
          }).filter(Boolean)).size;
          assistantData = {total: data.items.length, missing, located, forensic, field: located + forensic, locations,
            truncated: data.truncated === true};
          return assistantData;
        })
        .finally(() => { assistantRequest = null; });
    }
    try {
      const data = await assistantRequest;
      if (!workspace.querySelector('.assistant-panel')) return;
      setAssistantStatus(data.truncated ? `Exibindo ${data.total} registros (amostra)` : `${data.total} registros carregados`);
      setAssistantControlsEnabled(true);
      renderAssistantMessages();
    } catch (error) {
      if (!workspace.querySelector('.assistant-panel')) return;
      setAssistantStatus('Dados indisponíveis', true);
      const list = workspace.querySelector('[data-assistant-messages]');
      if (list) {
        const message = document.createElement('p');
        message.className = 'assistant-error';
        message.textContent = 'Não foi possível carregar os registros. Verifique a conexão local e recarregue o Dashboard.';
        list.replaceChildren(message);
      }
      console.error('Falha ao carregar dados do assistente RELIFE:', error);
    }
  }
  function mountAssistant() {
    renderAssistantMessages();
    loadAssistantData();
  }
  function askAssistant(question) {
    const cleaned = question.trim();
    if (!cleaned || !assistantData) return;
    assistantMessages.push({role: 'user', text: cleaned});
    assistantMessages.push({role: 'assistant', text: assistantAnswer(cleaned), source: true});
    renderAssistantMessages();
    const input = workspace.querySelector('#assistant-question');
    if (input) { input.value = ''; input.focus(); }
  }
  const guide = `
    <div class="guide-header"><div><span class="eyebrow">VISUAL IDENTITY · RELIFE</span><h1>Style guide</h1><p>A clear and welcoming language to connect information and people.</p></div><a class="back-link" href="${root}/">${icon('back')} Return to dashboard</a></div>
    <div class="guide-grid"><section class="guide-section palette-section"><div class="guide-section-heading"><span>01</span><div><h2>Color palette</h2><p>Inspired by the provided visual reference.</p></div></div><div class="swatches"><div><span style="background:#0797a3"></span><strong>Turquoise</strong><small>#0797A3 · Primary</small></div><div><span style="background:#d6eff0"></span><strong>Aqua</strong><small>#D6EFF0 · Secondary</small></div><div><span style="background:#eff7f7"></span><strong>Mist</strong><small>#EFF7F7 · Background</small></div><div><span style="background:#253342"></span><strong>Graphite</strong><small>#253342 · Text</small></div><div><span style="background:#f3a39c"></span><strong>Coral</strong><small>#F3A39C · Accent</small></div><div><span style="background:#ffb15c"></span><strong>Amber</strong><small>#FFB15C · Accent</small></div></div></section>
    <section class="guide-section typography-section"><div class="guide-section-heading"><span>02</span><div><h2>Typography</h2><p>Sans serif, light and readable.</p></div></div><div class="type-sample"><span>Aa</span><div><strong>Segoe UI</strong><small>System font, with local sans-serif alternatives.</small></div></div><div class="type-scale"><div><span>H1 · 30 / 1.2</span><strong class="sample-h1">Main heading</strong></div><div><span>H2 · 22 / 1.3</span><strong class="sample-h2">Section heading</strong></div><div><span>Body · 14 / 1.7</span><p>Clear, easy-to-read supporting text.</p></div><div><span>Caption · 11 / 1.4</span><small>ADDITIONAL INFORMATION</small></div></div></section>
    <section class="guide-section components-section"><div class="guide-section-heading"><span>03</span><div><h2>Elements</h2><p>Soft shapes and subtle hierarchy.</p></div></div><div class="component-row"><button class="sample-primary" type="button" data-action="Example button">Primary action ${icon('arrow')}</button><span class="sample-secondary">Secondary action</span><span class="sample-chip"><span></span> Indicator</span></div><p class="guide-note">Rounded corners, soft borders, and generous spacing keep the interface light and organized.</p></section></div>`;

  const introLink = document.querySelector('[data-tab="intro"]');
  introLink.addEventListener('click', () => introLink.setAttribute('data-intro-selected', ''));
  const conformView = caseId => {
    const params = new URLSearchParams({embed:'1'});
    if (caseId) params.set('case', caseId);
    return `<iframe class="conform-frame" src="${root}/conform-demo/?${params}#conform" title="Conform evidence review workspace"></iframe>`;
  };
  workspace.innerHTML = isGuide ? guide : dashboard;
  if (!isGuide) {
    workspace.classList.add('dashboard-workspace');
    mainArea.classList.add('dashboard-mode');
    mountAssistant();
  }
  if (isGuide) workspace.classList.add('guide-workspace');

  const profile = document.querySelector('.profile');
  const menu = document.querySelector('#profile-menu');
  function closeMenu() { menu.hidden = true; profile.setAttribute('aria-expanded', 'false'); }
  profile.addEventListener('click', () => { const opening = menu.hidden; menu.hidden = !opening; profile.setAttribute('aria-expanded', String(opening)); });
  document.addEventListener('click', event => { if (!event.target.closest('.profile-wrap')) closeMenu(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { closeMenu(); profile.focus(); } });
  let toastTimer;
  function notify(message) { const toast = document.querySelector('.toast'); toast.textContent = message; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 4500); }
  const supplyDialog = document.createElement('dialog');
  const supplyButton = document.querySelector('[data-action="Supply"]');
  supplyDialog.id = 'supply-dialog';
  supplyDialog.className = 'supply-dialog';
  supplyDialog.setAttribute('aria-labelledby', 'supply-title');
  supplyDialog.innerHTML = `
    <div class="supply-dialog-content">
      <header class="supply-dialog-header"><div><span class="assistant-eyebrow">RELIFE · OPERAÇÃO</span><h2 id="supply-title">Supplies</h2><p>Registre itens e onde estão armazenados.</p></div><button type="button" data-supply-close aria-label="Fechar">×</button></header>
      <form class="supply-form" data-supply-form>
        <label>Item<input name="item" maxlength="100" required placeholder="Ex.: água potável"></label>
        <div class="supply-form-row"><label>Quantidade<input name="quantity" type="number" min="0.01" step="any" required placeholder="0"></label>
          <label>Unidade<select name="unit" required><option value="un">unidade</option><option value="kg">kg</option><option value="L">litro (L)</option><option value="caixa">caixa</option><option value="kit">kit</option><option value="pacote">pacote</option></select></label></div>
        <label>Local de armazenamento<input name="location" maxlength="100" required placeholder="Ex.: abrigo central"></label>
        <p class="supply-feedback" data-supply-error role="alert" hidden></p>
        <button class="supply-submit" type="submit">Registrar item</button>
      </form>
      <section class="supply-inventory" aria-labelledby="supply-inventory-title"><div class="supply-inventory-heading"><h3 id="supply-inventory-title">Itens registrados</h3><span data-supply-status aria-live="polite">Carregando…</span></div><p class="supply-empty" data-supply-empty hidden>Nenhum item registrado ainda.</p><ul class="supply-list" data-supply-list></ul></section>
    </div>`;
  document.body.append(supplyDialog);
  let supplyItems = [];
  function renderSupplyItems() {
    const list = supplyDialog.querySelector('[data-supply-list]');
    const empty = supplyDialog.querySelector('[data-supply-empty]');
    list.replaceChildren();
    empty.hidden = supplyItems.length > 0;
    for (const item of supplyItems) {
      const row = document.createElement('li');
      const details = document.createElement('div');
      details.className = 'supply-item-details';
      const name = document.createElement('strong');
      name.textContent = item.item;
      const location = document.createElement('small');
      location.textContent = item.location;
      const quantity = document.createElement('span');
      quantity.className = 'supply-item-quantity';
      quantity.textContent = `${Number(item.quantity).toLocaleString('pt-BR', {maximumFractionDigits: 2})} ${item.unit}`;
      details.append(name, location);
      row.append(details, quantity);
      list.append(row);
    }
    supplyDialog.querySelector('[data-supply-status]').textContent = `${supplyItems.length} ${supplyItems.length === 1 ? 'item' : 'itens'}`;
  }
  async function loadSupplyItems() {
    const response = await fetch('/api/supplies', {cache: 'no-store'});
    if (!response.ok) throw new Error(`Supply request failed: ${response.status}`);
    const items = await response.json();
    if (!Array.isArray(items)) throw new TypeError('Invalid supply response');
    supplyItems = items;
    renderSupplyItems();
  }
  async function openSupplyDialog() {
    supplyDialog.showModal();
    supplyButton.setAttribute('aria-expanded', 'true');
    supplyDialog.querySelector('[data-supply-error]').hidden = true;
    try {
      await loadSupplyItems();
    } catch (error) {
      supplyDialog.querySelector('[data-supply-status]').textContent = 'Dados indisponíveis';
      const message = supplyDialog.querySelector('[data-supply-error]');
      message.textContent = 'Não foi possível carregar os itens. Verifique a conexão e tente novamente.';
      message.hidden = false;
      console.error('Falha ao carregar o inventário de suprimentos:', error);
    }
  }
  supplyDialog.querySelector('[data-supply-close]').addEventListener('click', () => supplyDialog.close());
  supplyDialog.querySelector('[data-supply-form]').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const feedback = supplyDialog.querySelector('[data-supply-error]');
    feedback.hidden = true;
    submit.disabled = true;
    const body = Object.fromEntries(new FormData(form));
    body.quantity = Number(body.quantity);
    try {
      const response = await fetch('/api/supplies', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body)
      });
      if (!response.ok) throw new Error(`Supply creation failed: ${response.status}`);
      const item = await response.json();
      supplyItems.unshift(item);
      renderSupplyItems();
      form.reset();
    } catch (error) {
      feedback.textContent = 'Não foi possível registrar o item. Verifique a conexão e tente novamente.';
      feedback.hidden = false;
      console.error('Falha ao registrar suprimento:', error);
    } finally {
      submit.disabled = false;
    }
  });
  supplyDialog.addEventListener('close', () => { supplyButton.setAttribute('aria-expanded', 'false'); supplyButton.focus(); });
  document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
    if (button.closest('.add-list')) introLink.removeAttribute('data-intro-selected');
    if (button.dataset.action === 'Field data') window.open('/import', '_blank', 'noopener');
    else if (button.dataset.action === 'Supply') openSupplyDialog();
    else if (button.dataset.action === 'Operator') window.RelifeOperators.open(button);
    else notify(`${button.dataset.action}: functionality is not implemented yet.`);
  }));
  function selectTab(id, caseId) {
    const selected = tabs.find(tab => tab[0] === id);
    if (!selected && id !== 'intro') return;
    if (isGuide) { window.location.href = `${root}/#${id}`; return; }
    window.RelifeGraph.unmount();
    window.RelifeMap.unmount();
    workspace.classList.toggle('dashboard-workspace', id === 'painel');
    mainArea.classList.toggle('dashboard-mode', id === 'painel');
    document.querySelectorAll('.tab').forEach(tab => { const active = tab.dataset.tab === id; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); });
    if (id === 'intro') introLink.setAttribute('aria-current', 'page');
    else { introLink.removeAttribute('aria-current'); introLink.removeAttribute('data-intro-selected'); }
    if (id === 'intro') workspace.innerHTML = window.renderRelifeIntro(introLanguage);
    else if (id === 'painel') { workspace.innerHTML = dashboard; mountAssistant(); }
    else if (id === 'conform') workspace.innerHTML = conformView(caseId);
    else workspace.innerHTML = '';
    if (id === 'dados') window.RelifeTable.mount(workspace);
    if (id === 'grafo') window.RelifeGraph.mount(workspace);
    if (id === 'mapa') window.RelifeMap.mount(workspace);
    workspace.scrollTop = 0;
  }
  function renderLocation() {
    const [id, search] = location.hash.slice(1).split('?');
    const requestedCase = new URLSearchParams(search).get('case');
    selectTab(id || 'painel', /^RL-\d{4}$/.test(requestedCase ?? '') ? requestedCase : null);
  }
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
    if (location.hash === '#' + tab.dataset.tab) renderLocation();
    else location.hash = tab.dataset.tab;
  }));
  window.addEventListener('hashchange', renderLocation);
  workspace.addEventListener('click', event => {
    const questionButton = event.target.closest('[data-assistant-question]');
    if (questionButton) { askAssistant(questionButton.dataset.assistantQuestion); return; }
    const languageButton = event.target.closest('[data-intro-language]');
    if (languageButton) {
      introLanguage = languageButton.dataset.introLanguage;
      workspace.innerHTML = window.renderRelifeIntro(introLanguage);
      workspace.querySelector('[aria-pressed="true"]').focus();
      return;
    }
    const action = event.target.closest('[data-action]');
    if (action) notify(`${action.dataset.action}: functionality is not implemented yet.`);
  });
  workspace.addEventListener('submit', event => {
    if (!event.target.matches('[data-assistant-form]')) return;
    event.preventDefault();
    askAssistant(new FormData(event.target).get('question')?.toString() ?? '');
  });
  if (!isGuide && location.hash) renderLocation();
})();
