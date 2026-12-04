(() => {
  'use strict';
  const avatar = '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="23" r="11"/><path d="M12 58c1-13 8-20 20-20s19 7 20 20"/></svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
  const identity = person => person.identification ? 'Identificada posteriormente' : person.initial?.name ? 'Nome informado' : 'Não identificada';
  const fields = person => (person.reference || '').split(' | ');
  const count = value => value.toLocaleString('pt-BR');
  const pageSize = 35;

  function mount(root) {
    const state = {people: [], filtered: [], page: 0, selected: null, request: 0, detailRequest: 0};
    root.className = 'people-dashboard';
    root.innerHTML = `<header class="people-heading"><div><span class="people-eyebrow">RELIFE · VISÃO DA OPERAÇÃO</span><h1>Pessoas</h1><p>Acompanhe os cadastros reunidos na operação.</p></div><button type="button" class="people-refresh">Atualizar</button></header>
      <p class="people-notice">Demonstração pública: use somente dados fictícios. Cadastros podem ser consultados por visitantes.</p>
      <div class="people-layout"><section class="people-gallery" aria-labelledby="people-gallery-title"><div class="people-section-heading"><div><h2 id="people-gallery-title">Pessoas registradas</h2><p data-gallery-count>Carregando cadastros…</p></div></div><label class="people-search"><span class="people-sr-only">Buscar por nome, descrição ou código</span><input type="search" placeholder="Buscar por nome ou código" autocomplete="off"></label><div class="people-grid" aria-label="Selecione uma pessoa"></div><p class="people-message" role="status"></p><div class="people-pager" hidden><button type="button" data-page="prev">Anterior</button><span></span><button type="button" data-page="next">Próxima</button></div></section>
      <div class="people-overview"><section class="people-detail" aria-labelledby="people-detail-title"><div class="people-detail-heading"><div><span class="people-eyebrow">CADASTRO SELECIONADO</span><h2 id="people-detail-title">Detalhes da pessoa</h2></div></div><div data-person-detail aria-live="polite"><p class="people-placeholder">Selecione uma pessoa na grade para ver seus detalhes.</p></div></section><section class="people-metrics" aria-labelledby="people-metrics-title"><div class="people-section-heading"><div><span class="people-eyebrow">VISÃO GERAL</span><h2 id="people-metrics-title">Números da operação</h2></div></div><div class="people-metric-grid"><div><span>Pessoas assistidas</span><strong>—</strong></div><div><span>Pessoas que tiveram alta</span><strong>—</strong></div><div><span>Pessoas desabrigadas</span><strong>—</strong></div><div><span>Pessoas desaparecidas</span><strong>—</strong></div><div><span>Pessoas identificadas</span><strong data-identified>—</strong></div><div><span>Pessoas que tiveram óbito</span><strong>—</strong></div></div><p class="people-metrics-note">Os indicadores sem dados estruturados aparecem como indisponíveis. Identificadas: cadastros com nome informado ou identificado posteriormente.</p></section></div></div>`;
    const grid = root.querySelector('.people-grid');
    const message = root.querySelector('.people-message');
    const pager = root.querySelector('.people-pager');
    const detail = root.querySelector('[data-person-detail]');

    function renderGrid() {
      const pages = Math.max(1, Math.ceil(state.filtered.length / pageSize));
      state.page = Math.min(state.page, pages - 1);
      const visible = state.filtered.slice(state.page * pageSize, (state.page + 1) * pageSize);
      grid.innerHTML = visible.map(person => `<button type="button" class="people-tile${person.id === state.selected ? ' is-selected' : ''}" data-person-id="${esc(person.id)}" aria-label="${esc(person.reference)}" aria-pressed="${person.id === state.selected}" title="${esc(person.reference)}">${avatar}</button>`).join('');
      root.querySelector('[data-gallery-count]').textContent = `${count(state.filtered.length)} ${state.filtered.length === 1 ? 'cadastro' : 'cadastros'}${state.filtered.length !== state.people.length ? ` · ${count(state.people.length)} no total` : ''}`;
      message.textContent = state.filtered.length ? '' : (state.people.length ? 'Nenhuma pessoa encontrada.' : 'Nenhum cadastro disponível.');
      pager.hidden = pages <= 1;
      pager.querySelector('span').textContent = `Página ${state.page + 1} de ${pages}`;
      pager.querySelector('[data-page="prev"]').disabled = state.page === 0;
      pager.querySelector('[data-page="next"]').disabled = state.page >= pages - 1;
    }
    function filter() {
      const query = root.querySelector('input[type="search"]').value.trim().toLocaleLowerCase('pt-BR');
      state.filtered = state.people.filter(person => person.reference?.toLocaleLowerCase('pt-BR').includes(query));
      state.page = 0;
      renderGrid();
    }
    async function load() {
      const token = ++state.request;
      ++state.detailRequest;
      message.textContent = 'Carregando cadastros…';
      try {
        const response = await fetch('/api/people', {cache: 'no-store'});
        if (!response.ok) throw new Error('Falha ao consultar pessoas');
        const people = await response.json();
        if (!Array.isArray(people)) throw new Error('Resposta inválida');
        if (!root.isConnected || token !== state.request) return;
        state.people = people;
        root.querySelector('[data-identified]').textContent = count(people.filter(person => person.initial?.name || person.identification).length);
        if (state.selected && !people.some(person => person.id === state.selected)) {
          state.selected = null;
          detail.innerHTML = '<p class="people-placeholder">Selecione uma pessoa na grade para ver seus detalhes.</p>';
        }
        filter();
        if (state.selected) select(state.selected);
      } catch (_) {
        if (!root.isConnected || token !== state.request) return;
        state.people = []; state.filtered = []; state.selected = null;
        grid.replaceChildren(); pager.hidden = true;
        root.querySelector('[data-gallery-count]').textContent = 'Cadastros indisponíveis';
        root.querySelector('[data-identified]').textContent = '—';
        detail.innerHTML = '<p class="people-placeholder">Os detalhes estão indisponíveis.</p>';
        message.textContent = 'Não foi possível carregar os cadastros. Verifique a conexão e tente atualizar.';
      }
    }
    async function select(id) {
      const token = ++state.detailRequest;
      state.selected = id;
      renderGrid();
      detail.innerHTML = '<p class="people-placeholder">Carregando detalhes…</p>';
      try {
        const response = await fetch(`/api/people/${encodeURIComponent(id)}`, {cache: 'no-store'});
        if (!response.ok) throw new Error('Falha ao consultar cadastro');
        const data = await response.json();
        if (!root.isConnected || state.selected !== id || token !== state.detailRequest) return;
        const person = data.person;
        const [, name, age] = fields(person);
        const records = [...data.records].sort((a, b) => b.received_at.localeCompare(a.received_at));
        const last = records[0];
        detail.innerHTML = `<div class="people-profile"><div class="people-profile-avatar">${avatar}</div><div class="people-profile-main"><span class="people-identity">${esc(identity(person))}</span><h3>${esc(name || 'Nome não informado')}</h3><p>${esc(person.code)}</p><dl><div><dt>Idade ou faixa</dt><dd>${esc(age || 'Não informada')}</dd></div><div><dt>Registros</dt><dd>${count(records.length)}</dd></div><div><dt>Último relato recebido</dt><dd>${last ? esc(new Date(last.received_at).toLocaleString('pt-BR')) : 'Não informado'}</dd></div></dl></div></div><p class="people-photo-note">Foto de perfil não identificada nos dados disponíveis.</p>`;
      } catch (_) {
        if (root.isConnected && state.selected === id && token === state.detailRequest) detail.innerHTML = '<p class="people-placeholder">Não foi possível carregar os detalhes deste cadastro.</p>';
      }
    }
    root.querySelector('.people-refresh').addEventListener('click', load);
    root.querySelector('input[type="search"]').addEventListener('input', filter);
    grid.addEventListener('click', event => { const button = event.target.closest('[data-person-id]'); if (button) select(button.dataset.personId); });
    pager.addEventListener('click', event => { const button = event.target.closest('[data-page]'); if (!button) return; state.page += button.dataset.page === 'next' ? 1 : -1; renderGrid(); });
    load();
  }
  window.RelifePeople = {mount};
})();
