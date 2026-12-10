(() => {
  // Ontologia do grafo RELIFE em SVG próprio, layout fixo.
  // Fontes: CONCEITO_RELIFE.TXT (seções 7 e 8), backend/contracts.py, backend/repository.py e backend/person_match.py.
  // A categoria de cada elemento é declarada explicitamente (campo `category`), nunca deduzida pela posição.
  const CATEGORY = {
    primary: 'Primary node',
    support: 'Support node',
    resource: 'Operational resource',
    derived: 'Derived · not stored'
  };

  // Estruturas de propriedades (não são nós do grafo).
  const SOURCE = [
    {name: 'supplied_by', opt: true}, {name: 'classification', opt: true}, {name: 'note', opt: true},
    {text: 'at least one of the three is required; a source does not confirm the content'}
  ];
  const AGE = [
    {name: 'informed', opt: true, note: 'exact age given'},
    {name: 'estimated_min', opt: true, note: 'lower bound of an estimated range'},
    {name: 'estimated_max', opt: true, note: 'upper bound of an estimated range'},
    {text: 'either informed, or both estimated_min and estimated_max (never both forms); 0–130'}
  ];
  const TIME_PRECISION = 'exact | approximate | unknown';

  const nodes = [
    {id: 'person', label: 'Person', category: 'primary', tone: 'person', x: 480, y: 420, r: 64, sub: 'assisted',
      summary: 'Assisted person',
      description: 'The person the operation is about: missing, found, rescued, injured, sheltered, in care or deceased. One record per person; a new report about the same person does not create a new code.',
      properties: [
        {name: 'id', note: 'UUID'},
        {name: 'code', note: 'operator code + sequence, e.g. ABCDE-001 (at least 3 digits); fixed'},
        {name: 'image_filename', opt: true, note: 'present in the code (contracts.py), not in the concept'},
        {name: 'operator_id', note: 'operator who registered the person'},
        {name: 'sequence', note: 'positive, per operator, never reused'},
        {name: 'initial', note: 'InitialPerson (structure)', children: [
          {name: 'name', opt: true},
          {name: 'characteristics', note: 'up to three; required when there is no name'},
          {name: 'age', note: 'Age (structure)', children: AGE},
          {name: 'description', opt: true},
          {name: 'ethnicity', opt: true, note: 'only when informed, never inferred'}
        ]},
        {name: 'current_age', note: 'Age (structure)'},
        {name: 'identification', opt: true, note: 'Identification (structure), only for a person first registered without name', children: [
          {name: 'name'}, {name: 'identified_at'}, {name: 'source', note: 'Source'}, {name: 'operator_id'}
        ]},
        {name: 'age_history', note: 'list of AgeChange: previous, current, changed_at, source, operator_id'},
        {name: 'corrections', note: 'list of PersonCorrection: field (name | description | ethnicity | characteristics | age), value, changed_at, source, operator_id'},
        {name: 'revision', note: 'optimistic concurrency; previous states kept as PersonRevision'}
      ],
      notes: [
        'Display name: name, I_name after identification, or NI_ + characteristics while unnamed.',
        'Conceptual rule: an operator and an assisted person may be the same human being. This is not represented in the persisted model yet; REGISTERED only means “registered by”, not identity.'
      ],
      example: ['Operator —REGISTERED→ Person', 'Action —CONCERNS→ Person', 'Person —HAS_RECORD→ Record']},

    {id: 'operator', label: 'Operator', category: 'primary', tone: 'operator', x: 130, y: 420, r: 52, sub: 'who',
      summary: 'Field operator',
      description: 'Someone working in the operation: doctor, nurse, firefighter or volunteer. Who records an action and who performs it can be different operators.',
      properties: [
        {name: 'id', note: 'UUID'},
        {name: 'code', note: 'five uppercase letters (A–Z)'},
        {name: 'declared_name', note: 'declared, not authenticated'},
        {name: 'revision'},
        {name: 'role', opt: true},
        {name: 'location', opt: true, note: 'free text, not a link to Location'},
        {name: 'email', opt: true},
        {name: 'phone', opt: true},
        {name: 'created_at', opt: true},
        {name: 'next_sequence', internal: true, note: 'internal operational control: next person sequence for this operator; not part of the API contract'}
      ],
      notes: ['RECORDED, PERFORMED and ACCOMPANIED are three distinct relationships, not one.'],
      example: ['Operator —RECORDED→ Action', 'Operator —PERFORMED→ Action', 'Operator —ACCOMPANIED→ Action']},

    {id: 'action', label: 'Action', category: 'primary', tone: 'action', x: 480, y: 160, r: 52, sub: 'event',
      summary: 'Something done or observed',
      description: 'A structured event about one person. It keeps when it happened, when it was received, where, who recorded, performed or accompanied it, and the source. Situations are computed from actions.',
      properties: [
        {name: 'id', note: 'UUID'},
        {name: 'person_id'},
        {name: 'type', note: 'one of 15 values', list: ['MISSING_REPORTED', 'SIGHTED', 'RESCUED', 'IDENTIFIED', 'CARE_STARTED', 'CARE_ENDED', 'INTAKE_STARTED', 'INTAKE_ENDED', 'HOMELESS_REPORTED', 'HOUSING_RESTORED', 'DISCHARGED', 'TRANSFERRED', 'ARRIVED', 'DEATH_REPORTED', 'SEARCH_CLOSED']},
        {name: 'occurred_at', opt: true, note: 'time of the fact'},
        {name: 'time_precision', note: TIME_PRECISION + ' (unknown ⇔ no occurred_at)'},
        {name: 'received_at', note: 'time of receipt, kept separate from the fact'},
        {name: 'recorded_by', note: 'operator who recorded it'},
        {name: 'performed_by', opt: true},
        {name: 'accompanied_by', note: 'list of operators, may be empty, no duplicates'},
        {name: 'source', note: 'Source (structure), required'},
        {name: 'location_id', opt: true, note: 'required for ARRIVED; not used by TRANSFERRED'},
        {name: 'origin_location_id', opt: true, note: 'only for TRANSFERRED (required there)'},
        {name: 'destination_location_id', opt: true, note: 'only for TRANSFERRED (required, different from origin)'},
        {name: 'related_action_id', opt: true, note: 'required only for CARE_ENDED, INTAKE_ENDED, HOUSING_RESTORED, DISCHARGED, ARRIVED, SEARCH_CLOSED'},
        {name: 'description', opt: true},
        {name: 'confirmation', note: 'reported | confirmed | contested | retracted (default reported); mirrors the latest ActionDecision'},
        {name: 'revision'}
      ],
      notes: [
        'Action.confirmation (reported, confirmed, contested, retracted) is the action’s current state. ActionDecision.status (confirmed, contested, retracted) is one revisable decision; “reported” exists only before any decision.',
        'A transfer has an origin and a planned destination that differ: TO_LOCATION does not prove arrival. ARRIVED is another action, linked by CONFIRMS_ARRIVAL_FOR.',
        'Only confirmed closing actions close the corresponding situation.'
      ],
      example: ['Action —FROM_LOCATION→ Location', 'Action —TO_LOCATION→ Location', 'Action(ARRIVED) —CONFIRMS_ARRIVAL_FOR→ Action(TRANSFERRED)'],
      illustrative: 'Illustrative example from CONCEITO_RELIFE.TXT §7 (not real data): “[Operator: Pedro, nurse] → accompanied → [Action: Transfer] → left from → [Location: Tent B2] → planned destination → [Location: Hospital Central].”'},

    {id: 'location', label: 'Location', category: 'primary', tone: 'location', x: 870, y: 230, r: 52, sub: 'where',
      summary: 'Place in the operation',
      description: 'Tent, hospital, shelter, school, rescue area or other relevant point. Catalog locations are reused: selecting an existing one never creates another node. Being in the catalog does not confirm current presence.',
      properties: [
        {name: 'id', note: 'UUID'},
        {name: 'revision'},
        {name: 'description'},
        {name: 'kind', note: 'default other', list: ['tent', 'aid_post', 'hospital', 'shelter', 'school', 'residence', 'rescue_area', 'other']},
        {name: 'operational_role', opt: true, list: ['care', 'intake', 'shelter', 'rescue', 'registration', 'other']},
        {name: 'latitude', opt: true, note: '−90 to 90'},
        {name: 'longitude', opt: true, note: '−180 to 180'},
        {text: 'coordinates are optional but must come as a pair'},
        {name: 'is_catalog', note: 'reusable catalog location'},
        {name: 'catalog_key', internal: true, note: 'stored only on catalog locations, internal deduplication key'}
      ],
      notes: ['Operator.location is free text. Supply.location remains text and may also reference a Location.'],
      example: ['Action —AT_LOCATION→ Location', 'Record —AT_LOCATION→ Location', 'Supply —AT_LOCATION→ Location']},

    {id: 'record', label: 'Record', category: 'support', tone: 'secondary', x: 520, y: 670, r: 46,
      summary: 'Field report',
      description: 'Free text sent from the field. A report preserves context and source, but does not by itself prove that an action happened, nor that a known operator performed it. Its text is never parsed into situations.',
      properties: [
        {name: 'id'}, {name: 'person_id'}, {name: 'operator_id'}, {name: 'submission_id'},
        {name: 'content', note: 'free text'},
        {name: 'occurred_at', opt: true}, {name: 'time_precision', note: TIME_PRECISION}, {name: 'received_at'},
        {name: 'location_id', opt: true}, {name: 'location_context', opt: true, note: 'requires a location'},
        {name: 'traits', opt: true, note: 'ObservedTraits (structure): sex, gender, hair, eyes, glass, build, clothing, height_cm, weight_kg (Measurement)'},
        {name: 'source', opt: true, note: 'Source; required when correcting a record'},
        {name: 'corrects_record_id', opt: true},
        {name: 'revision'}
      ],
      example: ['Submission —CONTAINS→ Record', 'Action —DESCRIBED_IN→ Record', 'Record —CORRECTS→ Record']},

    {id: 'submission', label: 'Submission', category: 'support', tone: 'secondary', x: 190, y: 640, r: 40,
      summary: 'One upload from the field',
      description: 'Groups one transmission and its references: the record and the attachments it contains. An idempotency key makes a retry return the original result instead of duplicating data.',
      properties: [
        {name: 'id'}, {name: 'operator_id'}, {name: 'person_id'}, {name: 'record_id'}, {name: 'received_at'},
        {name: 'status', note: 'pending | completed | failed'},
        {name: 'idempotency_key', internal: true}, {name: 'fingerprint', internal: true, note: 'SHA-256 of the canonical payload and attachments'}
      ],
      example: ['Submission —CONTAINS→ Record', 'Submission —CONTAINS→ Attachment']},

    {id: 'attachment', label: 'Attachment', category: 'support', tone: 'secondary', x: 320, y: 750, r: 40,
      summary: 'Photo or file',
      description: 'A file received with a submission and stored locally, identified by its SHA-256 hash.',
      properties: [
        {name: 'id'}, {name: 'submission_id'}, {name: 'person_id'}, {name: 'record_id'},
        {name: 'original_name'}, {name: 'stored_name'}, {name: 'content_type'}, {name: 'size'}, {name: 'sha256'},
        {name: 'status', note: 'pending | completed | failed'}
      ],
      example: ['Person —HAS_ATTACHMENT→ Attachment', 'Record —HAS_ATTACHMENT→ Attachment']},

    {id: 'decision', label: 'ActionDecision', lines: ['Action', 'Decision'], category: 'support', tone: 'secondary', x: 165, y: 150, r: 42,
      summary: 'Revisable review of an action',
      description: 'A decision that confirms, contests or retracts an action. A new decision supersedes the previous one without deleting it, and updates Action.confirmation.',
      properties: [
        {name: 'id'}, {name: 'action_id'}, {name: 'revision'},
        {name: 'status', note: 'confirmed | contested | retracted'},
        {name: 'reason'}, {name: 'source', note: 'Source'}, {name: 'operator_id'}, {name: 'decided_at'}
      ],
      example: ['Action —HAS_DECISION→ ActionDecision', 'ActionDecision —SUPERSEDES→ ActionDecision']},

    {id: 'revision', label: 'PersonRevision', lines: ['Person', 'Revision'], category: 'support', tone: 'secondary', x: 650, y: 520, r: 40,
      summary: 'Earlier snapshot of a Person',
      description: 'Before a Person is identified or corrected, its previous properties are copied into a PersonRevision, identified by revision_id.',
      properties: [
        {name: 'revision_id', note: 'UUID of the snapshot'},
        {text: 'plus the Person properties as they were at that revision'}
      ],
      example: ['Person —HAS_REVISION→ PersonRevision']},

    {id: 'match', label: 'PersonMatch', lines: ['Person', 'Match'], category: 'support', tone: 'secondary', x: 730, y: 365, r: 42,
      summary: 'Confirmed link from a search to a candidate',
      description: 'Created when an operator links an active search (MISSING_REPORTED) to a candidate person. It is stored with a SEARCH_CLOSED action and a confirmed ActionDecision.',
      properties: [
        {name: 'id'}, {name: 'search_id'}, {name: 'person_id'}, {name: 'candidate_id'}, {name: 'closure_id'},
        {name: 'operator_id'}, {name: 'reason'}, {name: 'source'}, {name: 'confirmed_at'},
        {name: 'request_key'}, {name: 'fingerprint'}
      ],
      notes: ['PersonMatch has no status field. Confirmation, contestation or reversal is recorded on the closing action (CLOSED_WITH) and its ActionDecision nodes.'],
      example: ['PersonMatch —MATCHES_SEARCH→ Action', 'PersonMatch —CLOSED_WITH→ Action', 'PersonMatch —MATCHES_CANDIDATE→ Person']},

    {id: 'supply', label: 'Supply', category: 'resource', tone: 'resource', x: 720, y: 750, r: 40,
      summary: 'Stock item or request',
      description: 'An operational resource registered for the operation. It can be linked to a location; a supply request requires a location with coordinates.',
      properties: [
        {name: 'id'}, {name: 'item'}, {name: 'quantity', note: 'greater than zero'},
        {name: 'unit', list: ['un', 'kg', 'L', 'caixa', 'kit', 'pacote']},
        {name: 'location', note: 'location description'},
        {name: 'location_id', opt: true, note: 'required for requests'},
        {name: 'requested', note: 'whether this is a supply request'},
        {name: 'created_at'}
      ],
      notes: ['Existing supply entries may have only a text location. New entries with a location ID are linked to Location.'],
      example: ['Supply —AT_LOCATION→ Location']},

    {id: 'situation', label: 'Situation', category: 'derived', tone: 'derived', x: 885, y: 690, r: 44,
      summary: 'Computed on read, not stored',
      description: 'A deterministic projection from structured actions and identification. UNID, CARE and HOME can coexist. CARE (medical care) and INTA (shelter without ongoing medical care) are mutually exclusive as current situations: active CARE takes precedence. They are never derived from the free text of a Record.',
      properties: [
        {name: 'code', list: ['CARE', 'INTA', 'HOME', 'UNID', 'MISS', 'DISC', 'DECE']},
        {name: 'state', list: ['reported', 'confirmed', 'contested', 'unknown']},
        {name: 'action_id', opt: true}, {name: 'occurred_at', opt: true}, {name: 'received_at', opt: true}, {name: 'source', opt: true}
      ],
      notes: [
        'CARE ← CARE_STARTED · INTA ← INTAKE_STARTED · HOME ← HOMELESS_REPORTED · MISS ← MISSING_REPORTED, confirmed closing actions close the corresponding episodes; active CARE suppresses INTA in the current projection, preserving all recorded actions and decisions.',
        'DISC ← DISCHARGED · DECE ← DEATH_REPORTED. Retracted actions are ignored; state follows Action.confirmation.',
        'UNID (state unknown) while the person has neither an initial name nor an identification.'
      ],
      derivedFrom: ['Action (type, confirmation, closing relationships)', 'Person (initial.name, identification)'],
      example: []}
  ];

  // Relações persistidas (direção e rótulo exatamente como no backend).
  // geo: bend (curvatura), t (posição do rótulo), loop (ângulo do laço), group (desenho compartilhado).
  const RELATED = ['ENDS_CARE_FOR', 'ENDS_INTAKE_FOR', 'RESTORES_HOUSING_FROM', 'DISCHARGES_FROM', 'CONFIRMS_ARRIVAL_FOR', 'CLOSES_SEARCH_FOR'];
  const RELATED_FROM = {ENDS_CARE_FOR: 'CARE_ENDED', ENDS_INTAKE_FOR: 'INTAKE_ENDED', RESTORES_HOUSING_FROM: 'HOUSING_RESTORED', DISCHARGES_FROM: 'DISCHARGED', CONFIRMS_ARRIVAL_FOR: 'ARRIVED', CLOSES_SEARCH_FOR: 'SEARCH_CLOSED'};
  const edges = [
    {from: 'operator', to: 'person', label: 'REGISTERED'},
    {from: 'action', to: 'person', label: 'CONCERNS'},
    {from: 'person', to: 'record', label: 'HAS_RECORD', t: .3},
    {from: 'operator', to: 'record', label: 'AUTHORED', t: .42},
    {from: 'submission', to: 'record', label: 'CONTAINS', t: .4},
    {from: 'action', to: 'record', label: 'DESCRIBED_IN', bend: 88, t: .87},
    {from: 'record', to: 'location', label: 'AT_LOCATION', bend: -95},
    {from: 'supply', to: 'location', label: 'AT_LOCATION', bend: 60, note: 'when a location ID is supplied'},
    {from: 'record', to: 'record', label: 'CORRECTS', loop: 40},
    {from: 'operator', to: 'action', label: 'RECORDED', bend: 62},
    {from: 'operator', to: 'action', label: 'PERFORMED'},
    {from: 'operator', to: 'action', label: 'ACCOMPANIED', bend: -62},
    {from: 'action', to: 'location', label: 'AT_LOCATION', bend: 80},
    {from: 'action', to: 'location', label: 'FROM_LOCATION', bend: 40},
    {from: 'action', to: 'location', label: 'TO_LOCATION', note: 'planned destination; does not prove arrival'},
    {from: 'action', to: 'decision', label: 'HAS_DECISION'},
    {from: 'operator', to: 'decision', label: 'DECIDED'},
    {from: 'decision', to: 'decision', label: 'SUPERSEDES', loop: -135},
    {from: 'submission', to: 'attachment', label: 'CONTAINS'},
    {from: 'person', to: 'attachment', label: 'HAS_ATTACHMENT', t: .55},
    {from: 'record', to: 'attachment', label: 'HAS_ATTACHMENT', t: .45},
    {from: 'person', to: 'revision', label: 'HAS_REVISION', t: .5},
    {from: 'match', to: 'action', label: 'CLOSED_WITH', bend: 26, note: 'the SEARCH_CLOSED action created with the match'},
    {from: 'match', to: 'action', label: 'MATCHES_SEARCH', bend: -26, note: 'the MISSING_REPORTED search being closed'},
    {from: 'match', to: 'person', label: 'MATCHES_PERSON', bend: 22, note: 'person who was being searched for'},
    {from: 'match', to: 'person', label: 'MATCHES_CANDIDATE', bend: -22, note: 'candidate person linked to the search'},
    ...RELATED.map(label => ({from: 'action', to: 'action', label, loop: -90, group: 'related',
      note: `${RELATED_FROM[label]} → the earlier action it closes or confirms (different instances)`}))
  ];

  const byId = Object.fromEntries(nodes.map(node => [node.id, node]));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
  const relText = edge => `${byId[edge.from].label} —${edge.label}→ ${byId[edge.to].label}`;
  let cleanup = null;

  function loopGeometry(node, degrees) {
    const a = degrees * Math.PI / 180, r = node.r, reach = r + 58;
    const at = (angle, dist) => [node.x + Math.cos(angle) * dist, node.y + Math.sin(angle) * dist];
    const [sx, sy] = at(a - .42, r), [ex, ey] = at(a + .42, r + 5);
    const [c1x, c1y] = at(a - .62, reach), [c2x, c2y] = at(a + .62, reach);
    const [lx, ly] = at(a, reach - 4);
    return {path: `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}`, lx, ly};
  }

  function edgeGeometry(edge) {
    const a = byId[edge.from], b = byId[edge.to];
    if (edge.loop !== undefined) return loopGeometry(a, edge.loop);
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    const ux = dx / length, uy = dy / length, t = edge.t ?? .5;
    if (edge.bend) {
      // Perpendicular (uy, -ux); o rótulo fica no ponto t da curva quadrática.
      const px = uy, py = -ux, midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      const cx = midX + px * edge.bend * 2, cy = midY + py * edge.bend * 2;
      const toward = (node, gap) => {
        const distance = Math.hypot(cx - node.x, cy - node.y) || 1;
        return [node.x + (cx - node.x) / distance * gap, node.y + (cy - node.y) / distance * gap];
      };
      const [sx, sy] = toward(a, a.r), [ex, ey] = toward(b, b.r + 6);
      const q = (p0, p1, p2) => (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t ** 2 * p2;
      return {path: `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`, lx: q(sx, cx, ex), ly: q(sy, cy, ey)};
    }
    const sx = a.x + ux * a.r, sy = a.y + uy * a.r, ex = b.x - ux * (b.r + 6), ey = b.y - uy * (b.r + 6);
    return {path: `M ${sx} ${sy} L ${ex} ${ey}`, lx: sx + (ex - sx) * t, ly: sy + (ey - sy) * t};
  }

  function svgMarkup() {
    const drawn = new Set();
    const edgeMarkup = edges.map((edge, index) => {
      if (edge.group) {
        if (drawn.has(edge.group)) return '';
        drawn.add(edge.group);
        const {path, lx, ly} = edgeGeometry(edge);
        const rows = [RELATED.slice(0, 2), RELATED.slice(2, 4), RELATED.slice(4)].map(pair => pair.join(' · '));
        return `<g class="onto-edge onto-edge--group" data-from="${edge.from}" data-to="${edge.to}" data-edge="${index}">
          <title>${escape(RELATED.map(label => `Action —${label}→ Action`).join('\n'))}</title>
          <path d="${path}" marker-end="url(#onto-arrow)"/>
          <text x="${lx}" y="${ly - 34}">${rows.map((row, i) => `<tspan x="${lx}" dy="${i ? 12 : 0}">${escape(row)}</tspan>`).join('')}</text></g>`;
      }
      const {path, lx, ly} = edgeGeometry(edge);
      return `<g class="onto-edge" data-from="${edge.from}" data-to="${edge.to}" data-edge="${index}">
        <title>${escape(relText(edge))}</title>
        <path d="${path}" marker-end="url(#onto-arrow)"/>
        <text x="${lx}" y="${ly}" dy="3">${escape(edge.label)}</text></g>`;
    }).join('');
    const nodeMarkup = nodes.map(node => {
      const label = node.lines
        ? `<tspan x="0" dy="-4">${node.lines[0]}</tspan><tspan x="0" dy="13">${node.lines[1]}</tspan>`
        : node.label;
      return `<g class="onto-node onto-node--${node.tone} is-${node.category}" data-node="${node.id}" data-category="${node.category}" tabindex="0" role="button" aria-label="${node.label} (${CATEGORY[node.category]}): ${escape(node.summary)}" transform="translate(${node.x} ${node.y})">
        <circle r="${node.r}"/>
        <text class="onto-node-label" dy="${node.lines ? 2 : node.sub ? 1 : 4}">${label}</text>
        ${node.sub ? `<text class="onto-node-sub" dy="19">${node.sub}</text>` : ''}
      </g>`;
    }).join('');
    return `<svg class="onto-svg" viewBox="0 0 1000 810" role="group" aria-label="RELIFE graph ontology">
      <defs><marker id="onto-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>
      <rect class="onto-zone onto-zone--resource" x="655" y="694" width="130" height="108" rx="14"/>
      <text class="onto-zone-label" x="720" y="708">RESOURCE · NO RELATIONSHIPS</text>
      <rect class="onto-zone onto-zone--derived" x="808" y="618" width="154" height="184" rx="14"/>
      <text class="onto-zone-label onto-zone-label--derived" x="885" y="634">DERIVED · NOT STORED</text>
      <text class="onto-zone-note" x="885" y="752">computed from Action</text>
      <text class="onto-zone-note" x="885" y="765">and Person identification</text>
      <g class="onto-edges">${edgeMarkup}</g><g class="onto-nodes">${nodeMarkup}</g></svg>`;
  }

  function propertyItem(item) {
    if (item.text) return `<li class="onto-prop-rule">${escape(item.text)}</li>`;
    const flags = `${item.opt ? '<span class="onto-flag">optional</span>' : ''}${item.internal ? '<span class="onto-flag onto-flag--internal">internal</span>' : ''}`;
    const note = item.note ? ` <span class="onto-prop-note">— ${escape(item.note)}</span>` : '';
    const list = item.list ? `<div class="onto-enum">${item.list.map(value => `<code>${escape(value)}</code>`).join('')}</div>` : '';
    const children = item.children ? `<ul>${item.children.map(propertyItem).join('')}</ul>` : '';
    return `<li><code class="onto-prop">${escape(item.name)}</code>${flags}${note}${list}${children}</li>`;
  }

  function relationsFor(id) {
    return edges.filter(edge => edge.from === id || edge.to === id);
  }

  function panelMarkup(node) {
    const relations = relationsFor(node.id);
    const relationList = node.category === 'derived'
      ? `<p class="onto-muted">No persisted relationship. Derived from:</p><ul>${node.derivedFrom.map(item => `<li>${escape(item)}</li>`).join('')}</ul>`
      : relations.length
        ? `<ul class="onto-relations">${relations.map(edge => `<li><code>${escape(relText(edge))}</code>${edge.note ? `<span>${escape(edge.note)}</span>` : ''}</li>`).join('')}</ul>`
        : '<p class="onto-muted">No persisted relationship in the current code.</p>';
    const notes = node.notes?.length ? `<h3>Notes</h3><ul class="onto-notes">${node.notes.map(item => `<li>${escape(item)}</li>`).join('')}</ul>` : '';
    const examples = node.example.length ? `<h3>Schematic example</h3><div class="onto-example">${node.example.map(item => `<code>${escape(item)}</code>`).join('')}</div>` : '';
    const illustrative = node.illustrative ? `<p class="onto-illustrative">${escape(node.illustrative)}</p>` : '';
    return `<span class="onto-panel-tag onto-panel-tag--${node.category === 'primary' ? node.tone : node.category}">${CATEGORY[node.category]}</span>
      <h2 id="onto-panel-title">${node.label}</h2><p class="onto-panel-summary">${escape(node.summary)}</p>
      <p>${escape(node.description)}</p>
      <h3>Properties</h3><ul class="onto-props">${node.properties.map(propertyItem).join('')}</ul>
      <h3>Relationships${node.category === 'derived' ? '' : ` (${relations.length})`}</h3>${relationList}
      ${notes}${examples}${illustrative}`;
  }

  function catalogMarkup() {
    const groups = ['primary', 'support', 'resource', 'derived'];
    const nodeRows = groups.map(category => `<dt>${CATEGORY[category]}</dt><dd>${nodes.filter(node => node.category === category).map(node => `<button type="button" class="onto-chip" data-select="${node.id}">${node.label}</button>`).join('')}</dd>`).join('');
    const support = nodes.filter(node => node.category === 'support' || node.category === 'resource');
    return `<details class="onto-catalog">
      <summary>Catalog · ${nodes.length - 1} stored node labels, ${edges.length} persisted relationships, property structures</summary>
      <div class="onto-catalog-grid">
        <section><h3>Elements by category</h3><dl class="onto-catalog-nodes">${nodeRows}</dl>
          <h3>Property structures (not nodes)</h3>
          <p class="onto-muted">Age · Source · ObservedTraits · Identification · AgeChange · PersonCorrection · Measurement. They are stored inside a node’s properties, never as vertices.</p>
          <h3>Left out of the conceptual graph</h3>
          <p class="onto-muted">RelifeState: technical schema metadata (schema version and data revision), not a domain entity.</p></section>
        <section><h3>All persisted relationships</h3><ul class="onto-relations onto-relations--catalog">${edges.map(edge => `<li><code>${escape(relText(edge))}</code></li>`).join('')}</ul></section>
        <section><h3>Support nodes · properties</h3><dl class="onto-catalog-props">${support.map(node => `<dt>${node.label}</dt><dd>${node.properties.filter(item => item.name).map(item => escape(item.name) + (item.internal ? ' (internal)' : '')).join(' · ')}</dd>`).join('')}</dl></section>
      </div></details>`;
  }

  function mount(workspace) {
    unmount();
    workspace.innerHTML = `<div class="relife-ontology">
      <header class="onto-header"><div><span class="eyebrow">GRAPH · SCHEMA</span><h1>Project Ontology</h1>
        <p>RELIFE’s graph has four primary nodes — Person, Operator, Action and Location — and support nodes that keep reports, uploads, decisions, revisions and matches. Click a node to see its fields and relationships as implemented.</p></div>
        <ul class="onto-legend" aria-label="Legend"><li><span class="onto-dot"></span>Primary</li><li><span class="onto-dot onto-dot--support"></span>Support</li><li><span class="onto-dot onto-dot--resource"></span>Operational resource</li><li><span class="onto-dot onto-dot--derived"></span>Derived (computed, not stored)</li><li><span class="onto-line"></span>Persisted relationship</li></ul></header>
      <div class="onto-layout"><div class="onto-stage">${svgMarkup()}</div>
        <aside class="onto-panel onto-panel--detail" aria-live="polite" aria-labelledby="onto-panel-title" data-onto-panel></aside></div>
      ${catalogMarkup()}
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
      panel.scrollTop = 0;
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
    for (const chip of scope.querySelectorAll('[data-select]')) chip.addEventListener('click', () => select(chip.dataset.select));
    select(selected);
    cleanup = () => { cleanup = null; };
  }

  function unmount() { cleanup?.(); }

  window.RelifeOntology = {mount, unmount};
})();
