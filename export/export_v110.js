(() => {
  // Tela de exportação somente visual: nenhuma ação gera arquivos ou envia dados.
  const datasets = [
    {id: 'persons', label: 'Persons', note: 'Code, reference, identification state and characteristics', count: 'persons'},
    {id: 'records', label: 'Records', note: 'Field reports linked to a person, with source and attachments', count: null},
    {id: 'actions', label: 'Actions', note: 'Structured operational events (sighted, rescued, care started…)', count: null},
    {id: 'decisions', label: 'Decisions', note: 'Reviews that confirm or reject an action', count: null},
    {id: 'locations', label: 'Locations', note: 'Reusable assistance locations and coordinates', count: 'locations'},
    {id: 'operators', label: 'Operators', note: 'Field operators who registered actions and records', count: 'operators'}
  ];
  const formats = [
    {id: 'csv', label: 'CSV', note: 'One file per dataset, for spreadsheets'},
    {id: 'json', label: 'JSON', note: 'Nested objects with their relations'},
    {id: 'cypher', label: 'Cypher dump', note: 'CREATE statements to rebuild the graph'},
    {id: 'graphml', label: 'GraphML', note: 'Nodes and edges for graph tools'}
  ];
  const situations = [
    ['CARE', 'In care'], ['INTA', 'In intake'], ['HOME', 'Homeless'], ['MISS', 'Missing'],
    ['DISC', 'Discharged'], ['DECE', 'Deceased'], ['UNID', 'Unidentified']
  ];
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
  const badge = '<span class="export-demo-badge">Demo — not implemented</span>';
  let controller = null;

  async function readJson(url, signal) {
    const response = await fetch(url, {cache: 'no-store', signal});
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.json();
  }

  const presets = [
    {id: 'people', label: 'People list', note: 'Code, reference and current situation of each person', format: 'CSV', count: 'persons'},
    {id: 'report', label: 'Operation report', note: 'People per situation and per assistance location', format: 'CSV', count: null},
    {id: 'backup', label: 'Full backup', note: 'Every dataset with its relations, ready to restore', format: 'JSON', count: null}
  ];

  function markup() {
    return `<div class="relife-export">
      <header class="export-header">
        <div><span class="eyebrow">DATA · EXPORT</span><h1>Export data</h1><p>Pick what you need and export. The file is generated on this device.</p></div>
        ${badge}
      </header>
      <form class="export-form" data-export-form>
        <section class="export-quick" aria-labelledby="export-quick-title">
          <h2 id="export-quick-title" class="sr-only">Quick export</h2>
          <div class="export-presets" role="radiogroup" aria-label="What to export">${presets.map((item, index) => `
            <label class="export-preset"><input type="radio" name="preset" value="${item.id}"${index === 0 ? ' checked' : ''}>
              <span class="export-preset-format">${item.format}</span>
              <strong>${item.label}</strong><small>${item.note}</small>
              ${item.count ? `<span class="export-preset-count"><b data-export-count="${item.count}">…</b> people</span>` : ''}</label>`).join('')}
          </div>
          <div class="export-quick-row">
            <label class="export-period">Period<select name="period"><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="all" selected>All time</option></select></label>
            <p class="export-privacy-line"><span aria-hidden="true">!</span> Contains sensitive personal data. Exported only to this device, never sent to external services.</p>
            <button type="submit" class="export-primary" disabled>Export</button>
          </div>
        </section>
        <details class="export-advanced">
          <summary><span><strong>Advanced export</strong><small>Choose datasets, graph formats (Cypher, GraphML) and detailed filters</small></span></summary>
          <div class="export-advanced-body">
            <div class="export-notices">
              <p class="export-notice export-notice--privacy"><strong>Sensitive personal data.</strong> Exports may include names, health conditions and locations of people in vulnerable situations. Share only with authorized teams.</p>
              <p class="export-notice export-notice--local"><strong>Local export only.</strong> Files are written from the local Relate database. Nothing is sent to external services.</p>
            </div>
            <fieldset class="export-section">
              <legend><span>01</span> Datasets</legend>
              <div class="export-datasets">${datasets.map(item => `
                <label class="export-option"><input type="checkbox" name="dataset" value="${item.id}" checked disabled>
                  <span class="export-option-copy"><strong>${item.label}</strong><small>${item.note}</small></span>
                  <span class="export-count" data-export-count="${item.count ?? ''}" title="${item.count ? 'Current count' : 'Count not available in this demo'}">${item.count ? '…' : '—'}</span></label>`).join('')}
              </div>
            </fieldset>
            <fieldset class="export-section">
              <legend><span>02</span> Format</legend>
              <div class="export-formats">${formats.map((item, index) => `
                <label class="export-option export-option--format"><input type="radio" name="format" value="${item.id}"${index === 0 ? ' checked' : ''} disabled>
                  <span class="export-option-copy"><strong>${item.label}</strong><small>${item.note}</small></span></label>`).join('')}
              </div>
            </fieldset>
            <fieldset class="export-section">
              <legend><span>03</span> Filters</legend>
              <div class="export-filters">
                <label>From<input type="date" name="from" disabled></label>
                <label>To<input type="date" name="to" disabled></label>
                <label>Location<select name="location" disabled data-export-locations><option value="">All locations</option></select></label>
              </div>
              <div class="export-situations" role="group" aria-label="Situation">${situations.map(([code, label]) => `
                <label class="export-chip"><input type="checkbox" name="situation" value="${code}" checked disabled><span><b>${code}</b> ${label}<em data-export-situation="${code}"></em></span></label>`).join('')}
              </div>
            </fieldset>
            <footer class="export-actions">
              <button type="button" class="export-secondary" disabled>Preview</button>
              <button type="button" class="export-primary" disabled>Export selection</button>
            </footer>
          </div>
        </details>
      </form>
    </div>`;
  }

  function setCount(scope, key, value) {
    for (const element of scope.querySelectorAll(`[data-export-count="${key}"]`)) {
      element.textContent = Number.isFinite(value) ? value.toLocaleString((window.RelifeI18n?.locale || 'pt-BR')) : '—';
      if (!Number.isFinite(value)) element.title = 'Count unavailable';
    }
  }

  async function loadCounts(scope, signal) {
    const [summary, operators, locations] = await Promise.allSettled([
      readJson('/api/dashboard/situations', signal),
      readJson('/api/operators', signal),
      readJson('/api/locations', signal)
    ]);
    if (signal.aborted || !scope.isConnected) return;
    setCount(scope, 'persons', summary.status === 'fulfilled' ? summary.value?.people : NaN);
    setCount(scope, 'operators', operators.status === 'fulfilled' && Array.isArray(operators.value) ? operators.value.length : NaN);
    setCount(scope, 'locations', locations.status === 'fulfilled' && Array.isArray(locations.value) ? locations.value.length : NaN);
    if (summary.status === 'fulfilled') {
      for (const [code, states] of Object.entries(summary.value?.counts ?? {})) {
        const total = Object.values(states ?? {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
        const element = scope.querySelector(`[data-export-situation="${CSS.escape(code)}"]`);
        if (element && total) element.textContent = total.toLocaleString((window.RelifeI18n?.locale || 'pt-BR'));
      }
    }
    if (locations.status === 'fulfilled' && Array.isArray(locations.value)) {
      const select = scope.querySelector('[data-export-locations]');
      select.insertAdjacentHTML('beforeend', locations.value.slice(0, 200).map(item => {
        const name = item?.name ?? item?.label ?? item?.description;
        return name ? `<option>${escape(name)}</option>` : '';
      }).join(''));
    }
  }

  function mount(workspace) {
    unmount();
    workspace.innerHTML = markup();
    const scope = workspace.querySelector('.relife-export');
    scope.querySelector('[data-export-form]').addEventListener('submit', event => event.preventDefault());
    controller = new AbortController();
    loadCounts(scope, controller.signal).catch(error => {
      if (error?.name !== 'AbortError') console.error('Falha ao carregar contagens da exportação:', error);
    });
  }

  function unmount() {
    controller?.abort();
    controller = null;
  }

  window.RelifeExport = {mount, unmount};
})();
