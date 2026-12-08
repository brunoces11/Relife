(() => {
  const section = document.querySelector('#school-demo');
  const list = section.querySelector('[data-school-batches]');
  const status = section.querySelector('[role="status"]');
  const match = section.querySelector('[data-school-match]');
  const endpoint = '/api/demo/school/batches';
  let busy = false;

  async function request(url, options) {
    const response = await fetch(url, {cache: 'no-store', ...options});
    if (!response.ok) throw new Error('Could not load school exercise');
    return response.json();
  }

  function render(batches) {
    section.hidden = !batches.length;
    match.hidden = !batches.find(batch => batch.id === 'school')?.applied;
    list.replaceChildren(...batches.map(batch => {
      const row = document.createElement('li');
      const text = document.createElement('div');
      const title = document.createElement('strong');
      const description = document.createElement('small');
      const button = document.createElement('button');
      title.textContent = batch.title;
      description.textContent = batch.id === 'school'
        ? '20 cadastros fictícios · 6 candidatos para revisar'
        : [`${batch.created} novo(s)`, `${batch.updated} atualização(ões)`, `${batch.leads} pista(s) para Match`].join(' · ');
      text.append(title, description);
      button.type = 'button';
      button.className = 'primary';
      button.textContent = batch.applied ? 'Aplicado' : batch.id === 'school' ? 'Carregar base' : 'Aplicar pacote';
      button.disabled = batch.applied || !batch.available;
      button.addEventListener('click', () => apply(batch));
      row.append(text, button);
      return row;
    }));
  }

  async function apply(batch) {
    if (busy) return;
    busy = true;
    const buttons = [...list.querySelectorAll('button:not(:disabled)')];
    buttons.forEach(button => { button.disabled = true; });
    status.textContent = `Aplicando ${batch.title}…`;
    try {
      render(await request(`${endpoint}/${encodeURIComponent(batch.id)}`, {method: 'POST'}));
      status.textContent = `${batch.title} aplicado. Novos cadastros: ${batch.created}. Registros atualizados: ${batch.updated}.`;
    } catch {
      buttons.forEach(button => { button.disabled = false; });
      status.textContent = 'Aplicação sem confirmação. Tente novamente para verificar o pacote.';
    } finally {
      busy = false;
    }
  }

  request(endpoint).then(render).catch(() => {
    // O cadastro manual permanece disponível se a demonstração estiver indisponível.
  });
})();
