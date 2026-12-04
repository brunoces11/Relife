(() => {
  let dialog, opener, savedItems = [];
  const examples = [
    {declared_name: 'Lucas Almeida', role: 'Doctor', location: 'Central shelter', code: 'LUCAS', photo: '/operators/doctor.png'},
    {declared_name: 'Rafael Costa', role: 'Firefighter', location: 'Rescue team', code: 'RAFAE'},
    {declared_name: 'Mariana Souza', role: 'Nurse', location: 'Field hospital', code: 'MARIA', photo: '/operators/nurse.png'}
  ];
  const symbol = name => ({message: '<path d="M4 5h16v12H8l-4 3z"/><path d="M7 9h10M7 12h7"/>', phone: '<path d="M6 3 3.5 5.5c0 6.5 8.5 15 15 15L21 18l-4-4-2.5 2c-3-1-5.5-3.5-6.5-6.5L10 7z"/>'})[name];
  function contact(kind, value, name) {
    if (!value) return null;
    const a = document.createElement('a');
    a.className = 'operator-contact';
    a.href = kind === 'phone' ? `tel:${value.replace(/[^+0-9]/g, '')}` : `mailto:${encodeURIComponent(value)}`;
    a.setAttribute('aria-label', `${kind === 'phone' ? 'Call' : 'Email'} ${name}`);
    a.title = kind === 'phone' ? value : `Email ${value}`;
    a.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbol(kind)}</svg>`;
    return a;
  }
  function render(items) {
    const list = dialog.querySelector('[data-operator-list]');
    list.replaceChildren();
    dialog.querySelector('[data-operator-count]').textContent = `${items.length + examples.length} operators`;
    dialog.querySelector('[data-operator-empty]').hidden = true;
    for (const item of [...examples.map(example => ({...example, example: true})), ...items]) {
      const row = document.createElement('li'); row.className = 'operator-row';
      const avatar = document.createElement('span'); avatar.className = 'operator-avatar';
      if (item.photo) {
        const photo = document.createElement('img'); photo.src = item.photo; photo.alt = ''; avatar.append(photo);
      } else if (item.example) {
        avatar.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 19c.6-3 2.8-4.6 6.5-4.6s5.9 1.6 6.5 4.6"/></svg>';
      } else {
        avatar.textContent = item.declared_name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toUpperCase();
      }
      avatar.setAttribute('aria-hidden', 'true');
      const body = document.createElement('div'); body.className = 'operator-info';
      const name = document.createElement('strong'); name.textContent = item.declared_name;
      const role = document.createElement('span'); role.textContent = item.role || 'Role not provided';
      const meta = document.createElement('small');
      const joined = item.example ? 'Example' : item.created_at ? `Joined ${new Intl.DateTimeFormat('en', {dateStyle: 'medium'}).format(new Date(item.created_at))}` : 'Join date unavailable';
      meta.textContent = [item.code, item.location || 'Location not provided', joined].join(' · ');
      body.append(name, role, meta);
      const actions = document.createElement('div'); actions.className = 'operator-actions';
      for (const link of [contact('message', item.email, item.declared_name), contact('phone', item.phone, item.declared_name)]) if (link) actions.append(link);
      row.append(avatar, body, actions); list.append(row);
    }
  }
  async function load() {
    const status = dialog.querySelector('[data-operator-count]');
    status.textContent = 'Loading…';
    const response = await fetch('/api/operators', {cache: 'no-store'});
    if (!response.ok) throw new Error('List request failed');
    const items = await response.json();
    if (!Array.isArray(items)) throw new Error('Invalid response');
    savedItems = items;
    render(items);
  }
  function error(message) {
    const feedback = dialog.querySelector('[data-operator-error]');
    feedback.textContent = message; feedback.hidden = !message;
  }
  function setup() {
    dialog = document.createElement('dialog'); dialog.className = 'operators-dialog';
    dialog.setAttribute('aria-labelledby', 'operators-title');
    dialog.innerHTML = `<div class="operators-content">
      <header class="operators-header"><div><span class="operators-eyebrow">RELIFE · FIELD TEAM</span><h2 id="operators-title">Operators</h2><p>People contributing field information.</p></div><div class="operators-header-actions"><button type="button" class="operators-add" data-operator-add>+ Add operator</button><button type="button" class="operators-close" data-operator-close aria-label="Close">×</button></div></header>
      <form class="operators-form" data-operator-form hidden><h3>New operator</h3><div class="operators-fields">
        <label>Full name <span>Required</span><input name="declared_name" maxlength="100" required autocomplete="name" value="Alex Morgan"></label>
        <label>Role<input name="role" maxlength="100" value="Volunteer"></label>
        <label>Location<input name="location" maxlength="100" value="Central shelter"></label>
        <label>Email<input name="email" type="email" maxlength="254" autocomplete="email" value="alex@example.com"></label>
        <label>Phone<input name="phone" type="tel" maxlength="30" pattern="[+0-9 ()-]{3,30}" autocomplete="tel" value="+55 11 0000-0000"></label>
      </div><p class="operators-hint">The prefilled details are fictional. Edit them before saving a real operator. A unique five-letter code is assigned automatically.</p><div class="operators-form-actions"><button type="button" data-operator-cancel>Back</button><button type="submit">Add operator</button></div></form>
      <p class="operators-error" data-operator-error role="alert" hidden></p>
      <section data-operator-directory aria-labelledby="operators-list-title"><div class="operators-list-heading"><h3 id="operators-list-title">Team members</h3><span data-operator-count aria-live="polite"></span></div><p class="operators-examples-note">Example profiles are fictional.</p><p class="operators-empty" data-operator-empty hidden>No operators registered yet.</p><ul class="operators-list" data-operator-list></ul></section>
    </div>`;
    document.body.append(dialog);
    const form = dialog.querySelector('[data-operator-form]');
    const directory = dialog.querySelector('[data-operator-directory]');
    const add = dialog.querySelector('[data-operator-add]');
    function showForm(show) {
      form.hidden = !show; directory.hidden = show; add.hidden = show;
      dialog.querySelector('#operators-title').textContent = show ? 'Add operator' : 'Operators';
      if (show) form.elements.declared_name.focus();
    }
    add.addEventListener('click', () => { form.reset(); error(''); showForm(true); });
    dialog.querySelector('[data-operator-cancel]').addEventListener('click', () => { showForm(false); form.reset(); error(''); add.focus(); });
    dialog.querySelector('[data-operator-close]').addEventListener('click', () => dialog.close());
    let pointerStartedOutside = false;
    const outside = event => {
      const bounds = dialog.getBoundingClientRect();
      return event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom);
    };
    dialog.addEventListener('pointerdown', event => { pointerStartedOutside = outside(event); });
    dialog.addEventListener('click', event => {
      if (pointerStartedOutside && outside(event)) dialog.close();
      pointerStartedOutside = false;
    });
    dialog.addEventListener('close', () => { showForm(false); form.reset(); opener?.focus(); });
    form.addEventListener('submit', async event => {
      event.preventDefault(); error('');
      const button = form.querySelector('[type="submit"]'); button.disabled = true;
      const data = Object.fromEntries(new FormData(form));
      for (const key of Object.keys(data)) { data[key] = data[key].trim(); if (!data[key]) delete data[key]; }
      try {
        const response = await fetch('/api/operators', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
        if (response.status === 422) { error('Please check the operator details and try again.'); return; }
        if (!response.ok) throw new Error('Creation failed');
        const created = await response.json(); form.reset(); showForm(false);
        try { await load(); } catch (_) { savedItems = [...savedItems, created]; render(savedItems); error('Operator added, but the complete list could not be refreshed. Close and reopen this window.'); }
      } catch (_) {
        showForm(false);
        error('The result is unknown. The operator may have been added; close and reopen this window to check the list before trying again.');
      } finally { button.disabled = false; }
    });
  }
  window.RelifeOperators = {async open(button) {
    if (!dialog) setup(); opener = button; error('');
    savedItems = []; render(savedItems);
    dialog.querySelector('[data-operator-empty]').hidden = true;
    dialog.showModal();
    try { await load(); } catch (_) { dialog.querySelector('[data-operator-count]').textContent = 'Unavailable'; error('Could not load operators. Close and reopen this window to try again.'); }
  }};
})();
