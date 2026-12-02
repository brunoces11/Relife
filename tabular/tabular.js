(() => {
  'use strict';
  let root, page = 1, selected = null, detail = null, locations = new Map(), sequence = 0, pending = null, busy = false;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = value => value ? new Date(value).toLocaleString('pt-BR') : 'desconhecido';
  const precision = value => ({exact:'exato', approximate:'aproximado', unknown:'desconhecido'}[value] || 'desconhecido');
  const source = item => item ? [item.supplied_by, item.classification, item.note].filter(Boolean).join(' · ') : 'não informada';
  const status = value => ({unknown:'Não identificada', known:'Nome informado', identified_later:'Identificada posteriormente'}[value]);
  const key = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const message = text => { const el = root?.querySelector('#table-message'); if (el) el.textContent = text; };
  async function request(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) { const body = await response.json().catch(() => ({})); const error = new Error(body.detail?.code || `HTTP ${response.status}`); error.status = response.status; throw error; }
    return response.json();
  }
  function mount(container) {
    root = container; selected = null; detail = null; page = 1;
    root.innerHTML = `<div class="relife-table"><h1>Tabular data</h1><p class="notice">Demonstração pública: use somente dados fictícios. Cadastros e anexos podem ser consultados e alterados por visitantes.</p>
      <form id="table-filter"><div class="fields"><label>Nome ou código<input name="q" maxlength="100" type="search"></label><label>Situação de identificação<select name="identity"><option value="">Todas</option><option value="unknown">Não identificada</option><option value="known">Nome informado</option><option value="identified_later">Identificada posteriormente</option></select></label><label>Local mencionado<input name="location" maxlength="100" type="search"></label><button class="primary">Buscar</button></div></form>
      <p id="table-message" class="status" role="status"></p><div id="table-results"></div><div id="table-detail" class="detail"></div></div>`;
    root.querySelector('#table-filter').addEventListener('submit', event => { event.preventDefault(); page = 1; load(); });
    root.onclick = onClick; root.onsubmit = onSubmit;
    load();
  }
  async function load() {
    const current = root, token = ++sequence;
    const query = new URLSearchParams(new FormData(root.querySelector('#table-filter'))); query.set('page', page); query.set('limit', '10');
    try {
      const result = await request(`/api/people/table?${query}`);
      if (root !== current || !current.isConnected || token !== sequence) return;
      if (page > 1 && !result.items.length && result.total) { page = Math.max(1, Math.ceil(result.total / result.limit)); return load(); }
      const rows = result.items.map(({person:p, identity, location, location_record:r}) => `<tr><td>${esc(p.code)}</td><td>${esc(p.reference.split(' | ')[1])}</td><td>${esc(p.reference.split(' | ')[2])}</td><td>${esc(status(identity))}</td><td>${location ? `${esc(location.description)}<br><span class="muted">${esc(r.location_context || 'contexto não informado')} · ocorreu: ${esc(date(r.occurred_at))} (${esc(precision(r.time_precision))}) · recebido: ${esc(date(r.received_at))}</span>` : 'Não informado'}</td><td><button type="button" data-person="${esc(p.id)}">Detalhes</button></td></tr>`).join('');
      current.querySelector('#table-results').innerHTML = `<p class="muted">Local exibido: relato com local recebido mais recentemente; isso não confirma a localização atual.</p><div class="table-scroll"><table><thead><tr><th>Código</th><th>Nome ou descrição</th><th>Idade/faixa</th><th>Situação</th><th>Local e contexto</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6">Nenhum cadastro encontrado.</td></tr>'}</tbody></table></div><div class="pager"><button type="button" data-page="prev" ${page <= 1 ? 'disabled' : ''}>Anterior</button><span>Página ${page} · ${result.total} resultado(s)</span><button type="button" data-page="next" ${page * result.limit >= result.total ? 'disabled' : ''}>Próxima</button></div>`;
      message(pending ? 'Há um acontecimento com resultado não confirmado. Abra seus detalhes e repita o mesmo envio.' : '');
    } catch (_) { if (root === current && current.isConnected && token === sequence) message('Não foi possível carregar os cadastros. Confira a conexão e tente novamente.'); }
  }
  async function openPerson(id) {
    const current = root; selected = id;
    const target = current.querySelector('#table-detail'); target.textContent = 'Carregando detalhes…';
    try {
      const [data, places] = await Promise.all([request(`/api/people/${encodeURIComponent(id)}`), request('/api/locations')]);
      if (root !== current || !target.isConnected || selected !== id) return;
      detail = data; locations = new Map(places.map(place => [place.id, place])); renderDetail();
    } catch (_) { if (root === current && selected === id) target.textContent = 'Não foi possível carregar os detalhes.'; }
  }
  function renderDetail() {
    const p = detail.person;
    const current = {...p.initial};
    for (const correction of p.corrections) if (['description', 'ethnicity', 'characteristics'].includes(correction.field)) current[correction.field] = correction.value;
    const records = [...detail.records].sort((a,b) => b.received_at.localeCompare(a.received_at));
    const events = records.map(r => `<article class="card"><p><strong>${esc(r.content)}</strong></p><p>Ocorreu: ${esc(date(r.occurred_at))} (${esc(precision(r.time_precision))}) · recebido: ${esc(date(r.received_at))}</p><p>Local: ${esc(locations.get(r.location_id)?.description || 'não informado')} · contexto: ${esc(r.location_context || 'não informado')}</p><p>Fonte: ${esc(source(r.source))} · operador: ${esc(r.operator_id)}</p>${r.corrects_record_id ? `<p>Corrige acontecimento: ${esc(r.corrects_record_id)}</p>` : ''}<p>Identificador: ${esc(r.id)}</p></article>`).join('');
    const attachments = detail.attachments.map(a => `<li>${a.status === 'completed' ? `<a href="/api/attachments/${encodeURIComponent(a.id)}">${esc(a.original_name)}</a>` : esc(a.original_name)} · ${esc(a.status)} · acontecimento ${esc(a.record_id)}</li>`).join('');
    const changes = p.corrections.map(c => `<li>${esc(date(c.changed_at))} · ${esc(c.field)}: ${esc(typeof c.value === 'object' ? JSON.stringify(c.value) : c.value ?? 'removido')} · fonte: ${esc(source(c.source))} · operador: ${esc(c.operator_id)}</li>`).join('');
    const identified = p.identification ? `<p>Identificação: ${esc(p.identification.name)} · ${esc(date(p.identification.identified_at))} · fonte: ${esc(source(p.identification.source))} · operador: ${esc(p.identification.operator_id)}</p>` : '';
    const history = detail.previous_revisions.map(r => `<li>Revisão ${r.revision}: ${esc(r.reference)}</li>`).join('');
    const personUnknown = !p.initial.name && !p.identification;
    root.querySelector('#table-detail').innerHTML = `<h2>${esc(p.reference)}</h2><p class="muted">Revisão ${p.revision} · código estável ${esc(p.code)}</p><p>Descrição: ${esc(current.description || 'não informada')} · etnia informada: ${esc(current.ethnicity || 'não informada')} · características: ${esc(current.characteristics?.join(', ') || 'não informadas')}</p>${identified}
      <h3>Acontecimentos</h3>${events || '<p>Nenhum acontecimento.</p>'}<h3>Anexos</h3><ul>${attachments || '<li>Nenhum anexo.</li>'}</ul><h3>Histórico de alterações</h3><ul>${history || '<li>Nenhuma revisão anterior.</li>'}</ul><ul>${changes}</ul>
      ${personUnknown ? `<details><summary>Identificar pessoa</summary><form data-form="identify"><div class="fields"><label>Nome identificado<input name="name" maxlength="100" required></label>${actorFields()}<button class="primary">Registrar identificação</button></div><p class="muted">O código e o histórico serão preservados. A idade pode ser corrigida separadamente.</p></form></details>` : ''}
      <details><summary>Corrigir dados da pessoa</summary><form data-form="correct"><div class="fields"><label>Campo<select name="field"><option value="name">Nome</option><option value="description">Descrição</option><option value="ethnicity">Etnia informada</option><option value="characteristics">Características</option><option value="age">Idade ou faixa</option></select></label><label>Valor (características separadas por vírgula; idade: 10 ou 8-12)<input name="value" maxlength="500"></label>${actorFields()}<button class="primary">Salvar correção</button></div><p class="muted">Para limpar descrição ou etnia, deixe o valor vazio.</p></form></details>
      <details ${pending?.person === selected ? 'open' : ''}><summary>Adicionar acontecimento</summary><form data-form="record"><div class="fields"><label class="full">Relato<textarea name="content" maxlength="500" required></textarea></label><label>Quando ocorreu<input type="datetime-local" name="occurred"></label><label>Precisão<select name="precision"><option value="exact">Exato</option><option value="approximate">Aproximado</option></select></label><label>Local<input name="location" maxlength="100"></label><label>Contexto do local<input name="context" maxlength="100" placeholder="Ex.: vista, destino previsto"></label><label>ID do acontecimento corrigido (opcional)<input name="corrects" maxlength="36"></label>${actorFields()}<button class="primary">Registrar acontecimento</button></div></form>${pending?.person === selected ? `<p class="status">Resultado não confirmado para: ${esc(JSON.parse(pending.payload).record.content)}. Repita o mesmo envio para evitar duplicidade.</p><button type="button" data-retry>Repetir mesmo envio</button>` : ''}</details><p id="detail-message" class="status" role="status"></p>`;
    lockRecord(Boolean(pending));
  }
  function lockRecord(locked) { root.querySelectorAll('form[data-form="record"] input, form[data-form="record"] select, form[data-form="record"] textarea, form[data-form="record"] button').forEach(element => { element.disabled = locked; }); }
  function actorFields() { return '<label>Identificador do operador (UUID)<input name="operator" required maxlength="36" placeholder="UUID recebido no cadastro de campo"></label><label>Fonte da informação<input name="source" maxlength="100" required></label>'; }
  function detailMessage(text) { const node = root.querySelector('#detail-message'); if (node) node.textContent = text; }
  async function onClick(event) {
    const person = event.target.closest('[data-person]');
    if (person) return openPerson(person.dataset.person);
    const pager = event.target.closest('button[data-page]');
    if (pager) { page += pager.dataset.page === 'next' ? 1 : -1; return load(); }
    if (event.target.closest('[data-retry]')) return sendRecord();
  }
  async function onSubmit(event) {
    const form = event.target.closest('form[data-form]'); if (!form) return;
    event.preventDefault(); if (busy || !detail || !form.reportValidity()) return;
    const values = new FormData(form), get = name => String(values.get(name) || '').trim();
    const operator = get('operator'), from = {supplied_by:get('source')}, now = new Date().toISOString(), type = form.dataset.form;
    let payload;
    if (type === 'record') {
      if (pending) return detailMessage('Resolva o envio pendente antes de registrar outro acontecimento.');
      if (get('context') && !get('location')) return detailMessage('Informe o local para usar o contexto.');
      payload = {operator_id:operator, record:{content:get('content'), occurred_at:get('occurred') ? new Date(get('occurred')).toISOString() : null, time_precision:get('occurred') ? get('precision') : 'unknown', location:get('location') ? {description:get('location')} : null, location_context:get('context') || null, source:from}, corrects_record_id:get('corrects') || null};
      pending = {person:selected, key:key(), payload:JSON.stringify(payload)}; lockRecord(true); return sendRecord();
    }
    if (type === 'identify') payload = {expected_revision:detail.person.revision, identification:{name:get('name'), identified_at:now, source:from, operator_id:operator}};
    else {
      const field = get('field'), value = get('value'); let result = value || null;
      if (field === 'age') {
        const match = value.match(/^(\d{1,3})(?:\s*-\s*(\d{1,3}))?$/);
        if (!match || Number(match[1]) > 130 || (match[2] && (Number(match[2]) > 130 || Number(match[1]) > Number(match[2])))) return detailMessage('Informe idade de 0 a 130 ou faixa válida, por exemplo 8-12.');
        result = match[2] ? {estimated_min:Number(match[1]), estimated_max:Number(match[2])} : {informed:Number(match[1])};
      }
      if (field === 'characteristics') result = value.split(',').map(s => s.trim()).filter(Boolean);
      if (field === 'name' && !value) return detailMessage('Informe o nome.');
      if (field === 'name' && !detail.person.initial.name && !detail.person.identification) return detailMessage('Use a opção Identificar pessoa para registrar um nome.');
      payload = {expected_revision:detail.person.revision, correction:{field, value:result, changed_at:now, source:from, operator_id:operator}};
    }
    busy = true; const button = form.querySelector('button'); button.disabled = true; detailMessage('Salvando…');
    try { await request(`/api/people/${encodeURIComponent(selected)}`, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)}); await openPerson(selected); await load(); detailMessage('Alteração salva.'); }
    catch (error) { detailMessage(error.status === 409 && error.message === 'revision_conflict' ? 'Conflito: outra pessoa alterou este cadastro. Seus campos foram preservados. Reabra os detalhes para conferir a revisão antes de tentar novamente.' : `Alteração não confirmada (${error.message}). Confira os dados e a conexão antes de reabrir os detalhes.`); }
    finally { busy = false; button.disabled = false; }
  }
  async function sendRecord() {
    if (!pending || busy) return; busy = true; detailMessage('Enviando acontecimento…');
    const current = pending;
    try {
      await request(`/api/people/${encodeURIComponent(current.person)}/records`, {method:'POST', headers:{'Content-Type':'application/json','Idempotency-Key':current.key}, body:current.payload});
      pending = null; if (root?.isConnected && selected === current.person) { await openPerson(current.person); detailMessage('Acontecimento salvo.'); } if (root?.isConnected) await load();
    } catch (error) {
      if ([404,422].includes(error.status)) { pending = null; if (root?.isConnected) lockRecord(false); detailMessage('O envio foi recusado. Confira operador, campos e acontecimento corrigido.'); }
      else { detailMessage(`Resultado não confirmado (${error.message}). Repita o mesmo envio sem fechar a página.`); if (root?.isConnected && selected === current.person) { const block = root.querySelector('form[data-form="record"]'); if (block && !root.querySelector('[data-retry]')) block.insertAdjacentHTML('afterend', '<button type="button" data-retry>Repetir mesmo envio</button>'); } }
    } finally { busy = false; }
  }
  window.addEventListener('focus', () => { if (root?.isConnected && root.querySelector('#table-filter')) load(); });
  window.addEventListener('beforeunload', event => { if (pending) { event.preventDefault(); event.returnValue = ''; } });
  window.RelifeTable = {mount};
})();
