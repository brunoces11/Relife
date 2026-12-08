(() => {
  'use strict';

  const statuses = {CARE:'Atendimento', INTA:'Acolhimento', HOME:'Desabrigado', DISC:'Alta',
    DECE:'Óbito', UNID:'Não identificado', MISS:'Desaparecido'};
  const traits = {name:'Nome', age:'Idade', sex:'Sexo', gender:'Gênero', hair:'Cabelo', eyes:'Olhos',
    glass:'Óculos', build:'Porte', clothing:'Vestimenta', height_cm:'Altura (cm)',
    weight_kg:'Peso (kg)', location:'Localidade', verified_match:'Vínculo anterior confirmado'};
  const outcomes = {similar:'Compatível', different:'Divergente', missing:'Sem informação', neutral:'Sem peso'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[ch]);
  const name = person => person.name || 'Sem nome identificado';
  const initials = person => person.name?.split(/\s+/).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'NI';
  const age = ({informed, estimated_min, estimated_max}) => informed ?? `${estimated_min}–${estimated_max}`;
  const format = value => Array.isArray(value) ? [...new Set(value)].join('–')
    : typeof value === 'boolean' ? value ? 'Sim' : 'Não'
    : value?.minimum != null ? [...new Set([value.minimum, value.maximum])].join('–') : value;
  const savedFilters = {};
  let settings = {auto:true, search:''};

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
    let results, selection = '', state, sequence = 0, page = 1, loading = false;
    let pendingDecision = null;
    host.innerHTML = `<section class="operational-match">
      <header class="page-intro"><div><h1>Match</h1><p>Buscas operacionais</p></div><a class="button outlined" href="/#conform?demo=1" target="_parent">Demonstração</a></header>
      <div class="match-layout">
        <aside class="panel match-profile" aria-label="Find People">
          <label>Busca ativa<select data-search><option value="">Carregando…</option></select></label>
          <div data-target></div>
          <button class="button" type="button" data-apply disabled>Apply Match</button>
          <p data-status role="status" aria-live="polite"></p>
        </aside>
        <section class="match-results" aria-label="Results">
          <form data-filters>
            <div class="panel match-filters">
              <div class="match-auto"><label for="operational-auto">Auto Mode <span data-mode></span></label><input id="operational-auto" type="checkbox" role="switch" data-auto></div>
              <label class="match-filter"><span>Status</span><select name="status"><option value="">Todos os status</option>${Object.entries(statuses).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label>
              <div class="match-filter-actions">
                <button class="button outlined" type="reset">Clear filters</button>
                <button class="button outlined" type="button" data-ai disabled>Ask AI</button>
              </div>
            </div>
            <details class="panel operational-filter-details">
              <summary>Mais filtros</summary>
              <div class="operational-filters">
              <label>Nome, código ou descrição<input name="q" maxlength="100" type="search"></label>
              <label>Localidade<input name="locality" maxlength="100" type="search"></label>
              <label>Idade mínima<input name="min_age" type="number" min="0" max="130"></label>
              <label>Idade máxima<input name="max_age" type="number" min="0" max="130"></label>
              <label>Característica<select name="trait"><option value="">Todas</option>${Object.entries(traits).filter(([key])=>!['name','age','location','verified_match'].includes(key)).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label>
              <label>Valor da característica<input name="value" maxlength="100" placeholder="Use sim/não para óculos"></label>
              </div>
              <button class="button outlined" type="submit">Filtrar</button>
            </details>
          </form>
          <div class="match-results-heading"><h2>Results</h2><p class="match-result-count" data-count role="status"></p></div>
          <div class="match-candidate-grid" data-results></div>
          <div class="match-review" data-comparison></div>
          <div data-pagination hidden><button type="button" data-prev>Anterior</button> <button type="button" data-next>Próxima</button></div>
        </section>
      </div>
      <details class="panel operational-history"><summary>Histórico de vínculos</summary><div data-history></div></details>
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
    const $ = selector => root.querySelector(selector);
    const search = $('[data-search]');
    const filters = $('[data-filters]');
    const auto = $('[data-auto]');
    const dialog = $('[data-decision]');
    const decision = $('[data-decision-form]');
    auto.checked = settings.auto;
    for (const [key, value] of Object.entries(savedFilters)) filters.elements[key].value = value;
    const fetchData = (url, options) => request(url, {signal:controller.signal, ...options});

    function showMetrics(metrics) {
      if (parent !== window) parent.postMessage({type:'relife.match.metrics', metrics}, location.origin);
    }

    function renderComparison() {
      const candidate = results?.items.find(item => item.id === selection);
      $('[data-comparison]').innerHTML = candidate ? `<section class="panel operational-history">
        <h2>Comparação · ${esc(name(candidate))}</h2>
        <p>${esc(candidate.statuses.map(code=>statuses[code]).join(' · ') || 'Situação não informada')}</p>
        ${candidate.location ? `<p>Local relatado: ${esc(candidate.location)}${candidate.observed_at ? ' · ' + esc(new Date(candidate.observed_at).toLocaleString('pt-BR')) : ' · data não informada'}</p>` : ''}
        ${candidate.source?.supplied_by ? `<p>Fonte: ${esc(candidate.source.supplied_by)}</p>` : ''}
        <ul>${candidate.evidence.map(e => `<li>${esc(traits[e.field])}: ${esc(outcomes[e.state])}
          ${e.state === 'missing' ? '' : ` · ${esc(format(e.target))} / ${esc(format(e.candidate))}`}
          ${e.candidate_source?.source?.supplied_by ? ` · ${esc(e.candidate_source.source.supplied_by)}` : ''}</li>`).join('')}</ul>
      </section>` : '';
    }

    function renderRows() {
      $('[data-mode]').textContent = auto.checked ? 'ON' : 'OFF';
      $('[data-apply]').disabled = loading || !selection;
      $('[data-ai]').disabled = loading || !results;
      $('[data-pagination]').hidden = !results || results.count <= results.limit;
      if (!results) {
        $('[data-target]').textContent = '';
        $('[data-results]').textContent = '';
        renderComparison();
        return;
      }
      const target = results.target;
      $('[data-target]').innerHTML = `<div class="match-profile-portrait"><span aria-hidden="true">${esc(initials(target))}</span></div>
        <div class="match-profile-heading"><h2>${esc(name(target))}</h2><p>${esc(target.code)}</p></div>
        <dl class="match-profile-facts"><div><dt>Idade</dt><dd>${esc(age(target.age))} anos</dd></div>
          <div><dt>Último local relatado</dt><dd>${esc(target.location || 'Não informado')}</dd></div></dl>`;
      $('[data-count]').textContent = `${results.items.length} nesta página · ${results.count} retornados de ${results.total} considerados`;
      $('[data-prev]').disabled = page <= 1;
      $('[data-next]').disabled = page * results.limit >= results.count;
      $('[data-results]').innerHTML = results.items.length ? results.items.map(item => `<button type="button"
        class="match-candidate${selection === item.id ? ' selected' : ''}" data-candidate="${esc(item.id)}"
        aria-pressed="${selection === item.id}" aria-label="Selecionar ${esc(name(item))}, ${esc(item.code)}">
        <span class="match-candidate-photo match-photo-empty" aria-hidden="true">${esc(initials(item))}</span>
        <span class="match-card-details">
          <span class="match-card-status">${esc(item.statuses.map(code=>statuses[code]).join(' · ') || 'Situação não informada')}</span>
          <strong>${esc(name(item))}</strong><small>${esc(item.code)}</small>
          <span class="match-card-facts">${esc(age(item.age))} anos ${auto.checked ? ` · ${esc(item.score)} pontos` : ''}</span>
        </span></button>`).join('') : '<p>Nenhum candidato para os critérios atuais.</p>';
      renderComparison();
    }

    async function loadResults() {
      const token = ++sequence;
      loading = Boolean(search.value);
      $('[data-mode]').textContent = auto.checked ? 'ON' : 'OFF';
      $('[data-apply]').disabled = true;
      $('[data-ai]').disabled = true;
      if (!search.value) {
        results = undefined;
        selection = '';
        $('[data-count]').textContent = 'Nenhuma busca ativa selecionada.';
        renderRows();
        return;
      }
      $('[data-count]').textContent = 'Carregando candidatos…';
      const params = new URLSearchParams({auto:String(auto.checked), page:String(page)});
      for (const [key, value] of Object.entries(savedFilters)) if (value) params.set(key, value);
      try {
        const data = await fetchData(`/api/match/searches/${search.value}/candidates?${params}`);
        if (token !== sequence) return;
        results = data;
        if (!data.items.some(item => item.id === selection)) selection = '';
      } catch (error) {
        if (token !== sequence || controller.signal.aborted) return;
        results = undefined;
        $('[data-count]').textContent = error.message === 'invalid_age_range' ? 'A faixa de idade está invertida.' : 'Não foi possível carregar os candidatos. Recarregue a busca.';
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
          `<option value="${esc(item.id)}">${esc(item.name || item.code)} · ${esc(item.occurredAt ? new Date(item.occurredAt).toLocaleString('pt-BR') : item.id.slice(0,8))}</option>`
        ).join('');
        search.value = settings.search;
        if (!search.value && fresh.searches.length) search.value = fresh.searches[0].id;
        if (search.value !== settings.search) page = 1;
        settings.search = search.value;
        $('[data-history]').innerHTML = fresh.history.map(item => `<article class="operational-candidate">
          <p>${esc(item.person_code)} → ${esc(item.candidate_code)} · ${esc(({confirmed:'Confirmado', retracted:'Revertido', contested:'Contestado'})[item.state] || item.state)}</p>
          <p>${esc(item.reason)} · ${esc(item.source)} · ${esc(item.confirmed_at)}</p>
          <details><summary>Decisões e fontes</summary><ul>${item.decisions.map(entry=>
            `<li>${esc(entry.status)} · ${esc(entry.reason)} · ${esc(entry.source.supplied_by)} · ${esc(entry.operator_id)} · ${esc(entry.decided_at)}</li>`).join('')}</ul></details>
          ${item.state === 'confirmed' ? `<button type="button" data-contest="${esc(item.id)}">Contestar</button>` : ''}
          ${['confirmed','contested'].includes(item.state) ? `<button type="button" data-reverse="${esc(item.id)}">Reverter vínculo</button>` : ''}
        </article>`).join('') || '<p>Nenhum vínculo registrado.</p>';
        await loadResults();
      } catch (error) {
        if (!controller.signal.aborted) {
          showMetrics(null);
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
        if (!controller.signal.aborted) $('[data-status]').textContent = 'Não foi possível consultar os operadores.';
      }
    }

    filters.addEventListener('submit', event => {
      event.preventDefault();
      Object.assign(savedFilters, Object.fromEntries(new FormData(filters)));
      page = 1;
      void loadResults();
    });
    filters.addEventListener('reset', event => {
      event.preventDefault();
      for (const key of Object.keys(savedFilters)) delete savedFilters[key];
      for (const input of filters.elements) if (input.name) input.value = '';
      page = 1;
      void loadResults();
    });
    auto.addEventListener('change', () => { settings.auto = auto.checked; page = 1; void loadResults(); });
    search.addEventListener('change', () => {
      settings.search = search.value;
      selection = '';
      page = 1;
      void loadResults();
    });
    filters.elements.status.addEventListener('change', () => filters.requestSubmit());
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
