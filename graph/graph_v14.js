(() => {
  'use strict';

  let root = null, instance = null, controller = null, generation = 0;
  const types = {person: 'Pessoa', record: 'Registro', location: 'Local', HAS_RECORD: 'Possui registro', AT_LOCATION: 'No local', CORRECTS: 'Corrige registro'};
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
    root.innerHTML = `<section class="relife-graph"><h1>Graph</h1>
      <p>Demonstração pública: use somente dados fictícios. Cadastros podem ser consultados e alterados por visitantes.</p>
      <p>Os locais representam relatos, não a localização atual confirmada.</p>
      <button type="button" data-graph-refresh>Atualizar grafo</button>
      <p data-graph-status role="status"></p><p data-graph-limit></p>
      <div class="graph-stage"><div data-graph-canvas class="graph-canvas" aria-label="Grafo de pessoas, registros e locais"></div>
      <div class="graph-popup" data-graph-popup role="dialog" aria-label="Detalhe da fatia" hidden><button class="graph-popup-close" type="button" data-popup-close aria-label="Fechar">×</button><h2 data-popup-title></h2><p data-popup-value></p></div></div>
      <details><summary>Selecionar elemento pela lista</summary><div data-graph-list class="graph-list"></div></details>
      <section data-graph-detail class="graph-detail" aria-live="polite">Selecione uma pessoa, registro, local ou relação para ver detalhes.</section></section>`;
    root.querySelector('[data-graph-refresh]').addEventListener('click', load);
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

  function showDetails(data) {
    if (!root) return;
    const target = root.querySelector('[data-graph-detail]');
    target.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = types[data.type] || data.type;
    target.append(heading);
    const values = data.source ? {'Origem': data.source, 'Destino': data.target} : {'Identificador': data.id, ...data.details};
    for (const [name, value] of Object.entries(values)) {
      const paragraph = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = `${name}: `;
      paragraph.append(strong, document.createTextNode(value == null ? 'não informado' : typeof value === 'object' ? JSON.stringify(value) : String(value)));
      target.append(paragraph);
    }
    if (data.id === donutId) {
      const controls = document.createElement('div');
      controls.className = 'graph-slices';
      controls.setAttribute('aria-label', 'Dados do donut');
      slices.forEach((slice, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = slice.name;
        button.addEventListener('click', () => showSlice(data, index));
        controls.append(button);
      });
      target.append(controls);
    }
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
    current.querySelector('[data-graph-detail]').textContent = 'Selecione uma pessoa, registro, local ou relação para ver detalhes.';
    closePopup();
    donutId = null;
    current.querySelector('[data-graph-limit]').textContent = '';
    const status = current.querySelector('[data-graph-status]');
    status.textContent = 'Carregando grafo…';
    try {
      const response = await fetch('/api/graph', {signal: controller.signal, cache: 'no-store'});
      if (!response.ok) throw new Error('graph unavailable');
      const data = await response.json();
      if (root !== current || token !== generation) return;
      if (data.truncated) current.querySelector('[data-graph-limit]').textContent = `Visualização limitada: há dados que não estão sendo exibidos. Limites: ${data.limits.records_or_people} linhas de registros/pessoas, ${data.limits.nodes} nós e ${data.limits.edges} relações.`;
      if (!data.nodes.length) { status.textContent = 'Nenhum cadastro encontrado.'; return; }
      if (!window.G6 || typeof window.G6.Graph !== 'function') throw new Error('library unavailable');

      // Business types live inside data: G6 reserves the top-level type for its shapes.
      donutId = data.nodes.find(item => item.type === 'person')?.id ?? null;
      const nodes = data.nodes.map(item => ({
        id: item.id,
        type: item.id === donutId ? 'donut' : item.type === 'record' ? 'rect' : item.type === 'location' ? 'diamond' : 'circle',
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
        layout: {type: 'd3-force', link: {distance: 150}, manyBody: {strength: -200}, collide: {radius: 80}},
        behaviors: ['drag-canvas', 'zoom-canvas', 'drag-element'],
        node: {
          style: {
            size: item => item.id === donutId ? 54 : 30,
            fill: item => item.id === donutId ? '#fff' : item.data.type === 'record' ? '#4f8a70' : item.data.type === 'location' ? '#c65d55' : '#336d99',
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
        showDetails(item);
        selection = selection.then(async () => {
          if (instance !== graph || root !== current || token !== generation) return;
          const states = {};
          if (selectedId !== null && selectedId !== item.id) states[selectedId] = [];
          states[item.id] = ['selected'];
          await graph.setElementState(states, false);
          selectedId = item.id;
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
      if (instance) instance.destroy();
      instance = null;
      status.textContent = 'Não foi possível carregar o grafo. Confira a conexão e tente novamente.';
    }
  }

  window.addEventListener('focus', () => { if (root?.isConnected) load(); });
  window.RelifeGraph = {mount, unmount};
})();
