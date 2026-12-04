(() => {
  const frame = document.querySelector('#app > .app-frame');
  const main = frame?.querySelector(':scope > .main-area');
  if (!main) return;

  const storageKey = 'relife.chat-sidebar.v1';
  const collapsedWidth = 32.4;
  const defaultWidth = 360;
  const snapWidth = 100;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch (_) { /* Use defaults. */ }
  let width = Number.isFinite(saved.width) ? Math.max(180, Math.min(960, saved.width)) : defaultWidth;
  let collapsed = saved.collapsed === true;
  let drag = null;

  const panel = document.createElement('aside');
  panel.className = 'chat-sidebar';
  panel.setAttribute('aria-label', 'Chat');
  panel.innerHTML = `
    <div class="chat-sidebar__handle" role="separator" tabindex="0" aria-label="Resize chat sidebar" aria-orientation="vertical"></div>
    <button class="chat-sidebar__toggle" type="button" aria-controls="chat-sidebar-body"></button>
    <div class="chat-sidebar__body" id="chat-sidebar-body">
      <header class="chat-sidebar__header">
        <span class="chat-sidebar__mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4 2v-4a7.5 7.5 0 1 1 15-5.5Z"/><path d="M8.5 11.5h7M8.5 14.5h4"/></svg></span>
        <div><h2>Chat</h2></div>
      </header>
      <div class="chat-sidebar__messages" role="log" aria-live="polite" aria-relevant="additions">
        <span class="chat-sidebar__day">Example conversation</span>
        <article class="chat-sidebar__message"><strong>RELIFE</strong><div class="chat-sidebar__bubble">Hello! How can I help you organize information today?</div></article>
        <article class="chat-sidebar__message is-user"><strong>You</strong><div class="chat-sidebar__bubble">How can I start a search?</div></article>
        <article class="chat-sidebar__message"><strong>RELIFE</strong><div class="chat-sidebar__bubble">Start by adding the information available, such as a person, a location or field data.</div></article>
      </div>
      <form class="chat-sidebar__composer"><label class="sr-only" for="chat-sidebar-input">Write a message</label><input class="chat-sidebar__input" id="chat-sidebar-input" type="text" placeholder="Write a message..." autocomplete="off"><button class="chat-sidebar__send" type="submit" aria-label="Send message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></button></form>
    </div>`;
  main.after(panel);

  const toggle = panel.querySelector('.chat-sidebar__toggle');
  const handle = panel.querySelector('.chat-sidebar__handle');
  const body = panel.querySelector('.chat-sidebar__body');
  const messages = panel.querySelector('.chat-sidebar__messages');
  const input = panel.querySelector('.chat-sidebar__input');

  function limits() {
    const viewport = document.documentElement.clientWidth;
    if (viewport <= 760) return { min: Math.min(260, viewport - 20), max: Math.max(1, Math.min(960, viewport - 20)) };
    const leftWidth = frame.querySelector(':scope > .sidebar')?.getBoundingClientRect().width || 0;
    const max = Math.max(180, Math.min(960, viewport - leftWidth - 340));
    return { min: Math.min(260, max), max };
  }
  function clamp(value) {
    const { min, max } = limits();
    return Math.max(min, Math.min(max, value));
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({ width, collapsed })); } catch (_) { /* Storage is optional. */ }
  }
  function render() {
    const actualWidth = collapsed ? collapsedWidth : clamp(width);
    panel.style.setProperty('--chat-width', `${actualWidth}px`);
    panel.classList.toggle('is-collapsed', collapsed);
    body.inert = collapsed;
    toggle.setAttribute('aria-expanded', String(!collapsed));
    document.querySelector('[data-open-chat]')?.setAttribute('aria-pressed', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Expand chat sidebar' : 'Collapse chat sidebar');
    toggle.title = collapsed ? 'Expand chat sidebar' : 'Collapse chat sidebar';
    toggle.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${collapsed ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}"/></svg>`;
    handle.setAttribute('aria-valuemin', String(collapsedWidth));
    handle.setAttribute('aria-valuemax', String(Math.round(limits().max)));
    handle.setAttribute('aria-valuenow', String(Math.round(actualWidth)));
  }
  toggle.addEventListener('click', () => { collapsed = !collapsed; render(); save(); });
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    drag = { id: event.pointerId, startX: event.clientX, startWidth: collapsed ? collapsedWidth : clamp(width), previousWidth: width, previousCollapsed: collapsed, cursor: document.body.style.cursor, userSelect: document.body.style.userSelect };
    handle.setPointerCapture(event.pointerId);
    panel.classList.add('is-resizing');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });
  handle.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const next = drag.startWidth + drag.startX - event.clientX;
    collapsed = next < snapWidth;
    if (!collapsed) width = clamp(next);
    render();
  });
  function finishDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type === 'pointercancel') { width = drag.previousWidth; collapsed = drag.previousCollapsed; }
    const { cursor, userSelect } = drag;
    drag = null;
    panel.classList.remove('is-resizing');
    document.body.style.cursor = cursor;
    document.body.style.userSelect = userSelect;
    render();
    save();
  }
  handle.addEventListener('pointerup', finishDrag);
  handle.addEventListener('pointercancel', finishDrag);
  handle.addEventListener('lostpointercapture', finishDrag);
  handle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = collapsed && event.key === 'ArrowLeft'
      ? limits().min
      : (collapsed ? collapsedWidth : clamp(width)) + (event.key === 'ArrowLeft' ? 24 : -24);
    collapsed = next < snapWidth;
    if (!collapsed) width = clamp(next);
    render(); save();
  });
  window.addEventListener('resize', render);
  panel.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const addMessage = (author, content, isUser) => {
      const item = document.createElement('article');
      item.className = `chat-sidebar__message${isUser ? ' is-user' : ''}`;
      const label = document.createElement('strong');
      label.textContent = author;
      const bubble = document.createElement('div');
      bubble.className = 'chat-sidebar__bubble';
      bubble.textContent = content;
      item.append(label, bubble);
      messages.append(item);
    };
    addMessage('You', text, true);
    addMessage('RELIFE', 'This is a simulated conversation. Your message was not sent.', false);
    input.value = '';
    messages.scrollTop = messages.scrollHeight;
  });
  render();
})();
