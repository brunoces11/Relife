(() => {
  const form = document.querySelector('[data-quick-missing]');
  const status = form.querySelector('[data-quick-status]');
  const match = form.querySelector('[data-quick-match]');
  const fields = form.elements;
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
  });
  form.addEventListener('input', () => {
    match.hidden = true;
    if (!pending) return;
    status.textContent = 'O envio anterior está pendente. Recarregue a página após verificar o registro no Match.';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]');
    if (submit.disabled) return;
    if (!pending) {
      const weight = fields.weight.value ? Number(fields.weight.value) : null;
      const source = {supplied_by: 'Field data'};
      const data = new FormData();
      data.append('payload', JSON.stringify({
        operator_id:fields.operator.value,
        person:{name:fields.name.value.trim(),age:{informed:Number(fields.age.value)}},
        action:{type:'MISSING_REPORTED',source},
        record:{content:'Desaparecimento informado pelo cadastro rápido.',source,
          traits:weight === null ? null : {weight_kg:{minimum:weight,maximum:weight}}},
      }));
      if (fields.photo.files[0]) data.append('attachments', fields.photo.files[0]);
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
      pending = {data,key};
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
      pending = null;
      status.textContent = 'Desaparecimento registrado. A busca está disponível no Match.';
      match.href = '/dashboard#conform';
      match.hidden = false;
      try {
        const searches = await fetch('/api/match/searches');
        if (searches.ok) {
          const search = (await searches.json()).searches.find(item => item.personId === submission.person_id);
          if (search) match.href += '?'+new URLSearchParams({item:search.id});
        }
      } catch { /* The Match workspace is still available. */ }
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
