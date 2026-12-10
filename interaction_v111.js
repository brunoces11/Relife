(() => {
  const routes = {map: 'mapa', match: 'conform', supply: 'supply'};
  const labels = {map: 'Map', match: 'Match', supply: 'Supply'};
  const storageKey = 'relife-read-notifications-v1';
  let read = new Set();
  try { read = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
  let entries = [];
  let pending = false;
  let loaded = false;

  const unread = area => entries.filter(entry => entry.area === area && !read.has(entry.id));
  let renderActivity = () => {};

  function markRead(id) {
    if (read.has(id) || !entries.some(entry => entry.id === id)) return;
    try {
      for (const seen of JSON.parse(localStorage.getItem(storageKey) || '[]')) read.add(seen);
    } catch {}
    read.add(id);
    try { localStorage.setItem(storageKey, JSON.stringify([...read])); } catch {}
    renderActivity();
    window.dispatchEvent(new Event('relife:notification-read'));
  }

  function badge(element, number) {
    if (!element) return;
    element.hidden = number === 0;
    element.textContent = number > 99 ? '99+' : String(number);
    element.setAttribute('aria-label', `${number} unread notifications`);
  }

  function mount() {
    const trigger = document.querySelector('[data-notifications]');
    if (!trigger) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'supply-dialog relife-interaction-dialog';
    dialog.id = 'notifications-dialog';
    trigger.setAttribute('aria-controls', dialog.id);
    dialog.setAttribute('aria-labelledby', 'notifications-title');
    dialog.innerHTML = '<div class="supply-dialog-content"><header class="supply-dialog-header"><h2 id="notifications-title">Notifications</h2><form method="dialog"><button aria-label="Close">×</button></form></header><p role="status" data-notification-status></p><ul class="supply-list" data-notification-items></ul></div>';
    document.body.append(dialog);
    const list = dialog.querySelector('[data-notification-items]');
    const status = dialog.querySelector('[data-notification-status]');

    function render() {
      const unread = entries.filter(item => !read.has(item.id));
      badge(trigger.querySelector('[data-activity-count]'), unread.length);
      for (const area of ['map', 'match']) {
        badge(document.querySelector(`[data-tab="${routes[area]}"] [data-activity-count]`), unread.filter(item => item.area === area).length);
      }
      if (!dialog.open) return;
      status.textContent = entries.length ? '' : loaded ? 'No notifications yet.' : 'Loading notifications…';
      list.replaceChildren(...entries.map(item => {
        const row = document.createElement('li');
        row.className = 'relife-notification';
        const link = document.createElement('a');
        link.href = '#'+routes[item.area]+'?'+new URLSearchParams({item:item.target}).toString();
        const text = document.createElement('strong');
        text.textContent = `${labels[item.area]} · ${item.label}`;
        const detail = document.createElement('small');
        detail.textContent = `${item.detail} · ${new Date(item.created_at).toLocaleString(window.RelifeI18n?.locale || 'pt-BR')}${read.has(item.id) ? '' : ' · New'}`;
        link.append(text, detail);
        link.addEventListener('click', () => {
          dialog.close();
          markRead(item.id);
          if (location.hash === link.hash) window.dispatchEvent(new Event('hashchange'));
        });
        row.append(link);
        return row;
      }));
    }

    renderActivity = render;
    window.addEventListener('storage', event => {
      if (event.key !== storageKey) return;
      try { read = new Set(JSON.parse(event.newValue || '[]')); } catch { return; }
      render();
      window.dispatchEvent(new Event('relife:notification-read'));
    });

    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch('/api/notifications', {cache: 'no-store'});
        if (!response.ok) throw new Error('notification feed unavailable');
        const next = await response.json();
        const changed = !loaded || JSON.stringify(next) !== JSON.stringify(entries);
        entries = next;
        loaded = true;
        if (changed) {
          render();
          window.dispatchEvent(new Event('relife:activity-changed'));
        }
      } catch {
        status.textContent = 'Notifications unavailable. Retrying automatically.';
      } finally { pending = false; }
    }
    trigger.addEventListener('click', () => { dialog.showModal(); render(); void refresh(); });
    dialog.addEventListener('close', () => trigger.focus());
    window.addEventListener('focus', refresh);
    window.addEventListener('relife:supply-changed', refresh);
    setInterval(refresh, 4000);
    void refresh();

    const guide = document.createElement('dialog');
    guide.className = 'supply-dialog relife-interaction-dialog';
    guide.setAttribute('aria-labelledby', 'relife-tour-title');
    guide.innerHTML = `<div class="supply-dialog-content">
      <header class="supply-dialog-header"><div><small>RELIFE · GUIA DE CAMPO</small><h2 id="relife-tour-title">Acompanhe um resgate</h2></div><form method="dialog"><button aria-label="Fechar guia">×</button></form></header>
      <progress data-tour-progress max="5" value="1" aria-label="Progresso do roteiro"></progress>
      <p data-tour-step></p><h3 data-tour-heading></h3><p data-tour-text></p>
      <p class="relife-tour-check" data-tour-check></p>
      <p role="status" data-tour-feedback></p>
      <div class="relife-tour-actions"><button type="button" data-tour-back>Voltar</button><a data-tour-open></a>
        <button type="button" data-tour-demo hidden>Preparar caso fictício e abrir Match</button><button type="button" data-tour-next>Próximo</button></div></div>`;
    document.body.append(guide);
    const steps = [
      ['Registrar ou preparar um caso', 'No Field Data, registre um desaparecimento. Informe o que souber sobre a pessoa e o último local. Para seguir um caso pronto, carregue o exercício fictício.',
       'Confira: o registro cria uma busca ativa e leva ao Match.', '/import', 'Registrar caso'],
      ['Comparar candidatos no Match', 'Abra a busca e examine as semelhanças e divergências. Idade, nome e características combinadas ajudam a priorizar os registros.',
       'Confira: a pontuação orienta a triagem. Confirme um vínculo só depois de revisar as fontes.', '#conform', 'Abrir Match'],
      ['Acompanhar a ocorrência no Map', 'Abra um marcador vermelho ou visite Notifications. Em Location Details, abra Reports para ler o relato e Actions para acompanhar o que precisa de revisão.',
       'Confira: ao ler o último relato pendente, o ponto volta a azul. Ações a verificar continuam sinalizadas.', '#mapa', 'Abrir Map'],
      ['Revisar o histórico no Graph', 'Use a linha do tempo da pessoa para ligar os relatos, as ações e os locais.',
       'Confira: um relato de avistamento continua sendo uma evidência a verificar.', '#grafo', 'Abrir Graph'],
      ['Solicitar apoio em Supply', 'Registre um pedido para uma localidade com coordenadas ou carregue os pedidos fictícios pelo Field Data.',
       'Confira: o pedido aparece na tabela, no ponto do Map e na central de Notifications.', '#supply', 'Abrir Supply'],
    ];
    const tourTrigger = document.querySelector('[data-tour]');
    const next = guide.querySelector('[data-tour-next]');
    const back = guide.querySelector('[data-tour-back]');
    const open = guide.querySelector('[data-tour-open]');
    const demo = guide.querySelector('[data-tour-demo]');
    const feedback = guide.querySelector('[data-tour-feedback]');
    let step = 0;
    let exercise;
    try {
      step = Math.max(0, Math.min(steps.length - 1, Number(localStorage.getItem('relife-tour-step')) || 0));
      exercise = JSON.parse(localStorage.getItem('relife-tour-case') || 'null');
    } catch {}
    function updateStep() {
      const [heading, text, check, route, label] = steps[step];
      guide.querySelector('[data-tour-heading]').textContent = heading;
      guide.querySelector('[data-tour-text]').textContent = text;
      guide.querySelector('[data-tour-check]').textContent = check;
      guide.querySelector('[data-tour-step]').textContent = `Passo ${step + 1} de ${steps.length}`;
      guide.querySelector('progress').value = step + 1;
      const params = new URLSearchParams();
      if (step === 1 && exercise?.search_id) params.set('item', exercise.search_id);
      if (step === 2 && exercise?.report_id) params.set('item', exercise.report_id);
      if (step === 3 && exercise?.person_code) params.set('person_code', exercise.person_code);
      open.href = route + (params.size ? '?' + params : '');
      open.textContent = label;
      back.disabled = step === 0;
      demo.hidden = step !== 0;
      next.textContent = step === steps.length - 1 ? 'Concluir' : 'Próximo';
      feedback.textContent = '';
      try { localStorage.setItem('relife-tour-step', String(step)); } catch {}
    }
    function openTour() { updateStep(); guide.showModal(); }
    tourTrigger.addEventListener('click', openTour);
    guide.addEventListener('close', () => tourTrigger.focus());
    back.addEventListener('click', () => { step--; updateStep(); });
    next.addEventListener('click', () => {
      if (step === steps.length - 1) { step = 0; updateStep(); guide.close(); }
      else { step++; updateStep(); }
    });
    open.addEventListener('click', () => {
      if (location.hash === open.hash && open.hash) window.dispatchEvent(new Event('hashchange'));
      guide.close();
    });
    demo.addEventListener('click', async () => {
      demo.disabled = true;
      feedback.textContent = 'Preparando os registros fictícios…';
      try {
        const response = await fetch('/api/demo/rescue-exercise', {method:'POST'});
        if (response.status === 404) throw new Error('O exercício está desativado nesta instalação.');
        if (!response.ok) throw new Error('Não foi possível preparar o exercício. Tente novamente.');
        exercise = await response.json();
        try { localStorage.setItem('relife-tour-case', JSON.stringify(exercise)); } catch {}
        step = 1;
        updateStep();
        guide.close();
        location.hash = open.hash;
        void refresh();
      } catch (error) { feedback.textContent = error.message; }
      finally { demo.disabled = false; }
    });
    try {
      if (!location.hash && !localStorage.getItem('relife-tour-seen-v2')) {
        localStorage.setItem('relife-tour-seen-v2', '1');
        openTour();
      }
    } catch {}
  }
  window.RelifeInteraction = {mount, unread, markRead};
})();
