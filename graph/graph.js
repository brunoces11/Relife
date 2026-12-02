(() => {
  'use strict';
  let root = null, instance = null, controller = null, generation = 0;
  const types = {person: 'Pessoa', record: 'Registro', location: 'Local', HAS_RECORD: 'Possui registro', AT_LOCATION: 'No local', CORRECTS: 'Corrige registro'};

  function unmount() {
    generation++;
    controller?.abort();
    controller = null;
    if (instance) instance.destroy();
    instance = null;
    root = null;
  }

  function mount(container) {
    unmount();
    root = container;
    root.innerHTML = `<section class="relife-graph"><h1>Graph</h1>
      <p>Demonstração pública: use somente dados fictícios. Cadastros podem ser consultados e alterados por visitantes.</p>
      <p>Os locais representam relatos, não a localização atual confirmada.</p>
      <button type="button" data-graph-refresh>Atualizar grafo</button>
      <p data-graph-status role="status"></p><p data-graph-limit></p>
      <div data-graph-canvas class="graph-canvas" aria-label="Grafo de pessoas, registros e locais"></div>
      <details><summary>Selecionar elemento pela lista</summary><div data-graph-list class="graph-list"></div></details>
      <section data-graph-detail class="graph-detail" aria-live="polite">Selecione uma pessoa, registro, local ou relação para ver detalhes.</section></section>`;
    root.querySelector('[data-graph-refresh]').addEventListener('click', load);
    load();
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
      if (typeof cytoscape !== 'function') throw new Error('library unavailable');
      const elements = [...data.nodes, ...data.edges].map(item => ({data: item}));
      instance = cytoscape({container: current.querySelector('[data-graph-canvas]'), elements,
        style: [
          {selector: 'node', style: {'label': 'data(label)', 'text-wrap': 'ellipsis', 'text-max-width': '135px', 'font-size': 10, 'text-valign': 'bottom', 'text-margin-y': 6, 'background-color': '#336d99', 'width': 30, 'height': 30}},
          {selector: 'node[type = "record"]', style: {'background-color': '#4f8a70', 'shape': 'round-rectangle'}},
          {selector: 'node[type = "location"]', style: {'background-color': '#c65d55', 'shape': 'diamond'}},
          {selector: 'edge', style: {'width': 2, 'line-color': '#a9b9c5', 'target-arrow-color': '#a9b9c5', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier'}},
          {selector: ':selected', style: {'border-width': 3, 'border-color': '#253342', 'line-color': '#253342', 'target-arrow-color': '#253342'}}
        ], layout: {name: 'cose', animate: false, padding: 30}, maxZoom: 3, minZoom: 0.1});
      instance.on('tap', 'node, edge', event => showDetails(event.target.data()));
      const list = current.querySelector('[data-graph-list]');
      for (const item of [...data.nodes, ...data.edges]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${types[item.type]}: ${item.label || `${item.source} → ${item.target}`}`;
        button.addEventListener('click', () => { instance?.elements().unselect(); instance?.getElementById(item.id).select(); showDetails(item); });
        list.append(button);
      }
      status.textContent = `${data.nodes.length} nó(s) e ${data.edges.length} relação(ões). Azul: pessoa; verde: registro; vermelho: local.`;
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
