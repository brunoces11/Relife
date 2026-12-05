(() => {
  'use strict';
  const avatar = '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="23" r="11"/><path d="M12 58c1-13 8-20 20-20s19 7 20 20"/></svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
  const count = value => value.toLocaleString('pt-BR');
  const pageSize = 60;

  function mount(root) {
    const state = {people: [], page: 0, selected: null, request: 0, loaded: false,
      examples: null, loading: true, error: null};
    root.className = 'people-dashboard';
    root.innerHTML = `<header class="people-heading"><div><h1>Pessoas Assistidas</h1><p>Acompanhe os cadastros reunidos na operação.</p></div><button type="button" class="people-refresh">Atualizar</button></header>
      <div class="people-layout"><section class="people-gallery" aria-label="Pessoas"><div class="people-grid" aria-label="Selecione uma pessoa"></div><p class="people-photo-note" data-people-status role="status"></p><p class="people-preview-note" hidden>Dados de demonstração persistidos no Relate.</p><div class="people-pager" hidden><button type="button" data-page="prev">Anterior</button><span></span><button type="button" data-page="next">Próxima</button></div></section>
      <div class="people-overview"><section class="people-detail" aria-labelledby="people-detail-title"><div class="people-detail-heading"><div><span class="people-eyebrow">CADASTRO SELECIONADO</span><h2 id="people-detail-title">Detalhes da pessoa</h2></div></div><div data-person-detail aria-live="polite"><p class="people-placeholder">Carregando cadastros…</p></div></section><section class="people-metrics" aria-labelledby="people-metrics-title"><div class="people-section-heading"><div><span class="people-eyebrow">VISÃO GERAL</span><h2 id="people-metrics-title">Números da operação</h2></div></div><div class="people-metric-grid"><div><span>Pessoas cadastradas</span><strong data-metric="assisted">—</strong></div><div><span>Pessoas que tiveram alta</span><strong data-metric="discharged">—</strong></div><div><span>Pessoas desabrigadas</span><strong data-metric="homeless">—</strong></div><div><span>Pessoas desaparecidas</span><strong data-metric="missing">—</strong></div><div><span>Pessoas identificadas</span><strong data-metric="identified">—</strong></div><div><span>Pessoas que tiveram óbito</span><strong data-metric="deceased">—</strong></div></div><p class="people-metrics-note" data-metrics-note></p></section></div></div>`;

    const grid = root.querySelector('.people-grid');
    const previewNote = root.querySelector('.people-preview-note');
    const pager = root.querySelector('.people-pager');
    const detail = root.querySelector('[data-person-detail]');
    const status = root.querySelector('[data-people-status]');
    const refresh = root.querySelector('.people-refresh');
    pager.hidden = true;
    previewNote.hidden = true;
    grid.setAttribute('data-source', '/api/people');
    grid.setAttribute('data-chat-context', 'people');
    grid.relifeChatContext = () => ({type: 'peopleRecords', source: '/api/people',
      collection: 'Person', authenticity: 'unknown', loading: state.loading, error: state.error,
      total: state.loaded ? state.people.length : null, page: state.page + 1,
      selected: state.people.find(person => person.id === state.selected) || null,
      situationDataAvailable: false,
      limitation: 'The separate demonstration metrics do not describe these registered people.'});

    function normalize(person) {
      if (typeof person?.id !== 'string' || typeof person.reference !== 'string' || !person.initial) {
        throw new Error('Cadastro inválido');
      }
      const parts = person.reference.split(' | ');
      if (parts.length !== 3) throw new Error('Referência inválida');
      return {id: person.id, code: person.code, reference: person.reference,
        name: parts[1], age: parts[2], identified: Boolean(person.initial.name || person.identification?.name),
        image: null, situation: 'Não informada de forma estruturada'};
    }

    function renderMetrics() {
      const people = state.people;
      const values = {
        assisted: state.loaded ? people.length : null,
        discharged: state.examples?.filter(person => person.situation === 'Alta').length ?? null,
        homeless: state.examples?.filter(person => person.situation === 'Desabrigada').length ?? null,
        missing: state.examples?.filter(person => person.situation === 'Desaparecida').length ?? null,
        identified: state.loaded ? people.filter(person => person.identified).length : null,
        deceased: state.examples?.filter(person => person.situation === 'Óbito').length ?? null
      };
      for (const key of Object.keys(values)) {
        const metric = root.querySelector(`[data-metric="${key}"]`);
        const example = !['assisted', 'identified'].includes(key);
        metric.textContent = values[key] === null ? '—' : `${example ? 'Exemplo: ' : ''}${count(values[key])}`;
        metric.setAttribute('data-source', example ? '/api/dashboard/people' : '/api/people');
        metric.setAttribute('data-synthetic', String(example));
      }
      root.querySelector('[data-metrics-note]').textContent = 'Total de cadastros e identificação vêm da operação. Alta, desabrigo, desaparecimento e óbito são exemplos ilustrativos, sem vínculo com estes cadastros.';
    }
    function renderGrid() {
      const pages = Math.max(1, Math.ceil(state.people.length / pageSize));
      state.page = Math.min(state.page, pages - 1);
      const visible = state.people.slice(state.page * pageSize, (state.page + 1) * pageSize);
      grid.innerHTML = visible.map(person => `<button type="button" class="people-tile${person.image ? ' has-photo' : ''}${person.id === state.selected ? ' is-selected' : ''}" data-person-id="${esc(person.id)}" aria-label="${esc(person.reference)}" aria-pressed="${person.id === state.selected}" title="${esc(person.reference)}">${person.image ? `<img src="${esc(person.image)}" alt="">` : avatar}</button>`).join('');
      previewNote.hidden = true;
      pager.hidden = pages <= 1;
      pager.querySelector('span').textContent = `Página ${state.page + 1} de ${pages}`;
      pager.querySelector('[data-page="prev"]').disabled = state.page === 0;
      pager.querySelector('[data-page="next"]').disabled = state.page >= pages - 1;
    }
    function select(id) {
      const person = state.people.find(item => item.id === id);
      if (!person) return;
      state.selected = id;
      renderGrid();
      detail.innerHTML = `<div class="people-profile"><div class="people-profile-avatar">${avatar}</div><div class="people-profile-main"><span class="people-identity">CADASTRO DA OPERAÇÃO</span><h3>${esc(person.name)}</h3><p>${esc(person.reference)}</p><dl><div><dt>Idade / faixa registrada</dt><dd>${esc(person.age)}</dd></div><div><dt>Identificação</dt><dd>${person.identified ? 'Nome informado' : 'Não identificada'}</dd></div><div><dt>Situação</dt><dd>${esc(person.situation)}</dd></div></dl></div></div>`;
    }
    async function load() {
      const token = ++state.request;
      state.loading = true;
      state.error = null;
      refresh.disabled = true;
      grid.setAttribute('aria-busy', 'true');
      status.hidden = false;
      status.textContent = 'Carregando pessoas…';
      try {
        const read = async url => {
          const response = await fetch(url, {cache: 'no-store'});
          if (!response.ok) throw new Error('Falha ao consultar os dados');
          return response.json();
        };
        const [operation, examples] = await Promise.allSettled([read('/api/people'), read('/api/dashboard/people')]);
        if (!root.isConnected || token !== state.request) return;
        state.examples = examples.status === 'fulfilled' && examples.value?.synthetic === true && Array.isArray(examples.value.people)
          ? examples.value.people : null;
        if (operation.status !== 'fulfilled' || !Array.isArray(operation.value)) throw new Error('Cadastros indisponíveis');
        const people = operation.value.map(normalize);
        state.people = people;
        state.loaded = true;
        state.page = 0;
        state.selected = state.people.some(person => person.id === state.selected)
          ? state.selected : state.people[0]?.id || null;
        renderMetrics();
        renderGrid();
        if (state.selected) select(state.selected);
        else detail.innerHTML = '<p class="people-placeholder">Nenhuma pessoa disponível.</p>';
        status.textContent = state.people.length ? '' : 'Nenhuma pessoa disponível.';
        status.hidden = state.people.length > 0;
      } catch (_) {
        if (!root.isConnected || token !== state.request) return;
        state.error = 'people_unavailable';
        renderMetrics();
        status.textContent = 'Não foi possível carregar os dados. Clique em Atualizar para tentar novamente.';
        if (!state.people.length) detail.innerHTML = '<p class="people-placeholder">Dados indisponíveis.</p>';
      } finally {
        if (root.isConnected && token === state.request) {
          state.loading = false;
          refresh.disabled = false;
          grid.setAttribute('aria-busy', 'false');
        }
      }
    }
    refresh.addEventListener('click', load);
    grid.addEventListener('click', event => { const button = event.target.closest('[data-person-id]'); if (button) select(button.dataset.personId); });
    pager.addEventListener('click', event => { const button = event.target.closest('[data-page]'); if (!button) return; state.page += button.dataset.page === 'next' ? 1 : -1; renderGrid(); });
    renderMetrics();
    load();
  }
  window.RelifePeople = {mount};
})();
