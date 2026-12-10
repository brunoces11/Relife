(() => {
  'use strict';

  let root = null, sidebar = null, instance = null, controller = null, queryController = null, generation = 0, queryGeneration = 0;
  const types = {
    person: 'Pessoa', operator: 'Operador', record: 'Relato', location: 'Local',
    action: 'Ação', decision: 'Decisão',
    REGISTERED: 'Cadastrou', AUTHORED: 'Registrou relato', HAS_RECORD: 'Possui relato',
    AT_LOCATION: 'No local', CORRECTS: 'Corrige relato', CONCERNS: 'Refere-se a',
    RECORDED: 'Registrada por', PERFORMED: 'Realizada por', ACCOMPANIED: 'Acompanhada por',
    FROM_LOCATION: 'Origem', TO_LOCATION: 'Destino previsto', DESCRIBED_IN: 'Descrita no relato',
    ENDS_CARE_FOR: 'Encerra atendimento', ENDS_INTAKE_FOR: 'Encerra acolhimento',
    RESTORES_HOUSING_FROM: 'Restabelece moradia', DISCHARGES_FROM: 'Registra alta',
    CONFIRMS_ARRIVAL_FOR: 'Confirma chegada', CLOSES_SEARCH_FOR: 'Encerra busca',
    HAS_DECISION: 'Tem decisão', DECIDED: 'Decidida por',
  };
  const slices = [
    {name: 'Referência', color: '#336d99'},
    {name: 'Código', color: '#e49743'},
    {name: 'Revisão', color: '#a45f9a'},
  ];
  let donutId = null, resizeObserver = null;

  function destroyGraph() {
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (instance) instance.destroy();
    instance = null;
  }

  function unmount() {
    generation++;
    controller?.abort();
    controller = null;
    queryController?.abort();
    queryController = null;
    queryGeneration++;
    destroyGraph();
    root?.querySelector('[data-graph-query-dialog]')?.remove();
    if (sidebar) {
      sidebar.replaceChildren();
      sidebar.hidden = true;
    }
    sidebar = null;
    root = null;
    donutId = null;
  }

  function mount(container, sidebarContainer, personCode, locationId) {
    unmount();
    root = container;
    sidebar = sidebarContainer;
    sidebar.hidden = false;
    sidebar.innerHTML = `
      <section class="graph-query-panel" aria-labelledby="graph-query-title">
        <div class="graph-query-heading"><div><h2 id="graph-query-title">Cypher queries</h2></div></div>
        <form data-graph-query-form>
          <label class="graph-query-select-label">Suggested question<select data-graph-query-select disabled><option value="">Full graph</option></select></label>
          <div data-graph-query-parameters class="graph-query-parameters"></div>
          <button type="submit" data-graph-query-run disabled>Run local query</button>
        </form>
        <p data-graph-query-status role="status" aria-live="polite"></p>
        <div class="graph-query-actions">
          <button type="button" data-graph-query-open="cypher" hidden>Show Cypher</button>
          <button type="button" data-graph-query-open="results" hidden>View results</button>
        </div>
      </section>`;
    root.innerHTML = `<section class="relife-graph">
      <span class="sr-only" data-graph-status role="status"></span><p data-graph-limit></p>
      <div class="graph-stage"><div data-graph-canvas class="graph-canvas" aria-label="Grafo de pessoas, registros e locais"></div>
      <div class="graph-popup" data-graph-popup role="dialog" aria-label="Detalhe da fatia" hidden><button class="graph-popup-close" type="button" data-popup-close aria-label="Fechar">×</button><h2 data-popup-title></h2><p data-popup-value></p></div></div>
      <details><summary hidden>Selecionar elemento pela lista</summary><div data-graph-list class="graph-list"></div></details>
      </section>
      <dialog class="graph-query-dialog" data-graph-query-dialog aria-labelledby="graph-query-dialog-title">
        <header>
          <h2 id="graph-query-dialog-title"></h2>
          <form method="dialog"><button type="submit" autofocus>Close</button></form>
        </header>
        <pre data-graph-query-view="cypher" tabindex="0"><code data-graph-query-cypher></code></pre>
        <div data-graph-query-view="results" data-graph-query-results></div>
      </dialog>`;
    const filters = document.createElement('fieldset');
    filters.className = 'relife-graph-filters';
    filters.innerHTML = '<legend>Show in graph</legend>' +
      [['person','People'],['operator','Operators'],['location','Locations'],['record','Reports'],['action','Actions'],['decision','Decisions']]
        .map(([type, label]) => `<label><input type="checkbox" value="${type}" checked>${label}</label>`).join('') +
      '<label><input type="checkbox" data-hide-labels>Hide labels</label>';
    sidebar.querySelector('.graph-query-panel').append(filters);
    filters.addEventListener('change', () => {
      const snapshot = container.relifeFilterGraph;
      if (root === container && snapshot) void renderGraph(container, snapshot.data, generation, snapshot.filtered);
    });
    const dialog = root.querySelector('[data-graph-query-dialog]');
    sidebar.querySelector('.graph-query-actions').addEventListener('click', event => {
      const view = event.target.dataset.graphQueryOpen;
      if (!view) return;
      dialog.querySelector('h2').textContent = event.target.textContent;
      for (const panel of dialog.querySelectorAll('[data-graph-query-view]')) {
        panel.hidden = panel.dataset.graphQueryView !== view;
      }
      dialog.showModal();
    });
    root.querySelector('[data-popup-close]').addEventListener('click', closePopup);
    root.firstElementChild.addEventListener('keydown', event => { if (event.key === 'Escape') closePopup(); });
    sidebar.querySelector('[data-graph-query-form]').addEventListener('submit', event => {
      event.preventDefault();
      runQuery(event.currentTarget);
    });
    controller = new AbortController();
    const context = root.querySelector('.relife-graph');
    root.relifeGraphContextData = {type: 'graph', authenticity: 'local'};
    context.setAttribute('data-chat-context', 'graph');
    context.relifeChatContext = () => container.relifeGraphContextData;
    void loadQueryCatalog(root, generation, personCode, locationId);
  }

  function closePopup() {
    if (root) root.querySelector('[data-graph-popup]').hidden = true;
  }

  function showSlice(item, index) {
    if (!root || !slices[index]) return;
    const slice = slices[index];
    const value = item.details?.[slice.name];
    root.querySelector('[data-popup-title]').textContent = slice.name;
    root.querySelector('[data-popup-value]').textContent = value == null || value === '' ? 'Não informado' : String(value);
    root.querySelector('[data-graph-popup]').hidden = false;
  }

  function updateQueryControls(catalog) {
    const select = sidebar.querySelector('[data-graph-query-select]');
    const selected = catalog.find(item => item.id === select.value);
    const parameters = sidebar.querySelector('[data-graph-query-parameters]');
    const results = root.querySelector('[data-graph-query-results]');
    parameters.replaceChildren();
    results.replaceChildren();
    sidebar.querySelector('[data-graph-query-open="results"]').hidden = true;
    sidebar.querySelector('[data-graph-query-status]').textContent = '';
    sidebar.querySelector('[data-graph-query-open="cypher"]').hidden = !selected;
    root.querySelector('[data-graph-query-cypher]').textContent = selected?.cypher || '';
    for (const parameter of selected?.parameters || []) {
      const label = document.createElement('label');
      label.textContent = parameter.label;
      const input = document.createElement('input');
      input.name = parameter.name;
      input.maxLength = 100;
      input.required = Boolean(parameter.required);
      label.append(input);
      parameters.append(label);
    }
    sidebar.querySelector('[data-graph-query-run]').disabled = !selected;
  }

  function renderQueryRows(rows) {
    const results = root.querySelector('[data-graph-query-results]');
    results.replaceChildren();
    sidebar.querySelector('[data-graph-query-open="results"]').hidden = false;
    if (!rows.length) {
      results.textContent = 'No matching records.';
      return;
    }
    const columns = [...new Set(rows.flatMap(Object.keys))];
    const wrapper = document.createElement('div');
    wrapper.className = 'graph-query-table-wrap';
    wrapper.tabIndex = 0;
    const table = document.createElement('table');
    const head = document.createElement('thead');
    const header = document.createElement('tr');
    for (const column of columns) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = column;
      header.append(cell);
    }
    head.append(header);
    const body = document.createElement('tbody');
    for (const row of rows) {
      const line = document.createElement('tr');
      for (const column of columns) {
        const cell = document.createElement('td');
          const value = row[column];
        cell.textContent = value == null ? 'Not informed' : String(value);
        line.append(cell);
      }
      body.append(line);
    }
    table.append(head, body);
    wrapper.append(table);
    results.append(wrapper);
  }

  async function loadQueryCatalog(current, token, personCode, locationId) {
    try {
      const response = await fetch('/api/graph/queries', {signal: controller.signal, cache: 'no-store'});
      if (!response.ok) throw new Error('query catalog unavailable');
      const catalog = await response.json();
      if (root !== current || token !== generation) return;
      const select = sidebar.querySelector('[data-graph-query-select]');
      select.disabled = false;
      for (const item of catalog) {
        const option = document.createElement('option');
        option.value = item.id;
        option.textContent = item.question;
        select.append(option);
      }
      select.addEventListener('change', () => {
        queryGeneration++;
        queryController?.abort();
        queryController = null;
        updateQueryControls(catalog);
        const selected = catalog.find(item => item.id === select.value);
        const form = select.form;
        if (!selected) void loadFullGraph();
        else if (selected.parameters.some(parameter => parameter.required)) {
          clearGraph(current, 'Fill in the required inputs and run the query.');
        } else void runQuery(form);
      });
      updateQueryControls(catalog);
      current.relifeGraphQueries = catalog;
      if (locationId) {
        await loadLocationGraph(locationId);
      } else if (/^[A-Z]{5}-\d{3,}$/.test(personCode ?? '') && catalog.some(item => item.id === 'person-timeline')) {
        select.value = 'person-timeline';
        updateQueryControls(catalog);
        select.form.elements.person_code.value = personCode;
        void runQuery(select.form);
      } else void loadFullGraph();
    } catch (error) {
      if (root !== current || token !== generation || error.name === 'AbortError') return;
      sidebar.querySelector('[data-graph-query-status]').textContent =
        'The local question list is unavailable. Check the backend connection and try again.';
    }
  }

  async function runQuery(form) {
    if (!root || !form.reportValidity()) return;
    const current = root, token = generation;
    const query = current.relifeGraphQueries?.find(item =>
      item.id === sidebar.querySelector('[data-graph-query-select]').value);
    if (!query) return;
    const requestGeneration = ++queryGeneration;
    const parameters = Object.fromEntries(new FormData(form).entries());
    const status = sidebar.querySelector('[data-graph-query-status]');
    status.textContent = 'Running locally against the graph…';
    sidebar.querySelector('[data-graph-query-run]').disabled = true;
    const results = root.querySelector('[data-graph-query-results]');
    results.replaceChildren();
    sidebar.querySelector('[data-graph-query-open="results"]').hidden = true;
    clearGraph(current, 'Running the selected query…');
    current.relifeGraphContextData.source = '/api/graph/queries';
    queryController?.abort();
    queryController = new AbortController();
    try {
      const response = await fetch(`/api/graph/queries/${encodeURIComponent(query.id)}`, {
        method: 'POST', cache: 'no-store', signal: queryController.signal,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({parameters}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`query failed (${response.status})`);
      if (root !== current || token !== generation || requestGeneration !== queryGeneration) return;
      renderQueryRows(result.rows);
      status.textContent = `${result.answer}${result.truncated ? ' The result is limited to 50 rows.' : ''}`;
      if (!result.rows.length) {
        clearGraph(current, 'This query returned no matching records; no graph was drawn.');
      } else if (!result.graph?.nodes?.length) {
        clearGraph(current, 'This aggregate query returned a value but no individual nodes to draw.');
      } else {
        await renderGraph(current, result.graph, token, true);
      }
    } catch (error) {
      if (root !== current || token !== generation || requestGeneration !== queryGeneration || error.name === 'AbortError') return;
      status.textContent = 'The local query could not be completed. Check the inputs and backend, then retry.';
      clearGraph(current, 'No graph is shown because the query could not be completed.');
    } finally {
      if (root === current && token === generation && requestGeneration === queryGeneration) {
        sidebar.querySelector('[data-graph-query-run]').disabled = false;
      }
    }
  }

  function clearGraph(current, message) {
    current.relifeFilterGraph = null;
    destroyGraph();
    current.querySelector('[data-graph-canvas]').replaceChildren();
    current.querySelector('[data-graph-list]').replaceChildren();
    closePopup();
    donutId = null;
    current.querySelector('[data-graph-limit]').textContent = '';
    const status = current.querySelector('[data-graph-status]');
    status.className = '';
    status.textContent = message;
    const contextData = current.relifeGraphContextData;
    if (contextData) {
      Object.assign(contextData, {
        nodes: [], edges: [], loading: false, rendered: false,
        truncated: false, limits: null, selectedId: null,
        scope: message,
      });
    }
  }

  async function renderGraph(current, data, token, filtered) {
    const status = current.querySelector('[data-graph-status]');
    const contextData = current.relifeGraphContextData;
    current.relifeFilterGraph = {data, filtered};
    const included = new Set([...sidebar.querySelectorAll('.relife-graph-filters input[value]:checked')].map(input => input.value));
    const excluded = new Set([...sidebar.querySelectorAll('.relife-graph-filters input[value]:not(:checked)')].map(input => input.value));
    const visible = data.nodes.filter(node => included.has(node.type) || !excluded.has(node.type));
    const visibleIds = new Set(visible.map(node => node.id));
    data = {...data, nodes:visible, edges:data.edges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target))};
    const hideLabels = sidebar.querySelector('[data-hide-labels]').checked;
    destroyGraph();
    current.querySelector('[data-graph-canvas]').replaceChildren();
    current.querySelector('[data-graph-list]').replaceChildren();
    closePopup();
    donutId = null;
    current.querySelector('[data-graph-limit]').textContent = '';
    contextData.nodes = data.nodes;
    contextData.edges = data.edges;
    contextData.truncated = Boolean(data.truncated);
    contextData.limits = data.limits;
    contextData.rendered = false;
    contextData.scope = filtered
      ? 'Nodes and direct links returned by the selected local query.'
      : 'Operational graph projection without a Cypher filter.';
    status.className = 'sr-only';
    if (data.truncated) {
      current.querySelector('[data-graph-limit]').textContent =
        `The graph view is limited. Limits: ${data.limits.records_or_people} people/reports, ${data.limits.nodes} nodes, and ${data.limits.edges} relationships.`;
    }
    if (!data.nodes.length) {
      status.className = '';
      status.textContent = 'No nodes match the visual filters.';
      return;
    }
    if (!window.G6 || typeof window.G6.Graph !== 'function') throw new Error('library unavailable');

    // Business types live inside data: G6 reserves the top-level type for its shapes.
    donutId = data.nodes.find(item => item.type === 'person')?.id ?? null;
    const focusId = data.focusId || donutId;
    const nodes = data.nodes.map(item => ({
      id: item.id,
      type: item.id === donutId ? 'donut' : item.type === 'operator' ? 'hexagon' : item.type === 'record' || item.type === 'decision' ? 'rect' : item.type === 'location' || item.type === 'action' ? 'diamond' : 'circle',
      data: item,
      ...(item.id === donutId ? {style: {size: 54, innerR: '48%', donuts: slices.map(slice => ({value: 1, color: slice.color}))}} : {}),
    }));
    const edges = data.edges.map(item => ({id: item.id, source: item.source, target: item.target, data: item}));
    const items = new Map([...data.nodes, ...data.edges].map(item => [item.id, item]));
    const graph = new window.G6.Graph({
      container: current.querySelector('[data-graph-canvas]'),
      data: {nodes, edges},
      autoResize: true,
      autoFit: 'view',
      padding: 30,
      zoomRange: [0.1, 3],
      animation: false,
      layout: {type: 'd3-force', animation: true, alphaDecay: 0.08, link: {distance: edge => edge.source.id === focusId || edge.target.id === focusId ? 140 : 85, strength: edge => edge.source.id === focusId || edge.target.id === focusId ? 0.7 : 0.3}, manyBody: {strength: node => node.id === focusId ? -650 : -260}, collide: {radius: 55}, x: {strength: node => node.id === focusId ? 0.8 : 0.03}, y: {strength: node => node.id === focusId ? 0.8 : 0.03}},
      behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element-force'],
      node: {
        style: {
          size: item => item.id === donutId ? 54 : 30,
          fill: item => item.id === donutId ? '#fff' : item.data.type === 'operator' ? '#e49743' : item.data.type === 'record' ? '#4f8a70' : item.data.type === 'location' ? '#c65d55' : item.data.type === 'action' ? '#617f96' : item.data.type === 'decision' ? '#a45f9a' : '#336d99',
          labelText: item => hideLabels ? '' : item.data.label || '',
          labelPlacement: 'bottom',
          labelFontSize: 10,
          labelMaxWidth: 135,
          labelTextOverflow: 'ellipsis',
        },
        state: {selected: {stroke: '#253342', lineWidth: 3}},
      },
      edge: {
        style: {stroke: '#a9b9c5', lineWidth: 2, endArrow: true},
        state: {selected: {stroke: '#253342', lineWidth: 3}},
      },
    });
    instance = graph;
    let selectedId = null;
    let selection = Promise.resolve();
    function select(item) {
      if (instance !== graph || root !== current || token !== generation) return;
      closePopup();
      selection = selection.then(async () => {
        if (instance !== graph || root !== current || token !== generation) return;
        const states = {};
        if (selectedId !== null && selectedId !== item.id) states[selectedId] = [];
        states[item.id] = ['selected'];
        await graph.setElementState(states, false);
        selectedId = item.id;
        contextData.selectedId = selectedId;
      }).catch(() => {
        // A refresh or unmount may destroy the graph during an async update.
      });
    }
    const onElementClick = event => {
      const item = items.get(event.target.id);
      if (!item) return;
      select(item);
      const match = item.id === donutId && /(?:^|\s)round([0-2])(?:\s|$)/.exec(event.originalTarget?.className || '');
      if (match) showSlice(item, Number(match[1]));
      else closePopup();
    };
    graph.on('node:click', onElementClick);
    graph.on('edge:click', onElementClick);
    await graph.render();
    if (root !== current || token !== generation || instance !== graph) return;
    if (data.focusId && data.nodes.some(node => node.id === data.focusId)) {
      await graph.focusElement(data.focusId, false);
      select(items.get(data.focusId));
    }
    contextData.rendered = true;
    const canvas = current.querySelector('[data-graph-canvas]');
    resizeObserver = new ResizeObserver(() => {
      if (instance === graph && canvas.clientWidth && canvas.clientHeight) graph.resize();
    });
    resizeObserver.observe(canvas);

    const list = current.querySelector('[data-graph-list]');
    for (const item of [...data.nodes, ...data.edges]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${types[item.type] || item.type}: ${item.label || `${item.source} → ${item.target}`}`;
      button.addEventListener('click', () => select(item));
      list.append(button);
    }
    status.textContent = `${data.nodes.length} node(s) and ${data.edges.length} direct relationship(s).`;
  }

  async function loadLocationGraph(locationId) {
    const current = root, token = generation, requestGeneration = ++queryGeneration;
    queryController?.abort();
    queryController = new AbortController();
    clearGraph(current, 'Carregando conexões diretas do local…');
    current.relifeGraphContextData.source = '/api/graph/location';
    try {
      const response = await fetch(`/api/graph/location/${encodeURIComponent(locationId)}`, {signal: queryController.signal, cache: 'no-store'});
      if (!response.ok) throw new Error('location graph unavailable');
      const data = await response.json();
      if (root !== current || token !== generation || requestGeneration !== queryGeneration) return;
      data.focusId = locationId;
      await renderGraph(current, data, token, true);
    } catch (error) {
      if (root === current && token === generation && requestGeneration === queryGeneration && error.name !== 'AbortError') clearGraph(current, 'Não foi possível carregar as conexões diretas do local.');
    }
  }

  async function loadFullGraph() {
    const current = root, token = generation, requestGeneration = ++queryGeneration;
    queryController?.abort();
    queryController = new AbortController();
    clearGraph(current, 'Loading the full graph…');
    current.relifeGraphContextData.source = '/api/graph';
    const isCurrent = () => root === current && token === generation && requestGeneration === queryGeneration;
    try {
      const response = await fetch('/api/graph', {signal: queryController.signal, cache: 'no-store'});
      if (!response.ok) throw new Error('graph unavailable');
      const data = await response.json();
      if (!isCurrent()) return;
      if (data.nodes.length) await renderGraph(current, data, token, false);
      else clearGraph(current, 'No operational records found.');
    } catch (error) {
      if (isCurrent() && error.name !== 'AbortError') {
        clearGraph(current, 'The full graph is unavailable. Check the backend connection.');
      }
    }
  }

  window.addEventListener('focus', () => {
    if (root?.isConnected && !sidebar.querySelector('[data-graph-query-select]').value && !root.relifeFilterGraph?.data?.focusId) void loadFullGraph();
  });
  window.RelifeGraph = {mount, unmount};
})();
