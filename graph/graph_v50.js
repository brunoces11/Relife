(() => {
  'use strict';

  let root = null, instance = null, controller = null, generation = 0;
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
  let donutId = null;

  function unmount() {
    generation++;
    controller?.abort();
    controller = null;
    if (instance) instance.destroy();
    instance = null;
    root = null;
    donutId = null;
  }

  function mount(container) {
    unmount();
    root = container;
    root.innerHTML = `<section class="relife-graph">
      <span class="sr-only" data-graph-status role="status"></span><p data-graph-limit></p>
      <div class="graph-stage"><div data-graph-canvas class="graph-canvas" aria-label="Grafo de pessoas, registros e locais"></div>
      <div class="graph-popup" data-graph-popup role="dialog" aria-label="Detalhe da fatia" hidden><button class="graph-popup-close" type="button" data-popup-close aria-label="Fechar">×</button><h2 data-popup-title></h2><p data-popup-value></p></div></div>
      <details><summary hidden>Selecionar elemento pela lista</summary><div data-graph-list class="graph-list"></div></details>
      </section>`;
    root.querySelector('[data-popup-close]').addEventListener('click', closePopup);
    root.addEventListener('keydown', event => { if (event.key === 'Escape') closePopup(); });
    load();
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

  async function load() {
    if (!root) return;
    const current = root, token = ++generation;
    controller?.abort();
    controller = new AbortController();
    if (instance) instance.destroy();
    instance = null;
    current.querySelector('[data-graph-canvas]').replaceChildren();
    current.querySelector('[data-graph-list]').replaceChildren();
    closePopup();
    donutId = null;
    current.querySelector('[data-graph-limit]').textContent = '';
    const status = current.querySelector('[data-graph-status]');
    const contextElement = current.querySelector('.relife-graph');
    let contextData = {type: 'graph', source: '/api/graph', authenticity: 'unknown', loading: true};
    contextElement.setAttribute('data-chat-context', 'graph');
    contextElement.relifeChatContext = () => contextData;
    status.className = 'sr-only';
    status.textContent = 'Carregando grafo…';
    try {
      const response = await fetch('/api/graph', {signal: controller.signal, cache: 'no-store'});
      if (!response.ok) throw new Error('graph unavailable');
      const data = await response.json();
      if (root !== current || token !== generation) return;
      contextData = {...contextData, loading: false, nodes: data.nodes, edges: data.edges,
        truncated: Boolean(data.truncated), limits: data.limits, rendered: false,
        scope: 'Loaded graph projection; exact membership in the panned/zoomed viewport is unknown.'};
      if (data.truncated) current.querySelector('[data-graph-limit]').textContent = `Visualização limitada: há dados que não estão sendo exibidos. Limites: ${data.limits.records_or_people} linhas de registros/pessoas, ${data.limits.nodes} nós e ${data.limits.edges} relações.`;
      if (!data.nodes.length) { status.className = ''; status.textContent = 'Nenhum cadastro encontrado.'; return; }
      if (!window.G6 || typeof window.G6.Graph !== 'function') throw new Error('library unavailable');

      // Business types live inside data: G6 reserves the top-level type for its shapes.
      donutId = data.nodes.find(item => item.type === 'person')?.id ?? null;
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
        layout: {type: 'd3-force', animation: true, alphaDecay: 0.08, link: {distance: edge => edge.source.id === donutId || edge.target.id === donutId ? 140 : 85, strength: edge => edge.source.id === donutId || edge.target.id === donutId ? 0.7 : 0.3}, manyBody: {strength: node => node.id === donutId ? -650 : -260}, collide: {radius: 55}, x: {strength: node => node.id === donutId ? 0.8 : 0.03}, y: {strength: node => node.id === donutId ? 0.8 : 0.03}},
        behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element-force'],
        node: {
          style: {
            size: item => item.id === donutId ? 54 : 30,
            fill: item => item.id === donutId ? '#fff' : item.data.type === 'operator' ? '#e49743' : item.data.type === 'record' ? '#4f8a70' : item.data.type === 'location' ? '#c65d55' : item.data.type === 'action' ? '#617f96' : item.data.type === 'decision' ? '#a45f9a' : '#336d99',
            labelText: item => item.data.label || '',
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
      contextData.rendered = true;

      const list = current.querySelector('[data-graph-list]');
      for (const item of [...data.nodes, ...data.edges]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${types[item.type] || item.type}: ${item.label || `${item.source} → ${item.target}`}`;
        button.addEventListener('click', () => select(item));
        list.append(button);
      }
      status.textContent = `${data.nodes.length} nó(s) e ${data.edges.length} relação(ões). Clique nas fatias do donut para ver dados da pessoa.`;
    } catch (error) {
      if (root !== current || token !== generation || error.name === 'AbortError') return;
      contextData = {...contextData, loading: false, rendered: false, error: 'graph_unavailable'};
      if (instance) instance.destroy();
      instance = null;
      status.className = '';
      status.textContent = 'Não foi possível carregar o grafo. Confira a conexão e tente novamente.';
    }
  }

  window.addEventListener('focus', () => { if (root?.isConnected) load(); });
  window.RelifeGraph = {mount, unmount};
})();
