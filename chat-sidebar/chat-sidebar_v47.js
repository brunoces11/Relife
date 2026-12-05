(() => {
  const frame = document.querySelector('#app > .app-frame');
  const main = frame?.querySelector(':scope > .main-area');
  if (!main) return;

  const storageKey = 'relife.chat-sidebar.v1';
  const chatKey = 'relife.chat.v1.event.';
  const activeKey = 'relife.chat.v1.active';
  const demoReply = 'This is a preview reply. Your conversation is saved in this browser.';
  const collapsedWidth = 32.4;
  const defaultWidth = 360;
  const snapWidth = 100;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch (_) { /* Use defaults. */ }
  let width = Number.isFinite(saved.width) ? Math.max(180, Math.min(960, saved.width)) : defaultWidth;
  let collapsed = saved.collapsed === true;
  let drag = null;
  let chats = [];
  let activeChat = null;

  const panel = document.createElement('aside');
  panel.className = 'chat-sidebar';
  panel.setAttribute('aria-label', 'Chat');
  panel.innerHTML = `
    <div class="chat-sidebar__handle" role="separator" tabindex="0" aria-label="Resize chat sidebar" aria-orientation="vertical"></div>
    <button class="chat-sidebar__toggle" type="button" aria-controls="chat-sidebar-body"></button>
    <div class="chat-sidebar__body" id="chat-sidebar-body">
      <header class="chat-sidebar__header">
        <span class="chat-sidebar__mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4 2v-4a7.5 7.5 0 1 1 15-5.5Z"/><path d="M8.5 11.5h7M8.5 14.5h4"/></svg></span>
        <div class="chat-sidebar__heading"><h2>Chat</h2><p>Local · Preview</p></div>
        <div class="chat-sidebar__actions">
          <select class="chat-sidebar__sessions" aria-label="Chat sessions" title="Chats saved in this browser"></select>
          <button class="chat-sidebar__new" type="button" aria-label="New chat" title="New chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
        </div>
      </header>
      <div class="chat-sidebar__messages" role="log" aria-live="polite" aria-relevant="additions"></div>
      <form class="chat-sidebar__composer"><label class="sr-only" for="chat-sidebar-input">Write a message</label><input class="chat-sidebar__input" id="chat-sidebar-input" type="text" placeholder="Write a message..." autocomplete="off"><button class="chat-sidebar__send" type="submit" aria-label="Send message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></button></form>
    </div>`;
  main.after(panel);

  const toggle = panel.querySelector('.chat-sidebar__toggle');
  const handle = panel.querySelector('.chat-sidebar__handle');
  const body = panel.querySelector('.chat-sidebar__body');
  const messages = panel.querySelector('.chat-sidebar__messages');
  const input = panel.querySelector('.chat-sidebar__input');
  const sessions = panel.querySelector('.chat-sidebar__sessions');
  const newChat = panel.querySelector('.chat-sidebar__new');
  const status = document.createElement('p');
  status.className = 'chat-sidebar__status';
  status.setAttribute('role', 'status');

  function newId() {
    return crypto.getRandomValues(new Uint32Array(4)).join('-');
  }

  function readChats() {
    const entries = [];
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(chatKey)) continue;
      let entry;
      try { entry = JSON.parse(localStorage.getItem(key)); } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
      const isChat = typeof entry?.chatId === 'string' && entry.chatId.length > 0 && Number.isFinite(entry.at);
      const isCreation = entry?.user === undefined && entry?.assistant === undefined;
      const isTurn = typeof entry?.user === 'string' && typeof entry?.assistant === 'string';
      if (isChat && (isCreation || isTurn)) entries.push({ ...entry, key });
    }
    entries.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
    const grouped = new Map();
    for (const entry of entries) {
      if (!grouped.has(entry.chatId)) grouped.set(entry.chatId, {id: entry.chatId, number: grouped.size + 1, turns: []});
      const chat = grouped.get(entry.chatId);
      chat.updatedAt = entry.at;
      if (typeof entry.user === 'string' && typeof entry.assistant === 'string') chat.turns.push(entry);
    }
    return [...grouped.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function chatTitle(chat) {
    const firstMessage = chat.turns[0]?.user.replace(/\s+/g, ' ');
    if (!firstMessage) return `New chat ${chat.number}`;
    const characters = Array.from(firstMessage);
    return characters.length > 50 ? `${characters.slice(0, 50).join('')}…` : firstMessage;
  }

  function addMessage(author, content, isUser) {
    const item = document.createElement('article');
    item.className = `chat-sidebar__message${isUser ? ' is-user' : ''}`;
    const label = document.createElement('strong');
    label.textContent = author;
    const bubble = document.createElement('div');
    bubble.className = 'chat-sidebar__bubble';
    bubble.textContent = content;
    item.append(label, bubble);
    messages.append(item);
  }

  function renderChat() {
    const chat = chats.find(item => item.id === activeChat);
    const placeholder = new Option('Chat history', '', false, !chat);
    placeholder.disabled = true;
    sessions.replaceChildren(placeholder, ...chats.map(item => {
      const option = new Option(chatTitle(item), item.id);
      option.title = chatTitle(item);
      return option;
    }));
    sessions.value = chat?.id ?? '';
    sessions.disabled = chats.length === 0;
    sessions.title = chat ? chatTitle(chat) : 'Chats saved in this browser';

    messages.replaceChildren();
    if (chat?.turns.length) {
      for (const turn of chat.turns) {
        addMessage('You', turn.user, true);
        addMessage('RELIFE', turn.assistant, false);
      }
    } else {
      const empty = document.createElement('p');
      empty.className = 'chat-sidebar__empty';
      const title = document.createElement('strong');
      title.textContent = 'Start a new conversation';
      const hint = document.createElement('span');
      hint.textContent = 'Your chats stay in this browser. Use + for a new chat or the menu to return to one. Replies are simulated in this preview.';
      empty.append(title, hint);
      messages.append(empty);
    }
    messages.append(status);
    messages.scrollTop = messages.scrollHeight;
  }

  function selectChat(id) {
    activeChat = id;
    status.textContent = '';
    try { localStorage.setItem(activeKey, id); } catch (_) {
      status.textContent = 'The selected chat could not be saved.';
    }
    renderChat();
  }

  function saveChatEvent(id, turn) {
    let entry;
    let chat;
    try {
      chats = readChats();
      chat = chats.find(item => item.id === id);
      entry = {chatId: id, at: Math.max(Date.now(), (chat?.updatedAt ?? 0) + 1), ...turn};
      // Each turn has its own key so another tab can append without replacing this turn.
      localStorage.setItem(chatKey + newId(), JSON.stringify(entry));
    } catch (_) {
      status.textContent = 'Could not save this chat. Check your browser storage and try again.';
      return false;
    }
    if (!chat) {
      chat = {id, number: chats.length + 1, turns: []};
      chats.push(chat);
    }
    chat.updatedAt = entry.at;
    if (turn) chat.turns.push(entry);
    chats.sort((a, b) => b.updatedAt - a.updatedAt);
    selectChat(id);
    return true;
  }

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
    const opening = !collapsed && panel.classList.contains('is-collapsed');
    panel.style.setProperty('--chat-width', `${actualWidth}px`);
    panel.classList.toggle('is-collapsed', collapsed);
    body.inert = collapsed;
    if (opening) messages.scrollTop = messages.scrollHeight;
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
  newChat.addEventListener('click', () => {
    if (!saveChatEvent(newId())) return;
    input.value = '';
    input.focus();
  });
  sessions.addEventListener('change', () => {
    selectChat(sessions.value);
    input.value = '';
  });
  panel.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (saveChatEvent(activeChat ?? newId(), {user: text, assistant: demoReply})) input.value = '';
  });
  window.addEventListener('storage', event => {
    if (event.key !== null && !event.key.startsWith(chatKey)) return;
    try {
      if (event.storageArea !== localStorage) return;
      chats = readChats();
    } catch (_) {
      status.textContent = 'Chat history is unavailable. Check your browser storage.';
      return;
    }
    if (!chats.some(chat => chat.id === activeChat)) activeChat = null;
    renderChat();
  });
  try {
    chats = readChats();
    const selected = localStorage.getItem(activeKey);
    activeChat = chats.find(chat => chat.id === selected)?.id ?? chats[0]?.id ?? null;
  } catch (_) {
    status.textContent = 'Chat history is unavailable. Check your browser storage.';
  }
  renderChat();
  render();
})();
