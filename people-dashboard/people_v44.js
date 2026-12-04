(() => {
  'use strict';
  const avatar = '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="23" r="11"/><path d="M12 58c1-13 8-20 20-20s19 7 20 20"/></svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
  const identity = person => person.identification ? 'Identificada posteriormente' : person.initial?.name ? 'Nome informado' : 'Não identificada';
  const fields = person => (person.reference || '').split(' | ');
  const count = value => value.toLocaleString('pt-BR');
  const pageSize = 60;

  function mount(root) {
    const state = {people: [], filtered: [], page: 0, selected: null, request: 0, detailRequest: 0, preview: false};
    const situations = ['Em acompanhamento', 'Alta', 'Desabrigada', 'Desaparecida', 'Óbito'];
    // Retratos de demonstração: https://randomuser.me/photos e https://randomuser.me/copyright
    // Distribuição sorteada uma vez; mantém a mesma pessoa na grade e no detalhe.
    const previewPhotos = new Map([
      [0, "./people-dashboard/portraits/women-42.jpg"],
      [3, "./people-dashboard/portraits/women-78.jpg"],
      [4, "./people-dashboard/portraits/men-26.jpg"],
      [7, "./people-dashboard/portraits/women-37.jpg"],
      [9, "./people-dashboard/portraits/women-49.jpg"],
      [10, "./people-dashboard/portraits/women-31.jpg"],
      [13, "./people-dashboard/portraits/women-30.jpg"],
      [15, "./people-dashboard/portraits/men-89.jpg"],
      [16, "./people-dashboard/portraits/women-76.jpg"],
      [17, "./people-dashboard/portraits/women-74.jpg"],
      [20, "./people-dashboard/portraits/men-73.jpg"],
      [22, "./people-dashboard/portraits/men-51.jpg"],
      [23, "./people-dashboard/portraits/men-78.jpg"],
      [24, "./people-dashboard/portraits/men-38.jpg"],
      [25, "./people-dashboard/portraits/women-47.jpg"],
      [27, "./people-dashboard/portraits/women-62.jpg"],
      [28, "./people-dashboard/portraits/men-31.jpg"],
      [30, "./people-dashboard/portraits/men-57.jpg"],
      [31, "./people-dashboard/portraits/men-12.jpg"],
      [33, "./people-dashboard/portraits/men-40.jpg"],
      [35, "./people-dashboard/portraits/men-96.jpg"],
      [38, "./people-dashboard/portraits/men-21.jpg"],
      [39, "./people-dashboard/portraits/men-27.jpg"],
      [40, "./people-dashboard/portraits/women-10.jpg"],
      [44, "./people-dashboard/portraits/women-85.jpg"],
      [45, "./people-dashboard/portraits/women-41.jpg"],
      [46, "./people-dashboard/portraits/women-65.jpg"],
      [48, "./people-dashboard/portraits/men-18.jpg"],
      [53, "./people-dashboard/portraits/women-93.jpg"],
      [54, "./people-dashboard/portraits/women-29.jpg"],
      [55, "./people-dashboard/portraits/women-58.jpg"],
      [58, "./people-dashboard/portraits/women-44.jpg"],
      [59, "./people-dashboard/portraits/men-64.jpg"]
    ]);
    const preview = Array.from({length: 60}, (_, index) => {
      const number = String(index + 1).padStart(3, '0');
      const identified = index % 6 !== 5;
      const name = identified ? `Pessoa exemplo ${number}` : 'NI_CARACTERÍSTICAS';
      const age = 18 + (index % 60);
      const code = `DEMOX-${number}`;
      return {id: `preview-${index}`, code, name, age, identified, situation: situations[index % situations.length],
        reference: `${code} | ${name} | ${age}A`, image: previewPhotos.get(index) || null};
    });
    root.className = 'people-dashboard';
    root.innerHTML = `<header class="people-heading"><div><h1>Pessoas Assistidas</h1><p>Acompanhe os cadastros reunidos na operação.</p></div><button type="button" class="people-refresh">Atualizar</button></header>
      <div class="people-layout"><section class="people-gallery" aria-label="Pessoas"><div class="people-grid" aria-label="Selecione uma pessoa"></div><p class="people-preview-note" hidden>Prévia ilustrativa · não representa cadastros reais.</p><div class="people-pager" hidden><button type="button" data-page="prev">Anterior</button><span></span><button type="button" data-page="next">Próxima</button></div></section>
      <div class="people-overview"><section class="people-detail" aria-labelledby="people-detail-title"><div class="people-detail-heading"><div><span class="people-eyebrow">CADASTRO SELECIONADO</span><h2 id="people-detail-title">Detalhes da pessoa</h2></div></div><div data-person-detail aria-live="polite"><p class="people-placeholder">Selecione uma pessoa na grade para ver seus detalhes.</p></div></section><section class="people-metrics" aria-labelledby="people-metrics-title"><div class="people-section-heading"><div><span class="people-eyebrow">VISÃO GERAL</span><h2 id="people-metrics-title">Números da operação</h2></div></div><div class="people-metric-grid"><div><span>Pessoas assistidas</span><strong data-metric="assisted">—</strong></div><div><span>Pessoas que tiveram alta</span><strong data-metric="discharged">—</strong></div><div><span>Pessoas desabrigadas</span><strong data-metric="homeless">—</strong></div><div><span>Pessoas desaparecidas</span><strong data-metric="missing">—</strong></div><div><span>Pessoas identificadas</span><strong data-metric="identified">—</strong></div><div><span>Pessoas que tiveram óbito</span><strong data-metric="deceased">—</strong></div></div><p class="people-metrics-note" data-metrics-note></p></section></div></div>`;
    const grid = root.querySelector('.people-grid');
    const previewNote = root.querySelector('.people-preview-note');
    const pager = root.querySelector('.people-pager');
    const detail = root.querySelector('[data-person-detail]');

    function renderMetrics() {
      const values = state.preview ? {
        assisted: preview.length,
        discharged: preview.filter(person => person.situation === 'Alta').length,
        homeless: preview.filter(person => person.situation === 'Desabrigada').length,
        missing: preview.filter(person => person.situation === 'Desaparecida').length,
        identified: preview.filter(person => person.identified).length,
        deceased: preview.filter(person => person.situation === 'Óbito').length
      } : {identified: state.people.filter(person => person.initial?.name || person.identification).length};
      for (const key of ['assisted', 'discharged', 'homeless', 'missing', 'identified', 'deceased']) {
        root.querySelector(`[data-metric="${key}"]`).textContent = values[key] == null ? '—' : count(values[key]);
      }
      root.querySelector('[data-metrics-note]').textContent = state.preview
        ? 'Números simulados para demonstração.'
        : 'Indicadores indisponíveis não possuem dados estruturados. Identificadas: cadastros com nome informado ou identificado posteriormente.';
    }
    function renderGrid() {
      const pages = Math.max(1, Math.ceil(state.filtered.length / pageSize));
      state.page = Math.min(state.page, pages - 1);
      const visible = state.filtered.slice(state.page * pageSize, (state.page + 1) * pageSize);
      grid.innerHTML = visible.map(person => `<button type="button" class="people-tile${person.image ? ' has-photo' : ''}${person.id === state.selected ? ' is-selected' : ''}" data-person-id="${esc(person.id)}" aria-label="${esc(person.reference)}" aria-pressed="${person.id === state.selected}" title="${esc(person.reference)}">${person.image ? `<img src="${esc(person.image)}" alt="">` : avatar}</button>`).join('');
      previewNote.hidden = !state.preview;
      pager.hidden = pages <= 1;
      pager.querySelector('span').textContent = `Página ${state.page + 1} de ${pages}`;
      pager.querySelector('[data-page="prev"]').disabled = state.page === 0;
      pager.querySelector('[data-page="next"]').disabled = state.page >= pages - 1;
    }
    async function load() {
      const token = ++state.request;
      ++state.detailRequest;
      root.querySelector('.people-refresh').title = 'Atualizar cadastros';
      try {
        const response = await fetch('/api/people', {cache: 'no-store'});
        if (!response.ok) throw new Error('Falha ao consultar pessoas');
        const people = await response.json();
        if (!Array.isArray(people)) throw new Error('Resposta inválida');
        if (!root.isConnected || token !== state.request) return;
        state.people = people;
        state.preview = people.length === 0;
        renderMetrics();
        if (state.selected && !people.some(person => person.id === state.selected)) {
          state.selected = null;
          detail.innerHTML = '<p class="people-placeholder">Selecione uma pessoa na grade para ver seus detalhes.</p>';
        }
        state.filtered = state.preview ? preview : people;
        state.page = 0;
        renderGrid();
        if (state.preview && !state.selected) state.selected = preview[0].id;
        if (state.selected) select(state.selected);
      } catch (_) {
        if (!root.isConnected || token !== state.request) return;
        state.people = []; state.filtered = preview; state.selected = null; state.page = 0; state.preview = true;
        root.querySelector('.people-refresh').title = 'Cadastros indisponíveis; clique para tentar novamente';
        renderGrid();
        renderMetrics();
        select(preview[0].id);
      }
    }
    async function select(id) {
      const token = ++state.detailRequest;
      state.selected = id;
      renderGrid();
      if (state.preview) {
        const sample = preview.find(person => person.id === id);
        if (!sample) return;
        detail.innerHTML = `<div class="people-profile"><div class="people-profile-avatar${sample.image ? ' has-photo' : ''}">${sample.image ? `<img src="${esc(sample.image)}" alt="">` : avatar}</div><div class="people-profile-main"><span class="people-identity">DADOS SIMULADOS</span><h3>${esc(sample.name)}</h3><p>${esc(sample.code)}</p><dl><div><dt>Idade</dt><dd>${sample.age} anos</dd></div><div><dt>Identificação</dt><dd>${sample.identified ? 'Nome informado' : 'Não identificada'}</dd></div><div><dt>Situação</dt><dd>${esc(sample.situation)}</dd></div></dl></div></div><p class="people-photo-note">Exemplo ilustrativo, sem vínculo com uma pessoa real.</p>`;
        return;
      }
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
    grid.addEventListener('click', event => { const button = event.target.closest('[data-person-id]'); if (button) select(button.dataset.personId); });
    pager.addEventListener('click', event => { const button = event.target.closest('[data-page]'); if (!button) return; state.page += button.dataset.page === 'next' ? 1 : -1; renderGrid(); });
    state.filtered = preview; state.preview = true; renderMetrics(); select(preview[0].id);
    load();
  }
  window.RelifePeople = {mount};
})();
