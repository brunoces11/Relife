(() => {
  const root = document.body.dataset.root;
  const isGuide = document.body.dataset.page === 'style-guide';
  let introLanguage = window.RelifeI18n?.english ? 'en' : 'pt';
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
    ['mapa', 'Map', 'map'],
    ['grafo', 'Graph', 'graph'],
    ['dados', 'Data', 'table'],
    ['conform', 'Match', 'check']
  ];
  const tabMarkup = tabs.map(([id, label, glyph]) => `<button class="tab${id === 'painel' && !isGuide ? ' active' : ''}" type="button" role="tab" aria-selected="${id === 'painel' && !isGuide}" data-tab="${id}">${icon(glyph)}<span>${label}</span>${id === "mapa" || id === "conform" ? '<span class="relife-activity-count" data-activity-count hidden></span>' : ""}</button>`).join('');

  document.querySelector('#app').innerHTML = `
    <div class="app-frame">
      <aside class="sidebar" aria-label="Sidebar">
        <a class="brand" href="/" aria-label="RELIFE, go to homepage"><span class="brand-mark">${icon('plus')}</span><span>RELIFE<small>connect to find</small></span></a>
        <button class="mobile-menu-toggle" type="button" aria-controls="sidebar-content" aria-expanded="false">Menu</button>
        <div class="sidebar-content" id="sidebar-content">
          <nav class="intro-nav" aria-label="Introduction"><a href="#intro" class="intro-nav-link" data-tab="intro"><span class="add-icon">${icon('file')}</span><span>How it works</span></a><button class="intro-nav-link" type="button" data-open-chat aria-controls="chat-sidebar-body"><span class="add-icon">${icon('chat')}</span><span>Chat</span></button></nav>
          <nav class="intro-nav" aria-label="Activity">
            <button class="intro-nav-link" type="button" data-notifications title="See activity in Map, Match and Supply"><span class="add-icon">${icon('file')}</span><span>Notifications</span><span class="relife-activity-count" data-activity-count hidden></span></button>
            <button class="intro-nav-link" type="button" data-tour title="Try the main ReLife workflows"><span class="add-icon">${icon('grid')}</span><span>Guided tour</span></button>
          </nav>
          <div data-match-sidebar-stats hidden></div>
          <div data-graph-sidebar hidden></div>
          <div class="section-label"><span>ADD</span><span class="label-line"></span></div>
          <div class="add-list">
            <button class="add-button" type="button" title="Register a person or load demonstration data" data-action="Field data"><span class="add-icon">${icon('file')}</span><span>Field data</span>${icon('plus', 'add-plus')}</button>
            <button class="add-button" type="button" title="Create and track supply requests" data-action="Supply" aria-expanded="false" aria-controls="supply-dialog"><span class="add-icon">${icon('package')}</span><span>Supply</span>${icon('plus', 'add-plus')}</button>
          </div>
        </div>
        <div class="profile-wrap">
          <div class="profile-menu" id="profile-menu" hidden><span class="menu-label">PROFILE MENU</span><button class="profile-menu-action" type="button" data-action="Operator">${icon('person')}<span>Manage Operators</span>${icon('arrow', 'menu-arrow')}</button><a href="#ontology" data-tab="ontology">${icon('graph')}<span>Project Ontology<small>Graph schema</small></span>${icon('arrow', 'menu-arrow')}</a><a href="${root}/style-guide/">${icon('palette')}<span>Style guide<small>Visual identity</small></span>${icon('arrow', 'menu-arrow')}</a></div>
          <button class="profile" type="button" aria-expanded="false" aria-controls="profile-menu"><span class="avatar"><img src="${root}/images/community-18_aline.png" alt=""></span><span class="profile-copy"><strong>Aline Martins</strong><small>Rescue worker</small></span>${icon('chevron', 'profile-chevron')}</button>
        </div>
      </aside>
      <main class="main-area">
        <nav class="navigation" aria-label="Workspaces"><div class="tabs" role="tablist" aria-label="Views">${tabMarkup}</div><button class="export-button" type="button" data-tab="export" aria-label="Export data" title="Export data">${icon('export')}</button></nav>
        <section class="workspace" id="workspace" aria-live="polite"></section>
      </main>
    </div><div class="toast" role="status" aria-live="polite" hidden></div>`;

  const workspace = document.querySelector('#workspace');
  const exportButton = document.querySelector('.export-button');
  const ontologyLink = document.querySelector('[data-tab="ontology"]');
  const sidebar = document.querySelector('.sidebar');
  const sidebarContent = document.querySelector('#sidebar-content');
  const mobileMenuToggle = document.querySelector('.mobile-menu-toggle');
  function closeMobileMenu() {
    sidebar.classList.remove('is-menu-open');
    mobileMenuToggle.setAttribute('aria-expanded', 'false');
  }
  mobileMenuToggle.addEventListener('click', () => {
    const opening = mobileMenuToggle.getAttribute('aria-expanded') !== 'true';
    sidebar.classList.toggle('is-menu-open', opening);
    mobileMenuToggle.setAttribute('aria-expanded', String(opening));
  });
  sidebarContent.addEventListener('click', event => {
    if (event.target.closest('a, button')) closeMobileMenu();
  });
  document.querySelector('[data-open-chat]').addEventListener('click', () => {
    document.querySelector('[data-tab="intro"]').removeAttribute('data-intro-selected');
    const toggle = document.querySelector('.chat-sidebar__toggle');
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
  });
  const mainArea = document.querySelector('.main-area');
  const dashboard = `<div data-dashboard-demo></div>
    <details class="dashboard-operational">
      <summary>Assisted people and operational overview</summary>
      <div data-people-dashboard></div>
    </details>`;
  let disposeDashboard;
  function mountDashboard() {
    workspace.innerHTML = dashboard;
    disposeDashboard = window.RelifeDashboardDemo.mount(workspace.querySelector('[data-dashboard-demo]'));
    const operational = workspace.querySelector('.dashboard-operational');
    operational.addEventListener('toggle', () => {
      if (!operational.open || operational.dataset.loaded) return;
      operational.dataset.loaded = 'true';
      window.RelifePeople.mount(operational.querySelector('[data-people-dashboard]'));
    });
  }
  const guide = `
    <div class="guide-header"><div><span class="eyebrow">VISUAL IDENTITY · RELIFE</span><h1>Style guide</h1><p>A clear and welcoming language to connect information and people.</p></div><a class="back-link" href="${root}/">${icon('back')} Return to dashboard</a></div>
    <div class="guide-grid"><section class="guide-section palette-section"><div class="guide-section-heading"><span>01</span><div><h2>Color palette</h2><p>Inspired by the provided visual reference.</p></div></div><div class="swatches"><div><span style="background:#0797a3"></span><strong>Turquoise</strong><small>#0797A3 · Primary</small></div><div><span style="background:#d6eff0"></span><strong>Aqua</strong><small>#D6EFF0 · Secondary</small></div><div><span style="background:#eff7f7"></span><strong>Mist</strong><small>#EFF7F7 · Background</small></div><div><span style="background:#253342"></span><strong>Graphite</strong><small>#253342 · Text</small></div><div><span style="background:#f3a39c"></span><strong>Coral</strong><small>#F3A39C · Accent</small></div><div><span style="background:#ffb15c"></span><strong>Amber</strong><small>#FFB15C · Accent</small></div></div></section>
    <section class="guide-section typography-section"><div class="guide-section-heading"><span>02</span><div><h2>Typography</h2><p>Sans serif, light and readable.</p></div></div><div class="type-sample"><span>Aa</span><div><strong>Segoe UI</strong><small>System font, with local sans-serif alternatives.</small></div></div><div class="type-scale"><div><span>H1 · 30 / 1.2</span><strong class="sample-h1">Main heading</strong></div><div><span>H2 · 22 / 1.3</span><strong class="sample-h2">Section heading</strong></div><div><span>Body · 14 / 1.7</span><p>Clear, easy-to-read supporting text.</p></div><div><span>Caption · 11 / 1.4</span><small>ADDITIONAL INFORMATION</small></div></div></section>
    <section class="guide-section components-section"><div class="guide-section-heading"><span>03</span><div><h2>Elements</h2><p>Soft shapes and subtle hierarchy.</p></div></div><div class="component-row"><button class="sample-primary" type="button" data-action="Example button">Primary action ${icon('arrow')}</button><span class="sample-secondary">Secondary action</span><span class="sample-chip"><span></span> Indicator</span></div><p class="guide-note">Rounded corners, soft borders, and generous spacing keep the interface light and organized.</p></section></div>`;

  const introLink = document.querySelector('[data-tab="intro"]');
  introLink.addEventListener('click', () => introLink.setAttribute('data-intro-selected', ''));
  const conformView = (caseId, demo, searchId) => {
    const params = new URLSearchParams({embed:'1'});
    const version = demo || caseId ? 85 : 86;
    if (caseId) params.set('case', caseId);
    if (searchId) params.set('search', searchId);
    return `<iframe class="conform-frame" ${version === 86 ? 'data-operational-match' : ''} src="${root}/conform-demo/index_v${version}.html?${params}#conform" title="Match evidence review workspace"></iframe>`;
  };
  if (isGuide) workspace.innerHTML = guide;
  if (!isGuide) {
    workspace.classList.add('dashboard-workspace');
    mainArea.classList.add('dashboard-mode');
    if (!location.hash) mountDashboard();
  }
  if (isGuide) workspace.classList.add('guide-workspace');

  const profile = document.querySelector('.profile');
  const menu = document.querySelector('#profile-menu');
  function closeMenu() { menu.hidden = true; profile.setAttribute('aria-expanded', 'false'); }
  ontologyLink.addEventListener('click', () => {
    closeMenu();
    introLink.removeAttribute('data-intro-selected');
    if (location.hash === '#ontology') renderLocation();
  });
  profile.addEventListener('click', () => { const opening = menu.hidden; menu.hidden = !opening; profile.setAttribute('aria-expanded', String(opening)); });
  document.addEventListener('click', event => {
    if (!event.target.closest('.profile-wrap')) closeMenu();
    if (!sidebar.contains(event.target) && mobileMenuToggle.getAttribute('aria-expanded') === 'true') closeMobileMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!menu.hidden) { closeMenu(); profile.focus(); }
    if (mobileMenuToggle.getAttribute('aria-expanded') === 'true') {
      closeMobileMenu();
      mobileMenuToggle.focus();
    }
  });
  let toastTimer;
  function notify(message) { const toast = document.querySelector('.toast'); toast.textContent = message; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 4500); }
  const supplyDialog = document.createElement('dialog');
  const supplyButton = document.querySelector('[data-action="Supply"]');
  supplyDialog.id = 'supply-dialog';
  supplyDialog.className = 'supply-dialog';
  supplyDialog.setAttribute('aria-labelledby', 'supply-title');
  supplyDialog.innerHTML = `
    <div class="supply-dialog-content">
      <header class="supply-dialog-header"><div><span class="assistant-eyebrow">RELIFE · OPERAÇÃO</span><h2 id="supply-title">Supplies</h2><p>Solicite suprimentos e acompanhe os pedidos por localidade.</p></div><button type="button" data-supply-close aria-label="Fechar">×</button></header>
      <form class="supply-form" data-supply-form>
        <label>Item<input name="item" maxlength="100" required placeholder="Ex.: água potável"></label>
        <div class="supply-form-row"><label>Quantidade<input name="quantity" type="number" min="0.01" step="any" required placeholder="0"></label>
          <label>Unidade<select name="unit" required><option value="un">unidade</option><option value="kg">kg</option><option value="L">litro (L)</option><option value="caixa">caixa</option><option value="kit">kit</option><option value="pacote">pacote</option></select></label></div>
        <label>Localidade<select name="location_id" required><option value="">Selecione um local</option></select></label>
        <p class="supply-feedback" data-supply-error role="alert" hidden></p>
        <button class="supply-submit" type="submit">Registrar pedido</button>
      </form>
      <section class="supply-inventory" aria-labelledby="supply-inventory-title"><div class="supply-inventory-heading"><h3 id="supply-inventory-title">Pedidos por localidade</h3><span data-supply-status aria-live="polite">Carregando…</span></div><p class="supply-empty" data-supply-empty hidden>Nenhum item registrado ainda.</p><div class="relife-supply-table" data-supply-list></div></section>
    </div>`;
  document.body.append(supplyDialog);
  let supplyItems = [];
  function renderSupplyItems() {
    const list = supplyDialog.querySelector('[data-supply-list]');
    const empty = supplyDialog.querySelector('[data-supply-empty]');
    list.replaceChildren();
    empty.hidden = supplyItems.length > 0;
    const table = document.createElement('table');
    table.innerHTML = '<thead><tr><th>Item</th><th>Quantidade</th><th>Tipo</th><th>Map</th></tr></thead>';
    const byLocation = new Map();
    for (const item of supplyItems) {
      if (!byLocation.has(item.location)) byLocation.set(item.location, []);
      byLocation.get(item.location).push(item);
    }
    for (const [location, items] of [...byLocation].sort(([a],[b]) => a.localeCompare(b, 'pt-BR'))) {
      const group = table.createTBody();
      const header = document.createElement('th');
      header.scope = 'rowgroup';
      header.colSpan = 4;
      header.textContent = location;
      group.insertRow().append(header);
      for (const item of items) {
        const row = group.insertRow();
        row.dataset.supplyId = item.id;
        row.tabIndex = -1;
        for (const value of [item.item, `${item.quantity} ${item.unit}`, item.requested ? 'Pedido' : 'Estoque']) row.insertCell().textContent = value;
        const cell = row.insertCell();
        if (item.location_id) {
          const link = document.createElement('a');
          link.href = '#mapa?'+new URLSearchParams({item:item.id}).toString();
          link.textContent = 'Abrir no Mapa';
          link.addEventListener('click', () => supplyDialog.close());
          cell.append(link);
        }
      }
    }
    list.append(table);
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
  async function openSupplyDialog(itemId) {
    if (!supplyDialog.open) supplyDialog.showModal();
    supplyButton.setAttribute('aria-expanded', 'true');
    supplyDialog.querySelector('[data-supply-error]').hidden = true;
    try {
      await loadSupplyItems();
      if (itemId) supplyDialog.querySelector(`[data-supply-id="${itemId}"]`)?.focus();
      const response = await fetch('/api/locations', {cache:'no-store'});
      if (!response.ok) throw new Error('Locations unavailable');
      const locations = await response.json();
      const list = supplyDialog.querySelector('[name="location_id"]');
      list.replaceChildren(new Option('Selecione um local com coordenadas', ''));
      for (const location of locations.filter(item => Number.isFinite(item.latitude) && Number.isFinite(item.longitude))) {
        const option = new Option(location.description, location.id);
        option.setAttribute('data-i18n-skip', '');
        list.add(option);
      }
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
    body.location = form.elements.location_id.selectedOptions[0].text;
    body.requested = true;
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
      window.dispatchEvent(new Event("relife:supply-changed"));
    } catch (error) {
      feedback.textContent = 'Não foi possível registrar o item. Verifique a conexão e tente novamente.';
      feedback.hidden = false;
      console.error('Falha ao registrar suprimento:', error);
    } finally {
      submit.disabled = false;
    }
  });
  supplyDialog.addEventListener('close', () => { supplyButton.setAttribute('aria-expanded', 'false'); supplyButton.focus(); });
  window.addEventListener('relife:activity-changed', () => {
    if (supplyDialog.open) void loadSupplyItems().catch(() => {});
  });
  document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
    if (button.closest('.add-list')) introLink.removeAttribute('data-intro-selected');
    if (button.dataset.action === 'Field data') window.open('/import', '_blank', 'noopener');
    else if (button.dataset.action === 'Supply') openSupplyDialog();
    else if (button.dataset.action === 'Operator') { closeMenu(); window.RelifeOperators.open(button); }
    else if (button.dataset.action === 'Location') {
      const openLocationForm = () => document.querySelector('[data-open-location]')?.click();
      if (location.hash !== '#painel') {
        location.hash = 'painel';
        setTimeout(openLocationForm, 0);
      } else openLocationForm();
    }
    else notify(`${button.dataset.action}: functionality is not implemented yet.`);
  }));
  window.addEventListener('message', event => {
    const frame = workspace.querySelector('iframe[data-operational-match]');
    if (event.origin !== location.origin || !frame || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'relife.match.searchOpened') {
      window.RelifeInteraction.markRead(`match:${event.data.searchId}`);
      return;
    }
    if (event.data?.type !== 'relife.match.metrics') return;
    const sidebar = sidebarContent.querySelector('[data-match-sidebar-stats]');
    const heading = document.createElement('h2');
    heading.textContent = 'STATS';
    sidebar.replaceChildren(heading);
    if (!event.data.metrics) {
      const status = document.createElement('p');
      status.textContent = 'Operational metrics unavailable.';
      sidebar.append(status);
      return;
    }
    for (const [label, value] of [['Missing Persons', event.data.metrics.missing],
                                  ['People Located', event.data.metrics.located]]) {
      if (!Number.isInteger(value)) continue;
      const metric = document.createElement('p');
      metric.textContent = `${label} · ${value}`;
      sidebar.append(metric);
    }
  });
  function selectTab(id, caseId, demo, itemId, personCode, locationId) {
    const selected = tabs.find(tab => tab[0] === id);
    if (!selected && !['intro', 'export', 'ontology'].includes(id)) return;
    if (isGuide) { window.location.href = `${root}/#${id}`; return; }
    disposeDashboard?.();
    disposeDashboard = undefined;
    window.RelifeStats.unmount();
    window.RelifeGraph.unmount();
    window.RelifeMap.unmount();
    window.RelifeExport.unmount();
    window.RelifeOntology.unmount();
    const matchStats = sidebarContent.querySelector('[data-match-sidebar-stats]');
    matchStats.hidden = id !== 'conform';
    matchStats.replaceChildren();
    if (id === 'conform' && (caseId || demo)) window.RelifeStats.mount(matchStats);
    workspace.classList.toggle('dashboard-workspace', id === 'painel');
    mainArea.classList.toggle('dashboard-mode', id === 'painel');
    document.querySelectorAll('.tab').forEach(tab => { const active = tab.dataset.tab === id; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); });
    if (id === 'export') exportButton.setAttribute('aria-current', 'page');
    else exportButton.removeAttribute('aria-current');
    if (id === 'ontology') ontologyLink.setAttribute('aria-current', 'page');
    else ontologyLink.removeAttribute('aria-current');
    if (id === 'intro') introLink.setAttribute('aria-current', 'page');
    else { introLink.removeAttribute('aria-current'); introLink.removeAttribute('data-intro-selected'); }
    if (id === 'intro') workspace.innerHTML = window.renderRelifeIntro(introLanguage);
    else if (id === 'painel') mountDashboard();
    else if (id === 'conform') workspace.innerHTML = conformView(caseId, demo, itemId);
    else workspace.innerHTML = '';
    if (id === 'dados') window.RelifeTable.mount(workspace);
    if (id === 'grafo') window.RelifeGraph.mount(workspace, sidebarContent.querySelector('[data-graph-sidebar]'), personCode, locationId);
    if (id === 'mapa') window.RelifeMap.mount(workspace, itemId);
    if (id === 'export') window.RelifeExport.mount(workspace);
    if (id === 'ontology') window.RelifeOntology.mount(workspace);
    workspace.scrollTop = 0;
  }
  function renderLocation() {
    const [id, search] = location.hash.slice(1).split('?');
    const params = new URLSearchParams(search);
    const requestedCase = params.get('case');
    const candidate = params.get('item');
    const itemId = /^[0-9a-f-]{36}$/i.test(candidate ?? '') ? candidate : null;
    if (id === 'supply') {
      if (!workspace.firstElementChild) selectTab('painel');
      void openSupplyDialog(itemId);
      return;
    }
    const locationId = params.get('location_id');
    selectTab(id || 'painel', /^RL-\d{4}$/.test(requestedCase ?? '') ? requestedCase : null, params.get('demo') === '1', itemId, params.get('person_code'), /^[0-9a-f-]{36}$/i.test(locationId ?? '') ? locationId : null);
  }
  document.querySelectorAll('.tab, .export-button').forEach(tab => tab.addEventListener('click', () => {
    const unreadSearch = tab.dataset.tab === 'conform' ? window.RelifeInteraction.unread('match')[0] : null;
    const hash = '#' + tab.dataset.tab + (unreadSearch ? '?' + new URLSearchParams({item:unreadSearch.target}) : '');
    if (location.hash === hash) renderLocation();
    else location.hash = hash;
  }));
  window.addEventListener('hashchange', renderLocation);
  workspace.addEventListener('click', event => {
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
  if (!isGuide && location.hash) renderLocation();
  if (!isGuide) window.RelifeInteraction.mount();
})();
