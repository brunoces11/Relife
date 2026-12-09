(() => {
  // Mapa mental da ontologia do grafo: SVG próprio, layout radial fixo.
  // Fonte: CONCEITO_RELIFE.TXT (seção 7) e backend/repository.py + backend/contracts.py.
  const nodes = [
    {id: 'person', label: 'Person', ring: 0, x: 500, y: 320, r: 58, tone: 'person',
      summary: 'Assisted person',
      description: 'The person the operation is about: missing, found, rescued, injured, sheltered, in care or deceased. The record gathers code, name or description, estimated age, characteristics, photos, situations and history with sources.',
      properties: ['code — fixed, e.g. MARAX-001 (operator code + sequence)', 'initial — name, age, up to 3 characteristics, description', 'current_age', 'identification — name, when, source, operator', 'age_history · corrections · revision'],
      example: 'MARAX-001 — unidentified woman, about 30, red jacket, registered by operator MARAX.'},
    {id: 'operator', label: 'Operator', ring: 1, x: 205, y: 320, r: 44, tone: 'operator',
      summary: 'Field operator',
      description: 'Someone working in the operation: doctor, nurse, firefighter or volunteer. Whoever records an action and whoever performs it can be different people.',
      properties: ['code — 5 letters, e.g. MARAX', 'declared_name', 'role · location', 'email · phone (optional)'],
      example: 'MARAX — Maria, volunteer, at Central School.'},
    {id: 'action', label: 'Action', ring: 1, x: 500, y: 105, r: 44, tone: 'action',
      summary: 'Something done or observed',
      description: 'A structured event about a person: sighted, rescued, care started, transferred, discharged, death reported… Each action keeps when it happened, when it was received, where and the source.',
      properties: ['type — MISSING_REPORTED, SIGHTED, RESCUED, CARE_STARTED, TRANSFERRED, ARRIVED, DISCHARGED…', 'occurred_at · received_at · time_precision', 'source', 'recorded_by · performed_by · accompanied_by', 'location · origin · destination'],
      example: 'RESCUED — MARAX-001 rescued by firefighter João at Central School.'},
    {id: 'location', label: 'Location', ring: 1, x: 795, y: 320, r: 44, tone: 'location',
      summary: 'Place in the operation',
      description: 'Tent, hospital, shelter, school, rescue area or other relevant point. Catalog locations are reused: picking an existing one never creates a duplicate. A destination does not prove arrival.',
      properties: ['description', 'kind — tent, aid_post, hospital, shelter, school, residence, rescue_area, other', 'operational_role — care, intake, shelter, rescue…', 'latitude · longitude (optional)', 'is_catalog'],
      example: 'Tent B2 — aid post, care role.'},
    {id: 'record', label: 'Record', ring: 1, x: 500, y: 520, r: 44, tone: 'record',
      summary: 'Field report',
      description: 'Free text sent from the field. It preserves context and origin, but a report alone does not prove that an action happened — it is never parsed into situations.',
      properties: ['content', 'occurred_at · received_at · time_precision', 'location · location_context', 'source', 'corrects_record_id · revision'],
      example: '"Woman with red jacket seen near the school gate around 14h."'},
    {id: 'decision', label: 'ActionDecision', ring: 2, x: 790, y: 95, r: 36, tone: 'secondary',
      summary: 'Review of an action',
      description: 'A revisable decision that confirms, contests or retracts an action. New decisions supersede older ones without deleting them. Only confirmed closing actions close a situation.',
      properties: ['status — confirmed, contested, retracted', 'reason', 'source', 'operator_id · decided_at', 'revision'],
      example: 'Confirmed by nurse Carla: "Patient seen at Tent B2 by the team."'},
    {id: 'situation', label: 'Situation', ring: 2, x: 210, y: 95, r: 36, tone: 'derived', derived: true,
      summary: 'Derived — not stored as a node',
      description: 'A deterministic projection of structured actions and identification. Situations are independent dimensions: a person can be UNID, CARE and HOME at the same time.',
      properties: ['CARE — in care', 'INTA — in intake', 'HOME — homeless', 'UNID — name not identified', 'MISS — missing, active search', 'DISC — discharged from a care', 'DECE — death reported', 'state — reported, confirmed, contested'],
      example: 'CARE_STARTED (reported) → MARAX-001 shows CARE; a confirmed CARE_ENDED closes it.'},
    {id: 'submission', label: 'Submission', ring: 2, x: 215, y: 560, r: 36, tone: 'secondary',
      summary: 'One upload from the field',
      description: 'The package sent from the field capture page. It groups the report and its attachments, with idempotency so that a retry never duplicates data.',
      properties: ['operator_id · person_id · record_id', 'received_at', 'status — pending, completed, failed'],
      example: 'Submission from MARAX with 1 report and 2 photos.'},
    {id: 'attachment', label: 'Attachment', ring: 2, x: 785, y: 560, r: 36, tone: 'secondary',
      summary: 'Photo or file',
      description: 'A file received with a submission and stored locally, verified by its SHA-256 hash.',
      properties: ['original_name · content_type · size', 'sha256', 'status — pending, completed, failed'],
      example: 'photo-gate.jpg, 1.2 MB, linked to MARAX-001.'}
  ];

  // Arestas desenhadas no mapa. bend > 0 curva a aresta; loop desenha um laço no próprio nó.
  const edges = [
    {from: 'operator', to: 'person', label: 'REGISTERED'},
    {from: 'action', to: 'person', label: 'CONCERNS'},
    {from: 'person', to: 'record', label: 'HAS_RECORD'},
    {from: 'operator', to: 'action', label: 'PERFORMED · ACCOMPANIED'},
    {from: 'operator', to: 'record', label: 'AUTHORED'},
    {from: 'action', to: 'location', label: 'AT_LOCATION'},
    {from: 'record', to: 'location', label: 'AT_LOCATION'},
    {from: 'action', to: 'record', label: 'DESCRIBED_IN', bend: 150},
    {from: 'action', to: 'decision', label: 'HAS_DECISION'},
    {from: 'situation', to: 'action', label: 'derived from', derived: true},
    {from: 'submission', to: 'record', label: 'CONTAINS'},
    {from: 'record', to: 'attachment', label: 'HAS_ATTACHMENT'},
    {from: 'action', to: 'action', label: 'CONFIRMS_ARRIVAL_FOR …', loop: true}
  ];

  // Lista completa de relações por nó (inclui as que não são desenhadas, para não poluir o mapa).
  const relations = {
    person: ['Operator —REGISTERED→ Person', 'Action —CONCERNS→ Person', 'Person —HAS_RECORD→ Record', 'Person —HAS_ATTACHMENT→ Attachment', 'Person —HAS_REVISION→ PersonRevision', 'Situation (derived) is projected on Person'],
    operator: ['Operator —REGISTERED→ Person', 'Operator —RECORDED→ Action', 'Operator —PERFORMED→ Action', 'Operator —ACCOMPANIED→ Action', 'Operator —AUTHORED→ Record', 'Operator —DECIDED→ ActionDecision'],
    action: ['Action —CONCERNS→ Person', 'Operator —RECORDED / PERFORMED / ACCOMPANIED→ Action', 'Action —AT_LOCATION / FROM_LOCATION / TO_LOCATION→ Location', 'Action —DESCRIBED_IN→ Record', 'Action —HAS_DECISION→ ActionDecision', 'Action —CONFIRMS_ARRIVAL_FOR / ENDS_CARE_FOR / ENDS_INTAKE_FOR / DISCHARGES_FROM / RESTORES_HOUSING_FROM / CLOSES_SEARCH_FOR→ Action'],
    location: ['Action —AT_LOCATION→ Location', 'Action —FROM_LOCATION→ Location (transfer origin)', 'Action —TO_LOCATION→ Location (planned destination)', 'Record —AT_LOCATION→ Location'],
    record: ['Person —HAS_RECORD→ Record', 'Operator —AUTHORED→ Record', 'Submission —CONTAINS→ Record', 'Action —DESCRIBED_IN→ Record', 'Record —AT_LOCATION→ Location', 'Record —HAS_ATTACHMENT→ Attachment', 'Record —CORRECTS→ Record'],
    decision: ['Action —HAS_DECISION→ ActionDecision', 'Operator —DECIDED→ ActionDecision', 'ActionDecision —SUPERSEDES→ ActionDecision'],
    situation: ['Derived from Action (type + decisions)', 'Derived from Person identification (UNID)', 'Never created from free text in a Record'],
    submission: ['Submission —CONTAINS→ Record', 'Submission —CONTAINS→ Attachment'],
    attachment: ['Submission —CONTAINS→ Attachment', 'Record —HAS_ATTACHMENT→ Attachment', 'Person —HAS_ATTACHMENT→ Attachment']
  };

  const byId = Object.fromEntries(nodes.map(node => [node.id, node]));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
  let cleanup = null;

  function edgeGeometry(edge) {
    const a = byId[edge.from], b = byId[edge.to];
    if (edge.loop) {
      const x = a.x + a.r * .55, y = a.y - a.r * .8;
      return {path: `M ${x - 22} ${y} C ${x - 40} ${y - 70}, ${x + 70} ${y - 60}, ${x + 30} ${y + 8}`, lx: x + 18, ly: y - 58};
    }
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    const ux = dx / length, uy = dy / length;
    if (edge.bend) {
      // Perpendicular (uy, -ux): curva para a direita do sentido da aresta. O ápice fica a `bend` px do meio.
      const px = uy, py = -ux, midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      const cx = midX + px * edge.bend * 2, cy = midY + py * edge.bend * 2;
      const toward = (node, gap) => {
        const distance = Math.hypot(cx - node.x, cy - node.y) || 1;
        return [node.x + (cx - node.x) / distance * gap, node.y + (cy - node.y) / distance * gap];
      };
      const [sx, sy] = toward(a, a.r), [ex, ey] = toward(b, b.r + 6);
      return {path: `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`, lx: midX + px * edge.bend, ly: midY + py * edge.bend};
    }
    const sx = a.x + ux * a.r, sy = a.y + uy * a.r, ex = b.x - ux * (b.r + 6), ey = b.y - uy * (b.r + 6);
    return {path: `M ${sx} ${sy} L ${ex} ${ey}`, lx: (sx + ex) / 2, ly: (sy + ey) / 2};
  }

  function svgMarkup() {
    const edgeMarkup = edges.map((edge, index) => {
      const {path, lx, ly} = edgeGeometry(edge);
      return `<g class="onto-edge${edge.derived ? ' is-derived' : ''}" data-from="${edge.from}" data-to="${edge.to}" data-edge="${index}">
        <path d="${path}" marker-end="url(#onto-arrow)"/>
        <text x="${lx}" y="${ly}" dy="3">${escape(edge.label)}</text></g>`;
    }).join('');
    const nodeMarkup = nodes.map(node => `<g class="onto-node onto-node--${node.tone}${node.derived ? ' is-derived' : ''}" data-node="${node.id}" tabindex="0" role="button" aria-label="${node.label}: ${escape(node.summary)}" transform="translate(${node.x} ${node.y})">
        <circle r="${node.r}"/>
        <text class="onto-node-label" dy="${node.ring === 2 ? 4 : 2}">${node.label === 'ActionDecision' ? '<tspan x="0" dy="-3">Action</tspan><tspan x="0" dy="14">Decision</tspan>' : node.label}</text>
        ${node.ring < 2 ? `<text class="onto-node-sub" dy="20">${node.ring === 0 ? 'center' : node.id === 'action' ? 'event' : node.id === 'record' ? 'report' : node.id === 'operator' ? 'who' : 'where'}</text>` : ''}
      </g>`).join('');
    return `<svg class="onto-svg" viewBox="0 0 1000 640" role="group" aria-label="Project ontology mind map">
      <defs><marker id="onto-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>
      <circle class="onto-ring" cx="500" cy="320" r="215"/><circle class="onto-ring onto-ring--outer" cx="500" cy="320" r="330"/>
      <g class="onto-edges">${edgeMarkup}</g><g class="onto-nodes">${nodeMarkup}</g></svg>`;
  }

  function panelMarkup(node) {
    return `<span class="onto-panel-tag onto-panel-tag--${node.tone}">${node.derived ? 'Derived' : node.ring === 0 ? 'Central node' : node.ring === 1 ? 'Primary node' : 'Support node'}</span>
      <h2 id="onto-panel-title">${node.label}</h2><p class="onto-panel-summary">${escape(node.summary)}</p>
      <p>${escape(node.description)}</p>
      <h3>Properties</h3><ul>${node.properties.map(item => `<li>${escape(item)}</li>`).join('')}</ul>
      <h3>Relationships</h3><ul class="onto-relations">${relations[node.id].map(item => `<li><code>${escape(item)}</code></li>`).join('')}</ul>
      <h3>Example</h3><p class="onto-example">${escape(node.example)}</p>`;
  }

  function mount(workspace) {
    unmount();
    workspace.innerHTML = `<div class="relife-ontology">
      <header class="onto-header"><div><span class="eyebrow">GRAPH · SCHEMA</span><h1>Project Ontology</h1>
        <p>How RELIFE connects people, operators, actions and places in a single graph. Click a domain node to see what it stores.</p></div>
        <ul class="onto-legend" aria-label="Legend"><li><span class="onto-dot"></span>Stored node</li><li><span class="onto-dot onto-dot--derived"></span>Derived (computed)</li><li><span class="onto-line"></span>Relationship</li></ul></header>
      <div class="onto-layout"><div class="onto-stage">${svgMarkup()}</div>
        <aside class="onto-panel" aria-live="polite" aria-labelledby="onto-panel-title" data-onto-panel></aside></div>
      <section class="onto-panel"><h2>Application data</h2>
        <p>The operational domain and application data share one Relate file. The backend scopes access to each group.</p>
        <dl>
          <dt>RelifeState</dt><dd>Operational schema version and revision.</dd>
          <dt>RelifeAppDataset · RelifeAppImport</dt><dd>Versioned demonstration definitions and applied school packages.</dd>
          <dt>DashboardDataset · DashboardExample</dt><dd>Synthetic dashboard examples.</dd>
          <dt>RelifeDemoCase · RelifeDemoRecord · RelifeDemoEvidence · RelifeDemoPlace · RelifeDemoPerson · RelifeDemoAction · RelifeDemoReview</dt>
          <dd>Synthetic Match and statistics. DEMO_* relationships connect demonstration entities.</dd>
        </dl></section></div>`;
    const scope = workspace.querySelector('.relife-ontology');
    const panel = scope.querySelector('[data-onto-panel]');
    const nodeElements = [...scope.querySelectorAll('.onto-node')];
    const edgeElements = [...scope.querySelectorAll('.onto-edge')];
    let selected = 'person';

    function highlight(id) {
      scope.classList.toggle('is-focusing', Boolean(id));
      const linked = new Set(id ? [id] : []);
      for (const edge of edgeElements) {
        const active = id && (edge.dataset.from === id || edge.dataset.to === id);
        edge.classList.toggle('is-active', Boolean(active));
        if (active) { linked.add(edge.dataset.from); linked.add(edge.dataset.to); }
      }
      for (const node of nodeElements) node.classList.toggle('is-active', linked.has(node.dataset.node));
    }
    function select(id) {
      selected = id;
      for (const node of nodeElements) {
        node.classList.toggle('is-selected', node.dataset.node === id);
        node.setAttribute('aria-pressed', String(node.dataset.node === id));
      }
      panel.innerHTML = panelMarkup(byId[id]);
    }
    for (const node of nodeElements) {
      node.addEventListener('mouseenter', () => highlight(node.dataset.node));
      node.addEventListener('mouseleave', () => highlight(null));
      node.addEventListener('focus', () => highlight(node.dataset.node));
      node.addEventListener('blur', () => highlight(null));
      node.addEventListener('click', () => select(node.dataset.node));
      node.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(node.dataset.node); }
      });
    }
    select(selected);
    cleanup = () => { cleanup = null; };
  }

  function unmount() { cleanup?.(); }

  window.RelifeOntology = {mount, unmount};
})();
