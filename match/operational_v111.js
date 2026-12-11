(() => {
  'use strict';

  const statuses = {CARE:'Care', INTA:'Intake', HOME:'Homeless', UNID:'Unidentified',
    MISS:'Missing', DISC:'Discharge', DECE:'Deceased'};
  const traits = {name:'Nome', age:'Idade', sex:'Sexo', gender:'Gênero', hair:'Cabelo', eyes:'Olhos',
    glass:'Óculos', build:'Porte', clothing:'Vestimenta', height_cm:'Altura (cm)',
    weight_kg:'Peso (kg)', location:'Localidade', verified_match:'Vínculo anterior confirmado'};
  const outcomes = {similar:'Compatível', different:'Divergente', missing:'Sem informação', neutral:'Sem peso'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[ch]);
  const name = person => person.name || 'Sem nome identificado';
  const initials = person => person.name?.split(/\s+/).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'NI';
  const imageUrl = person => /^[0-9a-f-]{36}$/i.test(person.photo_attachment_id || '')
    ? `/api/attachments/${person.photo_attachment_id}?inline=true` : /^[a-z0-9-]+_[a-z0-9_]+\.png$/.test(person.image_filename || '')
    ? `/images/${encodeURIComponent(person.image_filename)}` : '';
  const portrait = person => `<span data-avatar-initials>${esc(initials(person))}</span>${imageUrl(person) ? `<img class="avatar-image" data-avatar-image src="${esc(imageUrl(person))}" alt="" hidden>` : ''}`;
  const age = ({informed, estimated_min, estimated_max}) => informed ?? `${estimated_min}–${estimated_max}`;
  const format = value => Array.isArray(value) ? [...new Set(value)].join('–')
    : typeof value === 'boolean' ? value ? 'Sim' : 'Não'
    : value?.minimum != null ? [...new Set([value.minimum, value.maximum])].join('–') : value;
  const savedFilters = {};
  let settings = {auto:true, search:''};
  let requestedSearch = new URLSearchParams(location.search).get('search');

  async function request(url, options) {
    const response = await fetch(url, {cache:'no-store', ...options});
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw Error(body.detail?.code || 'unavailable');
    }
    return response.json();
  }

  function mount(host) {
    const controller = new AbortController();
    let results, selection = '', state, sequence = 0, page = 1, pageSize = 20, loading = false;
    let pendingDecision = null;
    host.innerHTML = `<section class="operational-match">
      <div class="page-intro"><div><h1>Match People</h1><p>Compare records, check sources, and document your decision.</p></div>
        <label class="case-select find-people"><span>Find People</span><select id="case-selector" data-search></select>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></label></div>
      <div class="match-layout">
        <aside class="panel match-profile" aria-label="Selected search profile">
          <div class="match-profile-portrait"><span data-initials data-avatar-initials aria-hidden="true"></span><img class="avatar-image" data-avatar-image alt="" hidden><small>Missing-person report</small></div>
          <div class="match-profile-heading"><span class="eyebrow">SEARCH PROFILE</span><h2 data-target-name></h2><p data-target-reference></p></div>
          <dl class="match-profile-facts" data-target-facts></dl>
          <p class="match-profile-note" data-status role="status" hidden></p>
        </aside>
        <section class="match-results" aria-label="Candidate records">
          <div class="panel match-filters" data-filters>
            <div class="match-auto"><label for="match-auto-mode">Auto Mode <span data-mode></span>:</label><input id="match-auto-mode" type="checkbox" role="switch" data-auto></div>
            <label class="match-filter"><span>Status</span><select name="status" data-match-filter="status"><option value="">Any status</option>${Object.entries(statuses).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label>
            <label class="match-filter"><span>Characteristics</span><select name="evidence" data-match-filter="characteristics"><option value="">Any evidence type</option><option value="name">Name</option><option value="age">Age</option><option value="appearance">Appearance</option><option value="measurements">Measurements</option><option value="location">Location</option><option value="verified_match">Verified match</option></select></label>
            <label class="match-filter"><span>Age</span><select name="age_match" data-match-filter="age"><option value="">Any age</option><option value="compatible">Overlaps report</option><option value="different">No overlap</option><option value="unknown">Not reported</option></select></label>
            <span class="match-filter-hint">Characteristics filter linked evidence categories.</span>
            <div class="match-filter-actions"><button class="button outlined" type="button" data-action="clear-filters">Clear filters</button><button class="button outlined" type="button" data-action="query"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m7 6-6 6 6 6m10-12 6 6-6 6M14 5 10 19"/></svg>Cypher</button><button class="button outlined" type="button" data-action="ask-ai" data-ai disabled title="Attach this Match search to the chat"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 13.8 8.2 19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/></svg> Ask AI</button></div>
          </div>
          <div class="match-results-heading"><h2 data-count aria-live="polite">Results</h2><nav data-pagination aria-label="Result pages" hidden><label class="match-page-size">Per page <select data-page-size><option value="10">10</option><option value="20" selected>20</option><option value="50">50</option></select></label><button class="button outlined" type="button" data-prev>Previous</button><span data-page-indicator></span><button class="button outlined" type="button" data-next>Next</button></nav></div>
          <p data-results-status role="status" hidden></p>
          <div class="match-candidate-grid" data-results></div>
          <div class="match-review">
            <div data-comparison></div>
            <section class="panel decision" data-review-decision hidden><div><h2>Review decision</h2><p>The search team verifies the lead with field sources.</p></div><button class="button primary" type="button" data-apply disabled><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>Record decision</button><div data-history hidden></div></section>
          </div>
        </section>
      </div>
      <dialog data-query-dialog><div class="modal-header"><h2>Lead discovery query</h2><form method="dialog"><button class="button outlined" aria-label="Close">Close</button></form></div>
        <p>The operational service loads records from Relate using this read-only query, then applies the selected filters and ranking on the server.</p><pre><code>MATCH (p:Person) RETURN properties(p) AS props</code></pre>
      </dialog>
      <dialog data-decision>
        <form data-decision-form><h2 data-decision-title></h2><p data-decision-summary></p>
        <label>Operador responsável<select name="operator_id" required></select></label>
        <label>Fonte<input name="source" required maxlength="100"></label>
        <label>Justificativa<textarea name="reason" required maxlength="500"></textarea></label>
        <p data-decision-status role="status"></p><button type="submit">Registrar</button>
        <button type="button" data-cancel>Cancelar</button></form>
      </dialog>
    </section>`;
    const root = host.firstElementChild;
    root.addEventListener('load', event => {
      if (!event.target.matches('[data-avatar-image]')) return;
      event.target.hidden = false;
      const fallback = event.target.parentElement.querySelector('[data-avatar-initials]');
      if (fallback) fallback.hidden = true;
      if (event.target.parentElement.classList.contains('match-profile-portrait')) event.target.parentElement.classList.add('has-photo');
    }, true);
    root.addEventListener('error', event => {
      if (!event.target.matches('[data-avatar-image]')) return;
      event.target.hidden = true;
      const fallback = event.target.parentElement.querySelector('[data-avatar-initials]');
      if (fallback) fallback.hidden = false;
      event.target.parentElement.classList.remove('has-photo');
    }, true);
    const $ = selector => root.querySelector(selector);
    const search = $('[data-search]');
    const filters = $('[data-filters]');
    const auto = $('[data-auto]');
    const dialog = $('[data-decision]');
    const decision = $('[data-decision-form]');
    auto.checked = settings.auto;
    const filterInputs = [...filters.querySelectorAll('[data-match-filter]')];
    for (const input of filterInputs) input.value = savedFilters[input.name] || '';
    const fetchData = (url, options) => request(url, {signal:controller.signal, ...options});

    function showMetrics(metrics) {
      if (parent !== window) parent.postMessage({type:'relife.match.metrics', metrics}, location.origin);
    }

    function renderComparison() {
      const candidate = results?.items.find(item => item.id === selection);
      $('[data-review-decision]').hidden = !candidate && !state?.history.length;
      const recordCard = (person, label, tone) => `<article class="record-card"><div class="record-top">
        <span class="badge ${tone}">${label}</span><span>${esc(person.code)}</span></div>
        <h3>${esc(name(person))}</h3><dl>
          <div><dt>Age / range</dt><dd>${esc(age(person.age))}</dd></div>
          <div><dt>Site</dt><dd>${esc(person.location || 'Not provided')}</dd></div>
          <div><dt>Source</dt><dd>${esc(person.source?.supplied_by || 'Not provided')}</dd></div>
        </dl><div class="match-candidate-photo match-photo-empty">${portrait(person)}</div></article>`;
      $('[data-comparison]').innerHTML = candidate
        ? `<section class="panel"><div class="panel-header"><span class="tinted purple" aria-hidden="true">✓</span><div><h2>Selected record · ${esc(candidate.code)}</h2><p>Evidence collected for review.</p></div></div>
          <div class="compare">${recordCard(results.target, 'Missing-person report', 'coral')}${recordCard(candidate, 'Search lead', 'mint')}</div></section>
          <section class="panel evidence-list"><div class="panel-header"><span class="tinted mint" aria-hidden="true">✓</span><div><h2>Connected evidence</h2><p>Points indicate triage priority.</p></div></div>
          <ul>${candidate.evidence.map(e => `<li><span aria-hidden="true">${e.points < 0 ? '!' : e.points > 0 ? '✓' : '·'}</span>
            <span><strong>${esc(traits[e.field])}</strong><small>${esc(outcomes[e.state])}
            ${e.state === 'missing' ? '' : ` · ${esc(format(e.target))} / ${esc(format(e.candidate))}`}
            ${e.candidate_source?.source?.supplied_by ? ` · ${esc(e.candidate_source.source.supplied_by)}` : ''}</small></span>
            <span class="badge ${e.points < 0 ? 'coral' : 'mint'}">${esc(e.points)} points</span></li>`).join('')}</ul>
            <div class="next-check"><strong>Suggested next check</strong><p>Verify the supporting records and their field sources before confirming.</p></div></section>`
        : '<section class="panel empty large"><h2>No selected record</h2><p>Select a candidate record above to inspect its evidence and decision history.</p></section>';
    }

    function renderRows() {
      $('[data-mode]').textContent = auto.checked ? 'ON' : 'OFF';
      $('[data-apply]').disabled = loading || !selection;
      $('[data-ai]').disabled = loading || !results;
      $('[data-pagination]').hidden = !results;
      if (!results) {
        const targetImage = root.querySelector('.match-profile-portrait [data-avatar-image]');
        targetImage.hidden = true;
        targetImage.removeAttribute('src');
        targetImage.parentElement.classList.remove('has-photo');
        $('[data-initials]').hidden = false;
        for (const selector of ['[data-initials]', '[data-target-name]', '[data-target-reference]', '[data-target-facts]']) {
          $(selector).textContent = '';
        }
        $('[data-results]').textContent = '';
        renderComparison();
        return;
      }
      const target = results.target;
      const details = target.observations;
      $('[data-initials]').textContent = initials(target);
      $('[data-initials]').hidden = false;
      const targetImage = root.querySelector('.match-profile-portrait [data-avatar-image]');
      targetImage.hidden = true;
      targetImage.removeAttribute('src');
      targetImage.parentElement.classList.remove('has-photo');
      if (imageUrl(target)) targetImage.src = imageUrl(target);
      $('[data-target-name]').textContent = name(target);
      $('[data-target-reference]').textContent = `${target.code} · Missing-person report`;
      $('[data-target-facts]').innerHTML = [
        ['Age', age(target.age)], ['Height', format(details?.height_cm)], ['Weight', format(details?.weight_kg)],
        ['Hair', details?.hair], ['Eyes', details?.eyes], ['Glasses', format(details?.glass)],
        ['Clothing', details?.clothing], ['Last reported', target.location], ['Time', target.observed_at],
        ['Source', target.source?.supplied_by],
      ].map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value ?? 'Not provided')}</dd></div>`).join('');
      $('[data-count]').textContent = `Results - ${results.count} / ${results.total}`;
      $('[data-page-indicator]').textContent = `${page} / ${Math.max(1, Math.ceil(results.count / results.limit))}`;
      $('[data-prev]').disabled = loading || page <= 1;
      $('[data-next]').disabled = loading || page * results.limit >= results.count;
      $('[data-results]').innerHTML = results.items.length ? results.items.map(item => `<button type="button"
        class="match-candidate${selection === item.id ? ' selected' : ''}" data-candidate="${esc(item.id)}"
        aria-pressed="${selection === item.id}" aria-label="Selecionar ${esc(name(item))}, ${esc(item.code)}${auto.checked ? `, Match Score: ${esc(item.score_percent)}%${item.score_alert ? ', Review' : ''}` : ''}">
        <span class="match-candidate-photo match-photo-empty" aria-hidden="true">${portrait(item)}${auto.checked ? `<span class="match-score-overlay${item.score_alert ? ' is-alert' : ''}">Match Score: ${esc(item.score_percent)}%${item.score_alert ? '<span class="match-review-tag"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></svg>Review</span>' : ''}</span>` : ''}</span>
        <span class="match-card-details">
          <span class="match-card-status">${item.statuses.length ? item.statuses.map(code => `<span class="badge match-situation" data-situation="${esc(code)}">${esc(statuses[code] || code)}</span>`).join('') : '<span class="badge match-situation">Search lead</span>'}</span>
          <strong>${esc(name(item))}</strong><small>${esc(item.code)}</small>
          <span class="match-card-facts">${esc(age(item.age))}<span>${esc(item.location || 'Not provided')}</span></span>
        </span></button>`).join('') : '<p>Nenhum candidato para os critérios atuais.</p>';
      renderComparison();
    }

    async function loadResults() {
      const token = ++sequence;
      loading = Boolean(search.value);
      if (search.value && parent !== window) {
        parent.postMessage({type:'relife.match.searchOpened', searchId:search.value}, location.origin);
      }
      $('[data-mode]').textContent = auto.checked ? 'ON' : 'OFF';
      $('[data-apply]').disabled = true;
      $('[data-ai]').disabled = true;
      if (!search.value) {
        results = undefined;
        selection = '';
        $('[data-count]').textContent = 'Results';
        $('[data-results-status]').textContent = 'Nenhuma busca ativa selecionada.';
        $('[data-results-status]').hidden = false;
        renderRows();
        return;
      }
      $('[data-count]').textContent = 'Results';
      $('[data-results-status]').textContent = 'Carregando candidatos…';
      $('[data-results-status]').hidden = false;
      $('[data-prev]').disabled = true;
      $('[data-next]').disabled = true;
      const params = new URLSearchParams({auto:String(auto.checked), page:String(page), limit:String(pageSize)});
      for (const [key, value] of Object.entries(savedFilters)) if (value) params.set(key, value);
      try {
        const data = await fetchData(`/api/match/searches/${search.value}/candidates?${params}`);
        if (token !== sequence) return;
        if (page > 1 && !data.items.length && data.count) { page = Math.ceil(data.count / data.limit); return loadResults(); }
        $('[data-results-status]').hidden = true;
        results = data;
        if (!data.items.some(item => item.id === selection)) selection = '';
      } catch (error) {
        if (token !== sequence || controller.signal.aborted) return;
        results = undefined;
        $('[data-results-status]').textContent = error.message === 'invalid_age_range' ? 'A faixa de idade está invertida.' : 'Não foi possível carregar os candidatos. Recarregue a busca.';
        $('[data-results-status]').hidden = false;
      }
      loading = false;
      renderRows();
    }

    async function refresh() {
      try {
        const fresh = await fetchData('/api/match/searches');
        if (controller.signal.aborted || (state?.revision === fresh.revision && results)) return;
        state = fresh;
        showMetrics(fresh);
        search.innerHTML = '<option value="">Selecione uma busca</option>' + fresh.searches.map(item =>
          `<option value="${esc(item.id)}">${esc(item.name || item.code)} · ${esc(item.occurredAt ? new Date(item.occurredAt).toLocaleString(window.RelifeI18n?.locale || 'pt-BR') : item.id.slice(0,8))}</option>`
        ).join('');
        const linkedSearch = requestedSearch;
        search.value = linkedSearch || settings.search;
        requestedSearch = null;
        const unavailable = Boolean(linkedSearch && !search.value);
        if (!search.value && fresh.searches.length) search.value = fresh.searches[0].id;
        if (search.value !== settings.search) page = 1;
        settings.search = search.value;
        $('[data-history]').hidden = !fresh.history.length;
        $('[data-history]').innerHTML = fresh.history.map(item => `<article class="operational-candidate">
          <p>${esc(item.person_code)} → ${esc(item.candidate_code)} · ${esc(({confirmed:'Confirmado', retracted:'Revertido', contested:'Contestado'})[item.state] || item.state)}</p>
          <p>${esc(item.reason)} · ${esc(item.source)} · ${esc(item.confirmed_at)}</p>
          <details><summary>Decisões e fontes</summary><ul>${item.decisions.map(entry=>
            `<li>${esc(entry.status)} · ${esc(entry.reason)} · ${esc(entry.source.supplied_by)} · ${esc(entry.operator_id)} · ${esc(entry.decided_at)}</li>`).join('')}</ul></details>
          ${item.state === 'confirmed' ? `<button type="button" data-contest="${esc(item.id)}">Contestar</button>` : ''}
          ${['confirmed','contested'].includes(item.state) ? `<button type="button" data-reverse="${esc(item.id)}">Reverter vínculo</button>` : ''}
        </article>`).join('') || '<p>Nenhum vínculo registrado.</p>';
        const status = $('[data-status]');
        status.hidden = !unavailable;
        if (unavailable) status.textContent = search.value
          ? 'A busca da notificação não está disponível. Outra busca ativa foi aberta.'
          : 'A busca da notificação não está disponível e não há outra busca ativa.';
        await loadResults();
      } catch (error) {
        if (!controller.signal.aborted) {
          showMetrics(null);
            $('[data-status]').hidden = false;
          $('[data-status]').textContent = 'Não foi possível consultar as buscas operacionais.';
        }
      }
    }

    async function openDecision(url, title, summary, body = {}) {
      try {
        const operators = await fetchData('/api/operators');
        if (controller.signal.aborted) return;
        decision.reset();
        decision.elements.operator_id.innerHTML = '<option value="">Selecione</option>' + operators.map(operator =>
          `<option value="${esc(operator.id)}">${esc(operator.declared_name)}</option>`).join('');
        pendingDecision = {url, body, key:null, fingerprint:null};
        $('[data-decision-title]').textContent = title;
        $('[data-decision-summary]').textContent = summary;
        $('[data-decision-status]').textContent = '';
        dialog.showModal();
      } catch (error) {
        if (!controller.signal.aborted) {
          $('[data-status]').hidden = false;
          $('[data-status]').textContent = 'Não foi possível consultar os operadores.';
        }
      }
    }

    filters.addEventListener('change', event => {
      if (!event.target.matches('[data-match-filter]')) return;
      for (const input of filterInputs) savedFilters[input.name] = input.value;
      page = 1;
      void loadResults();
    });
    $('[data-action="clear-filters"]').addEventListener('click', () => {
      for (const input of filterInputs) {
        delete savedFilters[input.name];
        input.value = '';
      }
      page = 1;
      void loadResults();
    });
    $('[data-action="query"]').addEventListener('click', () => $('[data-query-dialog]').showModal());
    auto.addEventListener('change', () => { settings.auto = auto.checked; page = 1; void loadResults(); });
    search.addEventListener('change', () => {
      settings.search = search.value;
      selection = '';
      page = 1;
      void loadResults();
    });
    $('[data-results]').addEventListener('click', event => {
      const button = event.target.closest('[data-candidate]');
      if (!button || loading) return;
      selection = button.dataset.candidate;
      for (const card of $('[data-results]').querySelectorAll('[data-candidate]')) {
        const selected = card === button;
        card.classList.toggle('selected', selected);
        card.setAttribute('aria-pressed', String(selected));
      }
      $('[data-apply]').disabled = false;
      renderComparison();
    });
    $('[data-page-size]').addEventListener('change', event => { pageSize = Number(event.target.value); page = 1; void loadResults(); });
    $('[data-prev]').addEventListener('click', () => { page--; void loadResults(); });
    $('[data-next]').addEventListener('click', () => { page++; void loadResults(); });
    $('[data-ai]').addEventListener('click', () => {
      const payload = root.relifeMatchContext();
      if (payload && parent !== window) parent.postMessage({type:'relife.match.askAI', payload}, location.origin);
    });
    $('[data-apply]').addEventListener('click', () => {
      const candidate = results?.items.find(item => item.id === selection);
      if (!candidate || loading) return;
      void openDecision(`/api/match/searches/${search.value}/confirm`, 'Apply Match',
        `${name(results.target)} (${results.target.code}) ↔ ${name(candidate)} (${candidate.code}). Confirme o vínculo para encerrar esta busca.`,
        {candidate_id:candidate.id});
    });
    $('[data-history]').addEventListener('click', event => {
      const {reverse:id, contest} = event.target.dataset;
      if (contest) void openDecision(`/api/match/decisions/${contest}/contest`, 'Contestar vínculo',
        'A contestação ficará no histórico e retirará a confirmação deste vínculo.');
      if (id) void openDecision(`/api/match/decisions/${id}/reverse`, 'Reverter vínculo',
        'A decisão ficará no histórico. A busca voltará a aparecer se ainda se aplicar.');
    });
    $('[data-cancel]').addEventListener('click', () => {
      if (!decision.querySelector('[type="submit"]').disabled) dialog.close();
    });
    dialog.addEventListener('cancel', event => {
      if (decision.querySelector('[type="submit"]').disabled) event.preventDefault();
    });
    decision.addEventListener('submit', async event => {
      event.preventDefault();
      const submission = {...pendingDecision.body, ...Object.fromEntries(new FormData(decision))};
      const fingerprint = JSON.stringify(submission);
      if (pendingDecision.fingerprint !== fingerprint) {
        pendingDecision.fingerprint = fingerprint;
        pendingDecision.key = crypto.randomUUID();
      }
      const button = decision.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await fetchData(pendingDecision.url, {
          method:'POST', headers:{'Content-Type':'application/json', 'Idempotency-Key':pendingDecision.key},
          body:fingerprint
        });
        dialog.close();
        $('[data-status]').hidden = false;
        $('[data-status]').textContent = 'Decisão registrada.';
        await refresh();
      } catch (error) {
        if (!controller.signal.aborted) $('[data-decision-status]').textContent =
          error.message === 'inactive_search' ? 'A busca foi alterada ou encerrada. Feche e atualize os resultados.'
            : 'Resposta sem confirmação. Você pode repetir o envio.';
      } finally {
        button.disabled = false;
      }
    });
    root.relifeMatchContext = () => {
      if (!results || loading) return null;
      const item = person => ({code:person.code, name:person.name, age:person.age,
        statuses:person.statuses, evidence:person.evidence?.map(e=>({field:e.field, state:e.state, points:e.points}))});
      return {type:'matchSearch', source:'Relate operational Match', synthetic:false,
        case:item(results.target), searchId:search.value, page:results.page,
        counts:{shown:results.items.length, returned:results.count, total:results.total},
        filters:{...savedFilters, auto:auto.checked},
        partial:results.items.length < results.count, candidates:results.items.map(item),
        selectedCandidate:results.items.find(person=>person.id === selection)?.code ?? null};
    };
    void refresh();
    const timer = setInterval(() => { if (!dialog.open && !document.hidden) void refresh(); }, 10000);
    return () => { clearInterval(timer); controller.abort(); };
  }

  const stop = mount(document.querySelector('[data-operational-host]'));
  window.addEventListener('pagehide', stop, {once:true});
})();
