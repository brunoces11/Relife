(() => {
  const routes = {map: 'mapa', match: 'conform', supply: 'supply'};
  const labels = {map: 'Map', match: 'Match', supply: 'Supply'};
  const storageKey = 'relife-read-notifications-v1';
  let read = new Set();
  try { read = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
  let entries = [];
  let pending = false;
  let loaded = false;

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
        detail.textContent = `${item.detail} · ${new Date(item.created_at).toLocaleString((window.RelifeI18n?.locale || 'pt-BR'))}${read.has(item.id) ? '' : ' · New'}`;
        link.append(text, detail);
        link.addEventListener('click', () => {
          read.add(item.id);
          try { localStorage.setItem(storageKey, JSON.stringify([...read])); } catch {}
          dialog.close();
          render();
          if (location.hash === link.hash) window.dispatchEvent(new Event('hashchange'));
        });
        row.append(link);
        return row;
      }));
    }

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
    guide.innerHTML = '<div class="supply-dialog-content"><header class="supply-dialog-header"><h2 id="relife-tour-title">Explore ReLife</h2><form method="dialog"><button aria-label="Close">×</button></form></header><p data-tour-text></p><div class="relife-tour-actions"><button type="button" data-tour-back>Back</button><a data-tour-open>Open feature</a><button type="button" data-tour-next>Next</button></div></div>';
    document.body.append(guide);
    const steps = [
      ['Try Field data to register a fictional missing person or load the demonstration packages.', '/import'],
      ['Open Supply to register a request and follow it on Map.', '#supply'],
      ['Open Notifications to jump directly to new reports, searches and requests.', '#notifications'],
      ['Explore a person’s evidence in Graph using the filters on the left.', '#grafo'],
    ];
    let step = 0;
    const tourTrigger = document.querySelector('[data-tour]');
    const next = guide.querySelector('[data-tour-next]');
    const back = guide.querySelector('[data-tour-back]');
    const open = guide.querySelector('[data-tour-open]');
    function updateStep() {
      guide.querySelector('[data-tour-text]').textContent = steps[step][0];
      open.href = steps[step][1];
      back.disabled = step === 0;
      next.textContent = step === steps.length - 1 ? 'Done' : 'Next';
    }
    function openTour() { step = 0; updateStep(); guide.showModal(); }
    tourTrigger.addEventListener('click', openTour);
    guide.addEventListener('close', () => tourTrigger.focus());
    back.addEventListener('click', () => { step--; updateStep(); });
    next.addEventListener('click', () => {
      if (step === steps.length - 1) guide.close();
      else { step++; updateStep(); }
    });
    open.addEventListener('click', event => {
      guide.close();
      if (open.hash === '#notifications') { event.preventDefault(); trigger.click(); }
    });
    try {
      if (!location.hash && !localStorage.getItem('relife-tour-seen-v1')) {
        localStorage.setItem('relife-tour-seen-v1', '1');
        openTour();
      }
    } catch {}
  }
  window.RelifeInteraction = {mount};
})();
