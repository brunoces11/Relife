(() => {
  const form = document.querySelector('[data-quick-missing]');
  const status = form.querySelector('[data-quick-status]');
  const match = form.querySelector('[data-quick-match]');
  const fields = form.elements;
  const handoff = form.querySelector('[data-quick-handoff]');
  const metrics = form.querySelector('[data-quick-preview]');
  const map = form.querySelector('[data-quick-map]');
  void fetch('/api/locations', {cache:'no-store'}).then(response => response.ok ? response.json() : [])
    .then(locations => {
      for (const location of locations.filter(item => item.is_catalog)) {
        const option = new Option(location.description, location.id);
        option.dataset.mapped = String(Number.isFinite(location.latitude) && Number.isFinite(location.longitude));
        fields.location.add(option);
      }
    }).catch(() => {});
  let pending = null;

  async function loadOperators() {
    try {
      const response = await fetch('/api/operators', {cache:'no-store'});
      if (!response.ok) throw new Error();
      const selected = fields.operator.value;
      fields.operator.replaceChildren(new Option('Selecione um operador', ''));
      for (const operator of await response.json()) {
        fields.operator.add(new Option(`${operator.declared_name} · ${operator.code}`, operator.id));
      }
      fields.operator.value = selected || (fields.operator.options.length === 2 ? fields.operator.options[1].value : '');
      if (fields.operator.options.length === 1) status.textContent = 'Cadastre um operador pelo formulário completo.';
    } catch { status.textContent = 'Operadores indisponíveis. Atualize a página para tentar novamente.'; }
  }
  void loadOperators();
  document.getElementById('capture').addEventListener('submit', loadOperators);
  window.addEventListener('focus', loadOperators);

  form.querySelector('[data-quick-autofill]').addEventListener('click', () => {
    if (!fields.name.value) fields.name.value = 'Joana Ribeiro (demo)';
    if (!fields.age.value) fields.age.value = '23';
    if (!fields.weight.value) fields.weight.value = '58';
    if (!fields.clothing.value) fields.clothing.value = 'jaqueta azul';
  });
  form.addEventListener('input', () => {
    handoff.hidden = true;
    if (!pending) return;
    status.textContent = 'O envio anterior está pendente. Recarregue a página após verificar o registro no Match.';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]');
    if (submit.disabled) return;
    if (!pending) {
      const weight = fields.weight.value ? Number(fields.weight.value) : null;
      const source = {supplied_by: fields.source.value.trim() || 'Field data'};
      const location = fields.location.value || null;
      const isMapped = fields.location.selectedOptions[0]?.dataset.mapped === 'true';
      const clothing = fields.clothing.value.trim() || null;
      const data = new FormData();
      data.append('payload', JSON.stringify({
        operator_id:fields.operator.value,
        person:{name:fields.name.value.trim(),age:{informed:Number(fields.age.value)}},
        action:{type:'MISSING_REPORTED',source,location_id:location},
        record:{content:'Desaparecimento informado pelo cadastro rápido.',source,location_id:location,
          traits:{clothing, weight_kg:weight === null ? null : {minimum:weight,maximum:weight}}},
      }));
      if (fields.photo.files[0]) data.append('attachments', fields.photo.files[0]);
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
      pending = {data,key,isMapped};
    }
    submit.disabled = true;
    status.textContent = 'Enviando cadastro…';
    try {
      const response = await fetch('/api/submissions', {method:'POST',
        headers:{'Idempotency-Key':pending.key}, body:pending.data});
      if (!response.ok) {
        if (response.status === 422 || response.status === 413) {
          pending = null;
          status.textContent = 'Confira os campos e o formato ou tamanho da foto.';
          return;
        }
        throw new Error();
      }
      const submission = await response.json();
      if (submission.status !== 'completed') throw new Error();
      const isMapped = pending.isMapped;
      pending = null;
      status.textContent = 'Desaparecimento registrado. A busca está disponível no Match.';
      match.href = '/dashboard#conform';
      handoff.hidden = false;
      metrics.textContent = 'Consultando sugestões…';
      map.hidden = !isMapped;
      if (isMapped) map.href = '/dashboard#mapa?'+new URLSearchParams({item:submission.record_id});
      try {
        const searches = await fetch('/api/match/searches');
        if (searches.ok) {
          const search = (await searches.json()).searches.find(item => item.personId === submission.person_id);
          if (search) {
            match.href += '?'+new URLSearchParams({item:search.id});
            const candidateResponse = await fetch(`/api/match/searches/${encodeURIComponent(search.id)}/candidates?auto=true&limit=1`);
            if (candidateResponse.ok) {
              const {count} = await candidateResponse.json();
              metrics.textContent = count
                ? `${count} ${count === 1 ? 'candidato sugerido' : 'candidatos sugeridos'} para triagem. Compare as evidências no Match.`
                : 'Nenhuma sugestão com as pistas atuais. O Match permite ampliar a busca.';
            }
          }
        }
      } catch { /* The Match workspace is still available. */ }
      if (metrics.textContent === 'Consultando sugestões…') metrics.textContent = 'Consulte as sugestões diretamente no Match.';
      const operator = fields.operator.value;
      form.reset();
      fields.operator.value = operator;
    } catch {
      status.textContent = 'Envio sem confirmação. Use o mesmo botão para tentar novamente sem duplicar.';
    } finally { submit.disabled = false; }
  });
  const button = document.querySelector('[data-supply-demo]');
  const supplyStatus = document.querySelector('[data-supply-demo-status]');
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const response = await fetch('/api/demo/supply-requests', {method:'POST'});
      if (!response.ok) throw new Error();
      const {inserted} = await response.json();
      supplyStatus.textContent = inserted ? `${inserted} pedidos inseridos.` : 'Pedidos de demonstração já inseridos.';
    } catch { supplyStatus.textContent = 'Não foi possível inserir os pedidos.'; }
    finally { button.disabled = false; }
  });
})();
