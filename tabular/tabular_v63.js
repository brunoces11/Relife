(() => {
  'use strict';
  let root, page = 1, selected = null, detail = null, locations = new Map(), sequence = 0, pending = null, pendingAction = null, busy = false;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = value => value ? new Date(value).toLocaleString('pt-BR') : 'desconhecido';
  const precision = value => ({exact:'exato', approximate:'aproximado', unknown:'desconhecido'}[value] || 'desconhecido');
  const source = item => item ? [item.supplied_by, item.classification, item.note].filter(Boolean).join(' · ') : 'não informada';
  const status = value => ({unknown:'Não identificada', known:'Nome informado', identified_later:'Identificada posteriormente'}[value]);
  const actionTypes = ['MISSING_REPORTED','SIGHTED','RESCUED','CARE_STARTED','CARE_ENDED','INTAKE_STARTED','INTAKE_ENDED','HOMELESS_REPORTED','HOUSING_RESTORED','DISCHARGED','TRANSFERRED','ARRIVED','DEATH_REPORTED','SEARCH_CLOSED'];
  const closes = {CARE_ENDED:'CARE_STARTED',DISCHARGED:'CARE_STARTED',INTAKE_ENDED:'INTAKE_STARTED',HOUSING_RESTORED:'HOMELESS_REPORTED',ARRIVED:'TRANSFERRED',SEARCH_CLOSED:'MISSING_REPORTED'};
  const actionName = value => ({
    MISSING_REPORTED:'Desaparecimento informado', SIGHTED:'Avistamento', RESCUED:'Resgate',
    CARE_STARTED:'Início de atendimento', CARE_ENDED:'Encerramento de atendimento',
    INTAKE_STARTED:'Início de acolhimento', INTAKE_ENDED:'Encerramento de acolhimento',
    HOMELESS_REPORTED:'Desabrigo informado', HOUSING_RESTORED:'Moradia restabelecida',
    DISCHARGED:'Alta', TRANSFERRED:'Transferência', ARRIVED:'Chegada confirmada',
    DEATH_REPORTED:'Óbito informado', SEARCH_CLOSED:'Busca encerrada'
  }[value] || value);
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
      <form id="table-filter"><div class="table-primary-filters"><label>Nome ou código<input name="q" maxlength="100" type="search"></label><button class="primary">Buscar</button></div><details class="table-more-filters"><summary>Mais filtros</summary><div class="fields"><label>Identificação<select name="identity"><option value="">Todas</option><option value="unknown">Não identificada</option><option value="known">Nome informado</option><option value="identified_later">Identificada posteriormente</option></select></label><label>Situação atual ou registrada<select name="situation"><option value="">Todas</option>${['CARE','INTA','HOME','UNID','MISS','DISC','DECE'].map(code=>`<option value="${code}">${code}</option>`).join('')}</select></label><label>Ação registrada<select name="action_type"><option value="">Todas</option>${actionTypes.map(type=>`<option value="${type}">${actionName(type)}</option>`).join('')}</select></label><label>Local mencionado<input name="location" maxlength="100" type="search"></label><label>Característica<input name="characteristic" maxlength="100" type="search"></label><label>Idade mínima<input name="min_age" type="number" min="0" max="130"></label><label>Idade máxima<input name="max_age" type="number" min="0" max="130"></label><label>Ação desde<input name="from_date" type="datetime-local"></label><label>Ação até<input name="to_date" type="datetime-local"></label></div></details></form>
      <p id="table-message" class="status" role="status"></p><div id="table-results"></div><div id="table-detail" class="detail"></div></div>`;
    root.querySelector('#table-filter').addEventListener('submit', event => { event.preventDefault(); page = 1; load(); });
    root.onclick = onClick; root.onsubmit = onSubmit;
    load();
  }
  async function load() {
    const current = root, token = ++sequence;
    const filter = new FormData(root.querySelector('#table-filter'));
    const query = new URLSearchParams();
    for (const [name, value] of filter) {
      const normalized = String(value).trim();
      if (normalized) query.set(name, normalized);
    }
    query.set('page', page); query.set('limit', '10');
    for (const name of ['from_date', 'to_date']) {
      const value = String(filter.get(name) || '');
      if (value) query.set(name, new Date(value).toISOString());
    }
    try {
      const result = await request(`/api/people/table?${query}`);
      if (root !== current || !current.isConnected || token !== sequence) return;
      if (page > 1 && !result.items.length && result.total) { page = Math.max(1, Math.ceil(result.total / result.limit)); return load(); }
      const rows = result.items.map(({person:p, identity, location, location_record:r, situations, actions}) => `<tr><td>${esc(p.code)}</td><td>${esc(p.reference.split(' | ')[1])}</td><td>${esc(p.reference.split(' | ')[2])}</td><td>${esc(status(identity))}</td><td>${(situations || []).map(item=>`<span class="situation-chip">${esc(item.code)} · ${esc(item.state)}</span>`).join(' ') || '—'}</td><td>${actions?.length || 0}</td><td>${location ? `${esc(location.description)}<br><span class="muted">${esc(r.location_context || 'contexto não informado')} · recebido: ${esc(date(r.received_at))}</span>` : 'Não informado'}</td><td><button type="button" data-person="${esc(p.id)}">Detalhes</button></td></tr>`).join('');
      current.querySelector('#table-results').innerHTML = `<p class="muted">Situações derivam de ações estruturadas, não do texto. O local exibido vem do relato com local recebido mais recentemente e não representa posição atual.</p><div class="table-scroll"><table><thead><tr><th>Código</th><th>Nome ou descrição</th><th>Idade/faixa</th><th>Identificação</th><th>Situações</th><th>Ações</th><th>Local mencionado</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="8">Nenhum cadastro encontrado.</td></tr>'}</tbody></table></div><div class="pager"><button type="button" data-page="prev" ${page <= 1 ? 'disabled' : ''}>Anterior</button><span>Página ${page} · ${result.total} resultado(s)</span><button type="button" data-page="next" ${page * result.limit >= result.total ? 'disabled' : ''}>Próxima</button></div>`;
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
    const situations = (detail.situations || []).map(item => `<li><strong>${esc(item.code)}</strong> · ${esc(item.state)} · ${esc(item.action_id || 'derivada da identidade')}</li>`).join('');
    const actionEvents = (detail.actions || []).map(item => {
      const a = item.action;
      const decisions = item.decisions.map(d => `<li>${esc(d.status)} · ${esc(d.reason)} · ${esc(source(d.source))} · ${esc(date(d.decided_at))}</li>`).join('');
      return `<article class="card"><p><strong>${esc(actionName(a.type))} · ${esc(a.confirmation)}</strong></p><p>${esc(a.description || 'Sem descrição adicional')}</p><p>Ocorreu: ${esc(date(a.occurred_at))} (${esc(precision(a.time_precision))}) · recebido: ${esc(date(a.received_at))}</p><p>Fonte: ${esc(source(a.source))} · operador que registrou: ${esc(a.recorded_by)}</p><details><summary>Histórico de decisões (${item.decisions.length})</summary><ul>${decisions || '<li>Sem decisões.</li>'}</ul></details><form data-form="decision" data-action-id="${esc(a.id)}"><div class="fields"><label>Decisão<select name="status"><option value="confirmed">Confirmar</option><option value="contested">Contestar</option><option value="retracted">Retratar</option></select></label><label>Justificativa<input name="reason" maxlength="500" required></label>${actorFields()}<button class="primary">Registrar decisão</button></div></form></article>`;
    }).join('');
    const attachments = detail.attachments.map(a => `<li>${a.status === 'completed' ? `<a href="/api/attachments/${encodeURIComponent(a.id)}">${esc(a.original_name)}</a>` : esc(a.original_name)} · ${esc(a.status)} · acontecimento ${esc(a.record_id)}</li>`).join('');
    const changes = p.corrections.map(c => `<li>${esc(date(c.changed_at))} · ${esc(c.field)}: ${esc(typeof c.value === 'object' ? JSON.stringify(c.value) : c.value ?? 'removido')} · fonte: ${esc(source(c.source))} · operador: ${esc(c.operator_id)}</li>`).join('');
    const identified = p.identification ? `<p>Identificação: ${esc(p.identification.name)} · ${esc(date(p.identification.identified_at))} · fonte: ${esc(source(p.identification.source))} · operador: ${esc(p.identification.operator_id)}</p>` : '';
    const history = detail.previous_revisions.map(r => `<li>Revisão ${r.revision}: ${esc(r.reference)}</li>`).join('');
    const personUnknown = !p.initial.name && !p.identification;
    root.querySelector('#table-detail').innerHTML = `<h2>${esc(p.reference)}</h2><p class="muted">Revisão ${p.revision} · código estável ${esc(p.code)}</p><p>Descrição: ${esc(current.description || 'não informada')} · etnia informada: ${esc(current.ethnicity || 'não informada')} · características: ${esc(current.characteristics?.join(', ') || 'não informadas')}</p>${identified}
      <h3>Situações derivadas</h3><ul>${situations || '<li>Nenhuma situação derivada.</li>'}</ul><p class="muted">Não há inferência automática a partir do texto dos relatos.</p><h3>Ações operacionais e decisões</h3>${actionEvents || '<p>Nenhuma ação registrada.</p>'}
      <h3>Acontecimentos</h3>${events || '<p>Nenhum acontecimento.</p>'}<h3>Anexos</h3><ul>${attachments || '<li>Nenhum anexo.</li>'}</ul><h3>Histórico de alterações</h3><ul>${history || '<li>Nenhuma revisão anterior.</li>'}</ul><ul>${changes}</ul>
      ${personUnknown ? `<details><summary>Identificar pessoa</summary><form data-form="identify"><div class="fields"><label>Nome identificado<input name="name" maxlength="100" required></label>${actorFields()}<button class="primary">Registrar identificação</button></div><p class="muted">O código e o histórico serão preservados. A idade pode ser corrigida separadamente.</p></form></details>` : ''}
      <details><summary>Corrigir dados da pessoa</summary><form data-form="correct"><div class="fields"><label>Campo<select name="field"><option value="name">Nome</option><option value="description">Descrição</option><option value="ethnicity">Etnia informada</option><option value="characteristics">Características</option><option value="age">Idade ou faixa</option></select></label><label>Valor (características separadas por vírgula; idade: 10 ou 8-12)<input name="value" maxlength="500"></label>${actorFields()}<button class="primary">Salvar correção</button></div><p class="muted">Para limpar descrição ou etnia, deixe o valor vazio.</p></form></details>
      <details><summary>Registrar ação operacional</summary><form data-form="action"><div class="fields"><label>Ação<select name="type" required><option value="">Selecione</option>${actionTypes.map(type=>`<option value="${type}">${actionName(type)}</option>`).join('')}</select></label><label data-single-location>Local da ação<select name="location_id"><option value="">Não informado</option>${[...locations.values()].filter(l=>l.is_catalog).map(l=>`<option value="${esc(l.id)}">${esc(l.description)} · ${esc(l.kind)}</option>`).join('')}</select></label><label data-transfer-origin>Origem (transferência)<select name="origin_location_id"><option value="">Selecione</option>${[...locations.values()].filter(l=>l.is_catalog).map(l=>`<option value="${esc(l.id)}">${esc(l.description)}</option>`).join('')}</select></label><label data-transfer-destination>Destino previsto (transferência)<select name="destination_location_id"><option value="">Selecione</option>${[...locations.values()].filter(l=>l.is_catalog).map(l=>`<option value="${esc(l.id)}">${esc(l.description)}</option>`).join('')}</select></label><label>Quando ocorreu<input type="datetime-local" name="occurred"></label><label>Ação relacionada<select name="related_action_id"><option value="">Selecione</option>${(detail.actions || []).map(item=>`<option data-action-type="${esc(item.action.type)}" value="${esc(item.action.id)}">${esc(actionName(item.action.type))} · ${esc(item.action.id.slice(0,8))}</option>`).join('')}</select></label>${actorFields()}<label>Operador que executou (UUID, opcional)<input name="performed_by" maxlength="36"></label><label>Acompanhantes (UUIDs separados por vírgula)<input name="accompanied_by"></label><label>Descrição opcional<input name="description" maxlength="100"></label><button class="primary">Registrar ação</button></div></form>${pendingAction?.person === selected ? `<p class="status">Resultado não confirmado. Repita o mesmo envio para evitar duplicidade.</p><button type="button" data-action-retry>Repetir a mesma ação</button>` : ''}</details>
      <details ${pending?.person === selected ? 'open' : ''}><summary>Adicionar acontecimento</summary><form data-form="record"><div class="fields"><label class="full">Relato<textarea name="content" maxlength="500" required></textarea></label><label>Quando ocorreu<input type="datetime-local" name="occurred"></label><label>Precisão<select name="precision"><option value="exact">Exato</option><option value="approximate">Aproximado</option></select></label><label>Local<input name="location" maxlength="100"></label><label>Contexto do local<input name="context" maxlength="100" placeholder="Ex.: vista, destino previsto"></label><label>ID do acontecimento corrigido (opcional)<input name="corrects" maxlength="36"></label>${actorFields()}<button class="primary">Registrar acontecimento</button></div></form>${pending?.person === selected ? `<p class="status">Resultado não confirmado para: ${esc(JSON.parse(pending.payload).record.content)}. Repita o mesmo envio para evitar duplicidade.</p><button type="button" data-retry>Repetir mesmo envio</button>` : ''}</details><p id="detail-message" class="status" role="status"></p>`;
    const recordForm = root.querySelector('form[data-form="record"]');
    if (recordForm) {
      const label = document.createElement('label');
      label.textContent = 'Local reutilizável cadastrado';
      const select = document.createElement('select');
      select.name = 'location_id';
      select.append(new Option('Criar local novo pelo campo ao lado', ''));
      for (const location of locations.values()) {
        if (location.is_catalog) select.append(new Option(
          `${location.description} · ${location.kind}`, location.id));
      }
      label.append(select);
      recordForm.querySelector('.fields').prepend(label);
      select.addEventListener('change', () => {
        recordForm.elements.location.disabled = Boolean(select.value);
      });
    }
    lockRecord(Boolean(pending));
    const actionForm = root.querySelector('form[data-form="action"]');
    if (actionForm) {
      const update = () => {
        const type = actionForm.elements.type.value;
        const transfer = type === 'TRANSFERRED';
        actionForm.querySelector('[data-single-location]').hidden = transfer;
        actionForm.querySelector('[data-transfer-origin]').hidden = !transfer;
        actionForm.querySelector('[data-transfer-destination]').hidden = !transfer;
        actionForm.elements.location_id.required = type === 'ARRIVED';
        actionForm.elements.origin_location_id.required = transfer;
        actionForm.elements.destination_location_id.required = transfer;
        actionForm.elements.related_action_id.required = Boolean(closes[type]);
        for (const option of actionForm.elements.related_action_id.options) {
          if (option.value) option.disabled = Boolean(closes[type])
            && option.dataset.actionType !== closes[type];
        }
        if (actionForm.elements.related_action_id.selectedOptions[0]?.disabled) {
          actionForm.elements.related_action_id.value = '';
        }
      };
      actionForm.addEventListener('change', update);
      update();
    }
  }
  function lockRecord(locked) {
    const form = root.querySelector('form[data-form="record"]');
    if (!form) return;
    form.querySelectorAll('input, select, textarea, button').forEach(element => { element.disabled = locked; });
    if (!locked) form.elements.location.disabled = Boolean(form.elements.location_id.value);
  }
  function actorFields() { return '<label>Identificador do operador (UUID)<input name="operator" required maxlength="36" placeholder="UUID recebido no cadastro de campo"></label><label>Fonte da informação<input name="source" maxlength="100" required></label>'; }
  function detailMessage(text) { const node = root.querySelector('#detail-message'); if (node) node.textContent = text; }
  async function onClick(event) {
    const person = event.target.closest('[data-person]');
    if (person) return openPerson(person.dataset.person);
    const pager = event.target.closest('button[data-page]');
    if (pager) { page += pager.dataset.page === 'next' ? 1 : -1; return load(); }
    if (event.target.closest('[data-retry]')) return sendRecord();
    if (event.target.closest('[data-action-retry]')) return sendAction();
  }
  async function onSubmit(event) {
    const form = event.target.closest('form[data-form]'); if (!form) return;
    event.preventDefault(); if (busy || !detail || !form.reportValidity()) return;
    const values = new FormData(form), get = name => String(values.get(name) || '').trim();
    const operator = get('operator'), from = {supplied_by:get('source')}, now = new Date().toISOString(), type = form.dataset.form;
    let payload;
    if (type === 'action') {
      if (pendingAction) return sendAction();
      const eventType = get('type'), occurred = get('occurred');
      const accompanied = get('accompanied_by').split(',').map(value => value.trim()).filter(Boolean);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if ([get('performed_by'), ...accompanied].some(value => value && !uuid.test(value))) {
        return detailMessage('Use UUIDs válidos para operador executor e acompanhantes.');
      }
      const action = {
        type: eventType, occurred_at: occurred ? new Date(occurred).toISOString() : null,
        time_precision: occurred ? 'exact' : 'unknown', source: from,
        performed_by: get('performed_by') || null, accompanied_by: accompanied,
        location_id: get('location_id') || null,
        origin_location_id: get('origin_location_id') || null,
        destination_location_id: get('destination_location_id') || null,
        related_action_id: get('related_action_id') || null,
        description: get('description') || null,
      };
      pendingAction = {person:selected, key:key(), payload:JSON.stringify({operator_id:operator, action})};
      return sendAction();
    }
    if (type === 'decision') {
      const action = detail.actions.find(item => item.action.id === form.dataset.actionId)?.action;
      if (!action) return detailMessage('A ação selecionada não está mais disponível. Atualize os detalhes.');
      busy = true;
      const button = form.querySelector('button'); button.disabled = true;
      detailMessage('Salvando decisão…');
      try {
        await request(`/api/actions/${encodeURIComponent(action.id)}/decisions`, {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            expected_revision:action.revision, status:get('status'), reason:get('reason'),
            source:from, operator_id:operator,
          }),
        });
        await openPerson(selected); await load(); detailMessage('Decisão registrada no histórico da ação.');
      } catch (error) {
        detailMessage(`Decisão não confirmada (${error.message}). Atualize os detalhes para verificar o histórico.`);
      } finally { busy = false; if (button.isConnected) button.disabled = false; }
      return;
    }
    if (type === 'record') {
      if (pending) return detailMessage('Resolva o envio pendente antes de registrar outro acontecimento.');
      if (get('context') && !get('location') && !get('location_id')) return detailMessage('Informe o local para usar o contexto.');
      payload = {operator_id:operator, record:{content:get('content'), occurred_at:get('occurred') ? new Date(get('occurred')).toISOString() : null, time_precision:get('occurred') ? get('precision') : 'unknown', location:get('location_id') ? null : get('location') ? {description:get('location')} : null, location_id:get('location_id') || null, location_context:get('context') || null, source:from}, corrects_record_id:get('corrects') || null};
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
  async function sendAction() {
    if (!pendingAction || busy) return;
    busy = true; detailMessage('Enviando ação e aguardando confirmação…');
    const current = pendingAction;
    try {
      await request(`/api/people/${encodeURIComponent(current.person)}/actions`, {
        method:'POST',
        headers:{'Content-Type':'application/json','Idempotency-Key':current.key},
        body:current.payload,
      });
      pendingAction = null;
      if (root?.isConnected && selected === current.person) await openPerson(current.person);
      if (root?.isConnected) await load();
      detailMessage('Ação registrada.');
    } catch (error) {
      if ([404,409,422].includes(error.status)) {
        pendingAction = null;
        detailMessage(`A ação foi recusada (${error.message}). Confira os dados e a ação relacionada.`);
      } else {
        detailMessage(`Resultado não confirmado (${error.message}). Repita a mesma ação sem fechar a página.`);
        const form = root.querySelector('form[data-form="action"]');
        if (form && !root.querySelector('[data-action-retry]')) {
          form.insertAdjacentHTML('afterend', '<button type="button" data-action-retry>Repetir a mesma ação</button>');
        }
      }
    } finally { busy = false; }
  }
  window.addEventListener('focus', () => { if (root?.isConnected && root.querySelector('#table-filter')) load(); });
  window.addEventListener('beforeunload', event => { if (pending) { event.preventDefault(); event.returnValue = ''; } });
  window.RelifeTable = {mount};
})();
