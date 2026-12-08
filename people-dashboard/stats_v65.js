(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  let active = null;

  function unmount() {
    if (!active) return;
    const current = active;
    active = null;
    current.dispose();
  }

  function mount(host) {
    unmount();
    host.innerHTML = `<section class="dashboard-stats" aria-label="Synthetic operation statistics" data-chat-context="synthetic-stats"><header><h2>STATS</h2><p>Click a KPI to inspect its records.</p></header><div data-stats-content role="status">Loading graph metrics…</div><p class="dashboard-stats__note">All counts come from synthetic graph records.</p><dialog class="dashboard-stats__dialog" aria-labelledby="dashboard-stats-dialog-title"><div data-stats-dialog></div></dialog></section>`;
    const section = host.querySelector('.dashboard-stats');
    const content = host.querySelector('[data-stats-content]');
    const dialog = host.querySelector('dialog');
    const dialogContent = host.querySelector('[data-stats-dialog]');
    let worker, request = 0, sequence = 0, disposed = false, metrics = [];
    const pending = new Map();
    section.relifeChatContext = () => ({type:'syntheticOperationStatistics', synthetic:true, source:'Relate synthetic exercise graph', metrics:metrics.map(({id,label,value}) => ({id,label,value}))});

    function rejectPending(message) {
      for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error(message)); }
      pending.clear();
    }
    function ask(action, payload) {
      return new Promise((resolve, reject) => {
        if (disposed || !worker) { reject(new Error('Statistics worker unavailable')); return; }
        const id = ++request;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('Statistics request timed out')); }, 20000);
        pending.set(id, {resolve,reject,timer});
        worker.postMessage({request:id,action,payload});
      });
    }
    function renderMetrics() {
      const rows = metrics.map(metric => `<tr><th scope="row"><button type="button" data-stat="${esc(metric.id)}">${esc(metric.label)}<small>View records</small></button></th><td><button type="button" data-stat="${esc(metric.id)}" aria-label="${esc(metric.value)} ${esc(metric.label)}; view details">${esc(metric.value)}</button></td></tr>`).join('');
      content.innerHTML = `<table><thead><tr><th scope="col">STATS</th><th scope="col">COUNT</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
    function modal(title, body) {
      dialogContent.innerHTML = `<div class="dashboard-stats__dialog-heading"><h2 id="dashboard-stats-dialog-title">${esc(title)}</h2><button type="button" data-close-stat aria-label="Close">×</button></div>${body}`;
      if (!dialog.open) dialog.showModal();
    }
    async function showDetails(id) {
      const metric = metrics.find(item => item.id === id);
      if (!metric) return;
      const token = ++sequence;
      modal(metric.label, '<p>Loading supporting records…</p>');
      try {
        const rows = await ask('stat-details', id);
        if (disposed || token !== sequence || !dialog.open) return;
        const items = rows.map(item => {
          const details = [item.age,item.height,item.weight,item.hair,item.eyes,item.glasses === 'Yes' ? 'Wears glasses' : null,item.clothing].filter(Boolean).map(esc).join(' · ');
          const action = [item.actionType,item.confirmation,item.actionSource].filter(Boolean).map(esc).join(' · ');
          return `<li><strong>${esc(item.name)}</strong><small>${esc(item.personId)}${details ? ` · ${details}` : ''}</small><p>${esc(item.summary ?? 'Synthetic person profile')}${action ? ` · ${action}` : ''}</p></li>`;
        }).join('');
        modal(metric.label, `<p>${esc(metric.description)} The results below are generated for this exercise, not live operational records.</p><p><strong>${rows.length}</strong> ${rows.length === 1 ? 'record' : 'records'}</p>${rows.length ? `<ul>${items}</ul>` : '<p>No records were returned for this metric.</p>'}`);
      } catch (error) {
        if (!disposed && token === sequence && dialog.open) modal(metric.label, `<p class="dashboard-stats__error" role="alert">Could not load supporting records: ${esc(error.message)}</p>`);
      }
    }
    function onClick(event) {
      const button = event.target.closest('button');
      if (button?.dataset.stat) showDetails(button.dataset.stat);
      else if (button?.hasAttribute('data-close-stat') || event.target === dialog) { sequence++; dialog.close(); }
    }
    function onClose() { sequence++; }
    section.addEventListener('click', onClick);
    dialog.addEventListener('close', onClose);
    active = {dispose() { disposed = true; sequence++; rejectPending('Statistics view closed'); if (dialog.open) dialog.close(); section.removeEventListener('click',onClick); dialog.removeEventListener('close',onClose); worker?.terminate(); }};
    try {
      worker = new Worker('/conform-demo/worker_v59.js', {type:'module'});
      worker.onmessage = ({data}) => {
        const item = pending.get(data.request);
        if (!item) return;
        pending.delete(data.request); clearTimeout(item.timer);
        if (data.error) item.reject(new Error(data.error)); else item.resolve(data.result);
      };
      worker.onerror = () => rejectPending('Could not start the Relate engine');
      worker.onmessageerror = () => rejectPending('Could not read the statistics response');
      ask('stats', null).then(result => { if (!disposed) { metrics = result; renderMetrics(); } }).catch(error => { if (!disposed) content.innerHTML = `<p class="dashboard-stats__error" role="alert">Could not load the synthetic metrics: ${esc(error.message)}</p>`; });
    } catch (error) {
      content.innerHTML = `<p class="dashboard-stats__error" role="alert">Could not load the synthetic metrics: ${esc(error.message)}</p>`;
    }
  }
  window.RelifeStats = {mount,unmount};
})();
