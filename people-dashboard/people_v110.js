(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
  const count = value => Number(value || 0).toLocaleString((window.RelifeI18n?.locale || 'pt-BR'));
  const imageUrl = person => /^[a-z0-9-]+_[a-z0-9_]+\.png$/.test(person.image_filename || '')
    ? `/images/${encodeURIComponent(person.image_filename)}` : '';
  const initials = name => name?.split(/\s+/).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'NI';
  const searchKey = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const pageSize = 8;
  const makeKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const situationLabels = {
    CARE: 'In care', INTA: 'In shelter', HOME: 'Displacement reported',
    UNID: 'Unidentified', MISS: 'Reported missing',
    DISC: 'Discharge recorded', DECE: 'Death reported',
  };
  const actionLabels = {
    MISSING_REPORTED: 'Reported missing', SIGHTED: 'Sighting',
    RESCUED: 'Rescue', CARE_STARTED: 'Care started',
    CARE_ENDED: 'Care ended', INTAKE_STARTED: 'Shelter intake started',
    INTAKE_ENDED: 'Shelter stay ended', HOMELESS_REPORTED: 'Displacement reported',
    HOUSING_RESTORED: 'Housing restored', DISCHARGED: 'Discharged',
    TRANSFERRED: 'Transfer', ARRIVED: 'Arrival confirmed',
    DEATH_REPORTED: 'Death reported', SEARCH_CLOSED: 'Search closed',
  };
  const closes = {
    CARE_ENDED: 'CARE_STARTED', DISCHARGED: 'CARE_STARTED',
    INTAKE_ENDED: 'INTAKE_STARTED', HOUSING_RESTORED: 'HOMELESS_REPORTED',
    SEARCH_CLOSED: 'MISSING_REPORTED', ARRIVED: 'TRANSFERRED',
  };
  let disposeActive = null;

  function mount(root) {
    if (disposeActive) disposeActive();
    const avatarEvents = new AbortController();
    const state = {
      people: [], page: 0, query: '', selected: null, request: 0, detailRequest: 0,
      loaded: false, operators: [], locations: [], metrics: null,
      revision: null, loading: false, error: null, detail: null,
      pendingAction: null, busy: false, timer: null,
    };
    root.className = 'people-dashboard';
    root.addEventListener('load', event => {
      if (!event.target.matches('[data-person-avatar-image]')) return;
      event.target.hidden = false;
      event.target.parentElement.querySelector('[data-avatar-initials]').hidden = true;
    }, {capture: true, signal: avatarEvents.signal});
    root.addEventListener('error', event => {
      if (!event.target.matches('[data-person-avatar-image]')) return;
      event.target.hidden = true;
      event.target.parentElement.querySelector('[data-avatar-initials]').hidden = false;
    }, {capture: true, signal: avatarEvents.signal});
    root.innerHTML = `<header class="people-heading"><div><h1>Assisted People</h1></div><div class="people-heading-actions"><button type="button" data-open-location>Add location</button><button type="button" class="people-refresh">Refresh</button></div></header>
      <details class="people-location-create"><summary>Register reusable location</summary><form data-location-form><div class="people-action-fields"><label>Location name<input name="description" maxlength="100" required></label><label>Type<select name="kind"><option value="other">Other</option><option value="tent">Tent</option><option value="aid_post">Aid post</option><option value="hospital">Hospital</option><option value="shelter">Shelter</option><option value="school">School</option><option value="residence">Residence</option><option value="rescue_area">Rescue area</option></select></label><label>Operational role<select name="operational_role"><option value="">Not reported</option><option value="care">Care</option><option value="intake">Intake</option><option value="shelter">Shelter</option><option value="rescue">Rescue</option><option value="registration">Registration</option><option value="other">Other</option></select></label><label>Latitude<input name="latitude" type="number" min="-90" max="90" step="any"></label><label>Longitude<input name="longitude" type="number" min="-180" max="180" step="any"></label><button type="submit">Save location</button></div><p data-location-status class="people-form-status" role="status"></p></form></details>
      <div class="people-layout"><div data-dashboard-stats></div><section class="people-directory" aria-labelledby="people-directory-title"><div class="people-directory-heading"><div><span class="people-eyebrow">RECORDS</span><h2 id="people-directory-title">Find a person</h2></div><span class="people-count" data-people-count role="status"></span></div><label class="people-search-label">Search by name, reference, or characteristic<input type="search" data-people-search maxlength="100" placeholder="Example: Ana, reference, or characteristic" autocomplete="off"></label><ul class="people-list" aria-label="Search results" aria-busy="true" aria-live="polite"></ul><p class="people-list-status" data-people-status role="status"></p><div class="people-pager" hidden><button type="button" data-page="prev">Previous</button><span></span><button type="button" data-page="next">Next</button></div></section>
      <div class="people-overview"><section class="people-detail" aria-labelledby="people-detail-title"><div class="people-detail-heading"><div><span class="people-eyebrow">SELECTED RECORD</span><h2 id="people-detail-title">Person details</h2></div></div><div data-person-detail aria-live="polite"><p class="people-placeholder">Loading records…</p></div></section><section class="people-metrics" aria-labelledby="people-metrics-title"><div class="people-section-heading"><div><span class="people-eyebrow">DERIVED STATUSES</span><h2 id="people-metrics-title">Operational overview</h2></div></div><div class="people-metric-grid">${Object.entries(situationLabels).map(([code, label]) => `<div><span>${esc(label)}</span><strong data-metric="${code}">—</strong></div>`).join('')}</div><p class="people-metrics-note" data-metrics-note>Statuses are derived from structured actions.</p></section></div></div>`;

    window.RelifeStats.mount(root.querySelector('[data-dashboard-stats]'));

    const peopleList = root.querySelector('.people-list');
    const pager = root.querySelector('.people-pager');
    const detail = root.querySelector('[data-person-detail]');
    const status = root.querySelector('[data-people-status]');
    const search = root.querySelector('[data-people-search]');
    const peopleCount = root.querySelector('[data-people-count]');
    const refresh = root.querySelector('.people-refresh');
    peopleList.setAttribute('data-source', '/api/people');
    peopleList.setAttribute('data-chat-context', 'people');
    peopleList.relifeChatContext = () => ({
      type: 'peopleRecords', source: '/api/people', authenticity: 'reported',
      loading: state.loading, error: state.error, revision: state.revision,
      total: state.loaded ? state.people.length : null, page: state.page + 1,
      search: state.query || null,
      selected: state.detail ? {
        person: state.detail.person, situations: state.detail.situations,
        actions: state.detail.actions, records: state.detail.records,
      } : null,
      situationCounts: state.metrics?.counts || null,
      limitation: 'Situations are projections of structured actions and identity fields; original narrative is not interpreted.',
    });

    function normalize(person) {
      if (typeof person?.id !== 'string' || typeof person.reference !== 'string' || !person.initial) {
        throw new Error('Invalid record');
      }
      const parts = person.reference.split(' | ');
      if (parts.length !== 3) throw new Error('Invalid reference');
      const name = person.identification?.name || person.initial.name;
      const characteristics = Array.isArray(person.initial.characteristics)
        ? person.initial.characteristics.filter(Boolean).join(' · ') : '';
      return {
        id: person.id, code: person.code, reference: person.reference,
        name: name || 'Name unknown',
        summary: characteristics || person.initial.description || '',
        age: parts[2], identified: Boolean(name),
        identity: person.identification ? 'Identified later'
          : name ? 'Name reported' : 'Unidentified',
      };
    }

    function renderMetrics() {
      for (const code of Object.keys(situationLabels)) {
        const counts = state.metrics?.counts?.[code] || {};
        root.querySelector(`[data-metric="${code}"]`).textContent =
          state.metrics ? count(Object.values(counts).reduce((sum, value) => sum + value, 0)) : '—';
      }
    }

    function renderPeopleList() {
      const query = searchKey(state.query.trim());
      const matches = state.people.filter(person => !query || searchKey([
        person.name, person.summary, person.code, person.age, person.reference, person.identity,
        person.identified ? 'identified identificada' : 'unidentified não identificada sem nome',
      ].join(' ')).includes(query));
      const pages = Math.max(1, Math.ceil(matches.length / pageSize));
      state.page = Math.min(state.page, pages - 1);
      const visible = matches.slice(state.page * pageSize, (state.page + 1) * pageSize);
      peopleCount.textContent = matches.length === state.people.length
        ? `${count(matches.length)} records`
        : `${count(matches.length)} of ${count(state.people.length)} records`;
      peopleList.innerHTML = visible.length ? visible.map(person =>
        `<li><button type="button" class="people-row${person.id === state.selected ? ' is-selected' : ''}" data-person-id="${esc(person.id)}" aria-label="${esc(`${person.name}, ${person.code}, ${person.identity}`)}" aria-pressed="${person.id === state.selected}">
          <span class="people-row-copy"><span class="people-row-name">${esc(person.name)}</span>${person.summary ? `<span class="people-row-summary">${esc(person.summary)}</span>` : ''}<span class="people-row-meta">${esc(person.code)} · ${esc(person.age)}</span></span>
          <span class="people-identity-badge${person.identified ? ' is-identified' : ''}">${esc(person.identity)}</span>
        </button></li>`).join('')
        : '<li class="people-empty">No records match this search.</li>';
      pager.hidden = pages <= 1;
      pager.querySelector('span').textContent = `Page ${state.page + 1} of ${pages}`;
      pager.querySelector('[data-page="prev"]').disabled = state.page === 0;
      pager.querySelector('[data-page="next"]').disabled = state.page >= pages - 1;
    }

    function operatorOptions(selected = '') {
      return `<option value="">Select</option>${state.operators.map(item =>
        `<option value="${esc(item.id)}"${item.id === selected ? ' selected' : ''}>${esc(item.declared_name)} · ${esc(item.code)}</option>`).join('')}`;
    }

    function locationOptions() {
      return `<option value="">Select</option>${state.locations.filter(item => item.is_catalog).map(item =>
        `<option value="${esc(item.id)}">${esc(item.description)} · ${esc(item.kind)}</option>`).join('')}`;
    }

    function eligibleActions(type) {
      const required = closes[type];
      return (state.detail?.actions || []).map(item => item.action)
        .filter(action => action.type === required && action.confirmation !== 'retracted'
          && !state.detail.actions.some(entry => entry.action.related_action_id === action.id
            && entry.action.confirmation === 'confirmed'))
        .map(action => `<option value="${esc(action.id)}">${esc(action.type)} · ${esc(action.id.slice(0, 8))}</option>`).join('');
    }

    function actionForm() {
      return `<details class="people-action-create"><summary>Record operational action</summary>
        <form data-action-form><div class="people-action-fields">
          <label>Action<select name="type" required><option value="">Select</option>${Object.entries(actionLabels).map(([type, label]) => `<option value="${type}">${esc(label)}</option>`).join('')}</select></label>
          <label>Recording operator<select name="operator_id" required>${operatorOptions()}</select></label>
          <label>Reported source<input name="source" maxlength="100" required></label>
          <label>Time of event<input name="occurred_at" type="datetime-local"></label>
          <label data-action-location>Location<select name="location_id">${locationOptions()}</select></label>
          <div class="people-transfer-fields" data-transfer-fields hidden><label>Origin<select name="origin_location_id">${locationOptions()}</select></label><label>Intended destination<select name="destination_location_id">${locationOptions()}</select></label></div>
          <label>Performed by (optional)<select name="performed_by">${operatorOptions()}</select></label>
          <label>Accompanying operators (optional)<select name="accompanied_by" multiple size="3">${state.operators.map(item => `<option value="${esc(item.id)}">${esc(item.declared_name)} · ${esc(item.code)}</option>`).join('')}</select></label>
          <label data-related-field hidden>Related action<select name="related_action_id"><option value="">Select</option></select></label>
          <label class="people-action-description">Optional description<input name="description" maxlength="100"></label>
          <button class="people-action-submit" type="submit">Record action</button>
        </div><p class="people-form-status" data-action-status role="status"></p></form>
        ${state.pendingAction ? '<button type="button" data-action-retry>Retry the same pending submission</button>' : ''}
      </details>`;
    }

    function decisionForm(item) {
      const action = item.action;
      return `<form class="people-decision-form" data-decision-form="${esc(action.id)}">
        <label>Decision<select name="status"><option value="confirmed">Confirm</option><option value="contested">Contest</option><option value="retracted">Retract</option></select></label>
        <label>Reason<input name="reason" maxlength="500" required></label>
        <label>Reviewing operator<select name="operator_id" required>${operatorOptions()}</select></label>
        <label>Review source<input name="source" maxlength="100" required></label>
        <button type="submit">Record decision</button>
      </form>`;
    }

    function renderDetail() {
      const data = state.detail;
      if (!data) return;
      const person = data.person;
      const personName = person.identification?.name || person.initial.name;
      const personImage = imageUrl(person);
      const situations = data.situations.map(item =>
        `<li><strong>${esc(item.code)}</strong> · ${esc(situationLabels[item.code] || item.code)} · ${esc(item.state)}${item.action_id ? ` · action ${esc(item.action_id.slice(0, 8))}` : ''}</li>`).join('');
      const records = data.records.map(item =>
        `<article class="people-event-card"><strong>Report</strong><p>${esc(item.content)}</p><small>Occurred: ${esc(item.occurred_at || 'unknown time')} · received: ${esc(item.received_at)} · source: ${esc(item.source?.supplied_by || item.source?.classification || item.source?.note || 'not reported')}</small></article>`).join('');
      const actions = data.actions.map(item => {
        const action = item.action;
        const decisions = item.decisions.map(decision =>
          `<li>${esc(decision.status)} · ${esc(decision.reason)} · ${esc(decision.source?.supplied_by || 'source not reported')} · ${esc(decision.decided_at)}</li>`).join('');
        const place = action.location_id || action.origin_location_id || action.destination_location_id;
        const location = state.locations.find(item => item.id === place)?.description;
        return `<article class="people-event-card"><strong>${esc(actionLabels[action.type] || action.type)} · ${esc(action.confirmation)}</strong><p>${esc(action.description || '')}</p><small>Occurred: ${esc(action.occurred_at || 'unknown time')} · received: ${esc(action.received_at)} · source: ${esc(action.source?.supplied_by || action.source?.classification || action.source?.note)}${location ? ` · location: ${esc(location)}` : ''}</small>
          ${decisions ? `<details><summary>Decision history</summary><ul>${decisions}</ul></details>` : ''}
          ${decisionForm(item)}</article>`;
      }).join('');
      detail.innerHTML = `<div class="people-profile"><div class="people-profile-avatar83" aria-hidden="true"><span data-avatar-initials>${esc(initials(personName))}</span>${personImage ? `<img data-person-avatar-image src="${esc(personImage)}" alt="" hidden>` : ''}</div><div class="people-profile-main"><span class="people-identity">OPERATIONAL RECORD</span><h3>${esc(personName || 'Name unknown')}</h3><p>${esc(person.reference)}</p><dl><div><dt>Recorded age / range</dt><dd>${esc(person.reference.split(' | ')[2])}</dd></div><div><dt>Identification</dt><dd>${person.identification ? 'Identified later' : person.initial.name ? 'Name reported' : 'Unidentified'}</dd></div></dl></div></div>
        <section class="people-situation-list"><h3>Current and recorded statuses</h3><ul>${situations || '<li>No derived statuses.</li>'}</ul><p class="people-data-note">Statuses are computed from structured actions and identification data. Reports are preserved as submitted.</p></section>
        <section><h3>Actions and decisions</h3>${actions || '<p>No structured actions recorded.</p>'}${actionForm()}</section>
        <section><h3>Original reports</h3>${records || '<p>No reports.</p>'}</section>
        <p class="people-form-status" data-detail-status role="status"></p>`;
      bindActionType();
    }

    function bindActionType() {
      const form = detail.querySelector('[data-action-form]');
      if (!form) return;
      const type = form.elements.type;
      const location = form.elements.location_id.closest('label');
      const related = form.querySelector('[data-related-field]');
      const transfer = form.querySelector('[data-transfer-fields]');
      function update() {
        const isTransfer = type.value === 'TRANSFERRED';
        const requiresRelated = Boolean(closes[type.value]);
        transfer.hidden = !isTransfer;
        location.hidden = isTransfer;
        related.hidden = !requiresRelated;
        related.querySelector('select').innerHTML = `<option value="">Select</option>${eligibleActions(type.value)}`;
        related.querySelector('select').required = requiresRelated;
        form.elements.origin_location_id.required = isTransfer;
        form.elements.destination_location_id.required = isTransfer;
        form.elements.location_id.required = type.value === 'ARRIVED';
      }
      type.addEventListener('change', update);
      update();
    }

    async function select(id) {
      state.selected = id;
      state.detail = null;
      renderPeopleList();
      detail.innerHTML = '<p class="people-placeholder">Loading details…</p>';
      const token = ++state.detailRequest;
      try {
        const response = await fetch(`/api/people/${encodeURIComponent(id)}`, {cache: 'no-store'});
        if (!response.ok) throw new Error('detail_unavailable');
        const data = await response.json();
        if (!root.isConnected || token !== state.detailRequest || state.selected !== id) return;
        state.detail = data;
        renderDetail();
      } catch (_) {
        if (!root.isConnected || token !== state.detailRequest || state.selected !== id) return;
        detail.innerHTML = '<p class="people-placeholder">Could not load details. Refresh to try again.</p>';
      }
    }

    async function load() {
      const token = ++state.request;
      state.loading = true;
      state.error = null;
      refresh.disabled = true;
      peopleList.setAttribute('aria-busy', 'true');
      status.hidden = false;
      status.textContent = 'Loading people and statuses…';
      try {
        const read = async url => {
          const response = await fetch(url, {cache: 'no-store'});
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        };
        const [operation, metrics, operators, locations] = await Promise.all([
          read('/api/people'), read('/api/dashboard/situations'),
          read('/api/operators'), read('/api/locations'),
        ]);
        if (!root.isConnected || token !== state.request) return;
        if (!Array.isArray(operation) || !Array.isArray(operators) || !Array.isArray(locations)
            || !metrics || typeof metrics.revision !== 'number') throw new Error('invalid_response');
        state.people = operation.map(normalize);
        state.metrics = metrics;
        state.operators = operators;
        state.locations = locations;
        state.revision = metrics.revision;
        state.loaded = true;
        state.error = null;
        state.page = Math.min(state.page, Math.max(0, Math.ceil(state.people.length / pageSize) - 1));
        const selected = state.people.some(person => person.id === state.selected)
          ? state.selected : state.people[0]?.id || null;
        renderMetrics();
        renderPeopleList();
        if (selected) await select(selected);
        else detail.innerHTML = '<p class="people-placeholder">No people available.</p>';
        status.textContent = state.people.length ? '' : 'No people available.';
        status.hidden = state.people.length > 0;
      } catch (_) {
        if (!root.isConnected || token !== state.request) return;
        state.error = 'operation_data_unavailable';
        state.metrics = null;
        state.revision = null;
        renderMetrics();
        status.textContent = 'Could not load operational data. Select Refresh to try again.';
      } finally {
        if (root.isConnected && token === state.request) {
          state.loading = false;
          refresh.disabled = false;
          peopleList.setAttribute('aria-busy', 'false');
        }
      }
    }

    async function sendAction() {
      const pending = state.pendingAction;
      if (!pending || state.busy) return;
      state.busy = true;
      const statusNode = detail.querySelector('[data-action-status]');
      if (statusNode) statusNode.textContent = 'Submitting action…';
      try {
        const response = await fetch(`/api/people/${encodeURIComponent(pending.personId)}/actions`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', 'Idempotency-Key': pending.key},
          body: pending.body,
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          const error = new Error(data.detail?.code || `HTTP ${response.status}`);
          error.status = response.status;
          throw error;
        }
        state.pendingAction = null;
        await load();
        const message = detail.querySelector('[data-detail-status]');
        if (message) message.textContent = 'Action recorded with its source and history.';
      } catch (error) {
        if ([404, 409, 422].includes(error.status)) state.pendingAction = null;
        const message = detail.querySelector('[data-action-status]');
        if (message) message.textContent = state.pendingAction
          ? `Submission unconfirmed (${error.message}). Retry the same pending submission.`
          : `The action was rejected (${error.message}). Check the fields and revision.`;
        if (state.pendingAction && !detail.querySelector('[data-action-retry]')) {
          message.insertAdjacentHTML('afterend', '<button type="button" data-action-retry>Retry the same pending submission</button>');
        }
      } finally {
        state.busy = false;
      }
    }

    async function decide(form) {
      const actionId = form.dataset.decisionForm;
      const values = new FormData(form);
      const operatorId = String(values.get('operator_id') || '');
      const source = String(values.get('source') || '').trim();
      const action = state.detail.actions.find(item => item.action.id === actionId)?.action;
      if (!action) return;
      const button = form.querySelector('button');
      button.disabled = true;
      const message = detail.querySelector('[data-detail-status]');
      if (message) message.textContent = 'Saving decision…';
      try {
        const response = await fetch(`/api/actions/${encodeURIComponent(actionId)}/decisions`, {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            expected_revision: action.revision, status: values.get('status'),
            reason: String(values.get('reason') || '').trim(),
            source: {supplied_by: source}, operator_id: operatorId,
          }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.detail?.code || `HTTP ${response.status}`);
        }
        await load();
        const current = detail.querySelector('[data-detail-status]');
        if (current) current.textContent = 'Decision added to the action history.';
      } catch (error) {
        if (message) message.textContent = `Decision unconfirmed (${error.message}). Refresh before retrying.`;
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    }

    root.addEventListener('submit', event => {
      const locationForm = event.target.closest('[data-location-form]');
      const actionForm = event.target.closest('[data-action-form]');
      const decision = event.target.closest('[data-decision-form]');
      if (!locationForm && !actionForm && !decision) return;
      event.preventDefault();
      if (state.busy) return;
      if (locationForm) return createLocation(locationForm);
      if (decision) return decide(decision);
      if (state.pendingAction) return sendAction();
      if (!actionForm.reportValidity()) return;
      const values = new FormData(actionForm);
      const type = String(values.get('type') || '');
      const occurredAt = String(values.get('occurred_at') || '');
      const selectedOperators = [...actionForm.elements.accompanied_by.selectedOptions].map(option => option.value);
      const action = {
        type,
        occurred_at: occurredAt ? new Date(occurredAt).toISOString() : null,
        time_precision: occurredAt ? 'exact' : 'unknown',
        source: {supplied_by: String(values.get('source') || '').trim()},
        performed_by: String(values.get('performed_by') || '') || null,
        accompanied_by: selectedOperators,
        location_id: String(values.get('location_id') || '') || null,
        origin_location_id: String(values.get('origin_location_id') || '') || null,
        destination_location_id: String(values.get('destination_location_id') || '') || null,
        related_action_id: String(values.get('related_action_id') || '') || null,
        description: String(values.get('description') || '').trim() || null,
      };
      state.pendingAction = {
        personId: state.selected, key: makeKey(),
        body: JSON.stringify({operator_id: String(values.get('operator_id')), action}),
      };
      sendAction();
    });
    root.addEventListener('click', event => {
      if (event.target.closest('[data-open-location]')) {
        const section = root.querySelector('.people-location-create');
        section.open = !section.open;
        if (section.open) section.querySelector('input').focus();
      }
      const button = event.target.closest('[data-person-id]');
      if (button) select(button.dataset.personId);
      if (event.target.closest('[data-action-retry]')) sendAction();
      const pageButton = event.target.closest('[data-page]');
      if (pageButton) {
        state.page += pageButton.dataset.page === 'next' ? 1 : -1;
        renderPeopleList();
      }
    });
    search.addEventListener('input', () => {
      state.query = search.value;
      state.page = 0;
      renderPeopleList();
    });

    async function pollChanges() {
      if (!root.isConnected) {
        clearInterval(state.timer);
        state.timer = null;
        return;
      }
      if (document.visibilityState !== 'visible' || state.loading) return;
      try {
        const response = await fetch('/api/changes', {cache: 'no-store'});
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        state.error = null;
        if (status.textContent.includes('Automatic refresh')) status.textContent = '';
        if (state.revision === null || data.revision !== state.revision) load();
      } catch (_) {
        state.error = 'change_poll_unavailable';
        status.hidden = false;
        status.textContent = 'Automatic refresh unavailable. Select Refresh to try again.';
      }
    }

    refresh.addEventListener('click', load);
    const onFocus = () => pollChanges();
    const onVisibility = () => pollChanges();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    state.timer = setInterval(pollChanges, 15000);
    disposeActive = () => {
      avatarEvents.abort();
      clearInterval(state.timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      if (disposeActive === dispose) disposeActive = null;
    };
    const dispose = disposeActive;
    renderMetrics();
    load();

    async function createLocation(form) {
      const values = new FormData(form);
      const latitude = String(values.get('latitude') || '');
      const longitude = String(values.get('longitude') || '');
      const message = form.querySelector('[data-location-status]');
      if ((latitude === '') !== (longitude === '')) {
        message.textContent = 'Enter both coordinates or leave both blank.';
        return;
      }
      const payload = {
        description: String(values.get('description') || '').trim(),
        kind: values.get('kind'),
        operational_role: values.get('operational_role') || null,
        latitude: latitude === '' ? null : Number(latitude),
        longitude: longitude === '' ? null : Number(longitude),
      };
      const button = form.querySelector('button');
      button.disabled = true;
      message.textContent = 'Saving location…';
      try {
        const response = await fetch('/api/locations', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.detail?.code || `HTTP ${response.status}`);
        }
        const location = await response.json();
        form.reset();
        await load();
        message.textContent = response.status === 200
          ? 'Existing location reused.'
          : `Location saved and available for reuse (${location.description}).`;
      } catch (error) {
        message.textContent = `Could not save location (${error.message}). Check the values and try again.`;
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    }
  }

  window.RelifePeople = {mount};
})();
