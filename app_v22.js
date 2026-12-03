(() => {
  const root = document.body.dataset.root;
  const isGuide = document.body.dataset.page === 'style-guide';
  const icons = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    person: '<circle cx="12" cy="8" r="3.2"/><path d="M5.5 19c.6-3 2.8-4.6 6.5-4.6s5.9 1.6 6.5 4.6"/>',
    pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
    file: '<path d="M6 3.5h8l4 4V20H6zM14 3.5V8h4M9 12h6M9 15.5h6"/>',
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
          <div class="section-label"><span>ADD</span><span class="label-line"></span></div>
          <div class="add-list">
            <button class="add-button" type="button" data-action="Professional"><span class="add-icon">${icon('person')}</span><span>Professional</span>${icon('plus', 'add-plus')}</button>
            <button class="add-button" type="button" data-action="Location"><span class="add-icon">${icon('pin')}</span><span>Location</span>${icon('plus', 'add-plus')}</button>
            <button class="add-button" type="button" data-action="Field data"><span class="add-icon">${icon('file')}</span><span>Field data</span>${icon('plus', 'add-plus')}</button>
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
        <form class="command-bar"><span class="command-spark">${icon('spark')}</span><label class="sr-only" for="command-input">Write a message</label><input id="command-input" type="text" placeholder="Write a message or describe what you are looking for..." autocomplete="off"><button type="submit" aria-label="Send message">${icon('arrow')}</button></form>
      </main>
    </div><div class="toast" role="status" aria-live="polite" hidden></div>`;

  const workspace = document.querySelector('#workspace');
  const dashboard = `
    <div class="welcome-card"><div class="welcome-illustration" aria-hidden="true"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><span class="orbit-center">${icon('person')}</span><span class="orbit-node node-one">${icon('pin')}</span><span class="orbit-node node-two">${icon('file')}</span><span class="orbit-dot dot-one"></span><span class="orbit-dot dot-two"></span></div><div class="welcome-copy"><span class="eyebrow">WELCOME TO RELIFE</span><h2>A connection starts<br>with a piece of information.</h2><p>Organize reports, locations, and people in one place to support the search for missing people.</p><span class="welcome-hint"><span></span> Start with the options on the side</span></div></div>
    <div class="steps"><div><span class="step-number">01</span><span><strong>Professional</strong><small>Identify who is contributing</small></span>${icon('person')}</div><div><span class="step-number">02</span><span><strong>Location</strong><small>Add context about the location</small></span>${icon('pin')}</div><div><span class="step-number">03</span><span><strong>Field data</strong><small>Gather information received</small></span>${icon('file')}</div></div>`;
  const guide = `
    <div class="guide-header"><div><span class="eyebrow">VISUAL IDENTITY · RELIFE</span><h1>Style guide</h1><p>A clear and welcoming language to connect information and people.</p></div><a class="back-link" href="${root}/">${icon('back')} Return to dashboard</a></div>
    <div class="guide-grid"><section class="guide-section palette-section"><div class="guide-section-heading"><span>01</span><div><h2>Color palette</h2><p>Inspired by the provided visual reference.</p></div></div><div class="swatches"><div><span style="background:#0797a3"></span><strong>Turquoise</strong><small>#0797A3 · Primary</small></div><div><span style="background:#d6eff0"></span><strong>Aqua</strong><small>#D6EFF0 · Secondary</small></div><div><span style="background:#eff7f7"></span><strong>Mist</strong><small>#EFF7F7 · Background</small></div><div><span style="background:#253342"></span><strong>Graphite</strong><small>#253342 · Text</small></div><div><span style="background:#f3a39c"></span><strong>Coral</strong><small>#F3A39C · Accent</small></div><div><span style="background:#ffb15c"></span><strong>Amber</strong><small>#FFB15C · Accent</small></div></div></section>
    <section class="guide-section typography-section"><div class="guide-section-heading"><span>02</span><div><h2>Typography</h2><p>Sans serif, light and readable.</p></div></div><div class="type-sample"><span>Aa</span><div><strong>Segoe UI</strong><small>System font, with local sans-serif alternatives.</small></div></div><div class="type-scale"><div><span>H1 · 30 / 1.2</span><strong class="sample-h1">Main heading</strong></div><div><span>H2 · 22 / 1.3</span><strong class="sample-h2">Section heading</strong></div><div><span>Body · 14 / 1.7</span><p>Clear, easy-to-read supporting text.</p></div><div><span>Caption · 11 / 1.4</span><small>ADDITIONAL INFORMATION</small></div></div></section>
    <section class="guide-section components-section"><div class="guide-section-heading"><span>03</span><div><h2>Elements</h2><p>Soft shapes and subtle hierarchy.</p></div></div><div class="component-row"><button class="sample-primary" type="button" data-action="Example button">Primary action ${icon('arrow')}</button><span class="sample-secondary">Secondary action</span><span class="sample-chip"><span></span> Indicator</span></div><p class="guide-note">Rounded corners, soft borders, and generous spacing keep the interface light and organized.</p></section></div>`;

  const conformView = `<iframe class="conform-frame" src="${root}/conform-demo/?embed=1#conform" title="Conform evidence review workspace"></iframe>`;
  const emptyView = (label, glyph) => `<div class="empty-view"><div class="empty-icon">${icon(glyph)}</div><span class="eyebrow">WORKSPACE</span><h1>${label}</h1><p>This area is part of the demonstration layout.<br>Its functionality has yet to be developed.</p><button type="button" class="text-button" data-go-home>${icon('back')} Return to dashboard</button></div>`;
  workspace.innerHTML = isGuide ? guide : dashboard;
  if (isGuide) workspace.classList.add('guide-workspace');

  const profile = document.querySelector('.profile');
  const menu = document.querySelector('#profile-menu');
  function closeMenu() { menu.hidden = true; profile.setAttribute('aria-expanded', 'false'); }
  profile.addEventListener('click', () => { const opening = menu.hidden; menu.hidden = !opening; profile.setAttribute('aria-expanded', String(opening)); });
  document.addEventListener('click', event => { if (!event.target.closest('.profile-wrap')) closeMenu(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { closeMenu(); profile.focus(); } });
  let toastTimer;
  function notify(message) { const toast = document.querySelector('.toast'); toast.textContent = message; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 4500); }
  document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.action === 'Field data') window.open('/import', '_blank', 'noopener');
    else notify(`${button.dataset.action}: functionality is not implemented yet.`);
  }));
  function selectTab(id) {
    const selected = tabs.find(tab => tab[0] === id);
    if (!selected) return;
    if (isGuide) { window.location.href = `${root}/#${id}`; return; }
    window.RelifeGraph.unmount();
    window.RelifeMap.unmount();
    document.querySelectorAll('.tab').forEach(tab => { const active = tab.dataset.tab === id; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); });
    workspace.innerHTML = id === 'painel' ? dashboard : id === 'conform' ? conformView : (id === 'dados' || id === 'grafo' || id === 'mapa') ? '' : emptyView(selected[1], selected[2]);
    if (id === 'dados') window.RelifeTable.mount(workspace);
    if (id === 'grafo') window.RelifeGraph.mount(workspace);
    if (id === 'mapa') window.RelifeMap.mount(workspace);
    workspace.scrollTop = 0;
  }
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));
  workspace.addEventListener('click', event => {
    if (event.target.closest('[data-go-home]')) selectTab('painel');
    const action = event.target.closest('[data-action]');
    if (action) notify(`${action.dataset.action}: functionality is not implemented yet.`);
  });
  document.querySelector('.command-bar').addEventListener('submit', event => { event.preventDefault(); notify('Sending messages is not implemented yet.'); });
  if (!isGuide && location.hash) selectTab(location.hash.slice(1));
})();
