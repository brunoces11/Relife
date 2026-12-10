(() => {
  const frame = document.querySelector('#app > .app-frame');
  const main = frame?.querySelector(':scope > .main-area');
  if (!main) return;

  const storageKey = 'relife.chat-sidebar.v1';
  const chatKey = 'relife.chat.v1.event.';
  const activeKey = 'relife.chat.v1.active';
  const requests = new Map();
  const volatileTurns = new Map();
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
  let pendingMatch = null;
  let pendingSite = null;

  const panel = document.createElement('aside');
  panel.className = 'chat-sidebar';
  panel.setAttribute('aria-label', 'Chat');
  panel.innerHTML = `
    <div class="chat-sidebar__handle" role="separator" tabindex="0" aria-label="Resize chat sidebar" aria-orientation="vertical"></div>
    <button class="chat-sidebar__toggle" type="button" aria-controls="chat-sidebar-body"></button>
    <div class="chat-sidebar__body" id="chat-sidebar-body">
      <header class="chat-sidebar__header">
        <span class="chat-sidebar__mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4 2v-4a7.5 7.5 0 1 1 15-5.5Z"/><path d="M8.5 11.5h7M8.5 14.5h4"/></svg></span>
        <div class="chat-sidebar__heading"><h2>Chat</h2></div>
        <div class="chat-sidebar__actions">
          <select class="chat-sidebar__sessions" aria-label="Chat sessions" title="Chats saved in this browser"></select>
          <button class="chat-sidebar__new" type="button" aria-label="New chat" title="New chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
        </div>
      </header>
      <div class="chat-sidebar__messages" role="log" aria-live="polite" aria-relevant="additions"></div>
      <div class="chat-sidebar__match-context" hidden aria-live="polite"><span></span><button type="button" aria-label="Remove Match search context" title="Remove Match search context">×</button></div>
      <div class="chat-sidebar__match-context chat-sidebar__site-context" hidden aria-live="polite"><span><strong>Anexado</strong> · <span>Local selecionado</span>: <b data-i18n-skip></b></span><button type="button" aria-label="Remover contexto do local" title="Remover contexto do local">×</button></div>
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
  const matchTag = panel.querySelector('.chat-sidebar__match-context');
  const siteTag = panel.querySelector('.chat-sidebar__site-context');
  function renderSiteTag() { siteTag.hidden = !pendingSite; siteTag.querySelector('b').textContent = pendingSite?.name ?? ''; }
  siteTag.querySelector('button').addEventListener('click', () => { pendingSite = null; renderSiteTag(); });
  function renderMatchTag() {
    matchTag.hidden = !pendingMatch;
    matchTag.querySelector('span').textContent = pendingMatch
      ? `Match search · ${pendingMatch.counts.shown} results · case and results will be sent to OpenAI for comparison when you send.` : '';
  }
  matchTag.querySelector('button').addEventListener('click', () => { pendingMatch = null; renderMatchTag(); });
  const status = document.createElement('p');
  status.className = 'chat-sidebar__status';
  status.setAttribute('role', 'status');

  function newId() {
    return crypto.getRandomValues(new Uint32Array(4)).join('-');
  }

  function hasGraphContext(context) {
    const components = context?.components;
    return ['grafo', 'graph'].includes(context?.screen?.tab)
      || ['#grafo', '#graph'].includes(context?.screen?.hash)
      || (Array.isArray(components) && components.some(component => component?.type === 'graph'));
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
    for (let index = 0; index < entries.length; index++) {
      if (volatileTurns.has(entries[index].key)) entries[index] = volatileTurns.get(entries[index].key);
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
    if (isUser) bubble.textContent = content;
    else renderMarkdown(bubble, content);
    item.append(label, bubble);
    messages.append(item);
  }

  function appendInline(parent, text) {
    const pattern = /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*]+)\*|_([^_]+)_)/g;
    let position = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index > position) parent.append(document.createTextNode(text.slice(position, match.index)));
      const token = match[0];
      let element;
      if (match[2] !== undefined) {
        let url;
        try { url = new URL(match[3], window.location.origin); } catch (_) { url = null; }
        if (url && ['http:', 'https:', 'mailto:'].includes(url.protocol)) {
          element = document.createElement('a');
          element.href = url.href;
          element.target = '_blank';
          element.rel = 'noopener noreferrer';
          element.textContent = match[2];
        }
      } else if (match[6] !== undefined) {
        element = document.createElement('code');
        element.textContent = match[6];
      } else {
        element = document.createElement(match[4] !== undefined || match[5] !== undefined ? 'strong' : 'em');
        element.textContent = match[4] ?? match[5] ?? match[7] ?? match[8];
      }
      parent.append(element || document.createTextNode(token));
      position = match.index + token.length;
    }
    if (position < text.length) parent.append(document.createTextNode(text.slice(position)));
  }

  function renderMarkdown(target, markdown) {
    const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
    let index = 0;
    target.replaceChildren();
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      if (/^\s*```/.test(line)) {
        const code = [];
        index++;
        while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) code.push(lines[index++]);
        if (index < lines.length) index++;
        const pre = document.createElement('pre');
        const block = document.createElement('code');
        block.textContent = code.join('\n');
        pre.append(block);
        target.append(pre);
        continue;
      }
      const heading = /^(#{1,3})\s+(.+)$/.exec(line);
      if (heading) {
        const element = document.createElement(`h${heading[1].length + 1}`);
        appendInline(element, heading[2]);
        target.append(element);
        index++;
        continue;
      }
      const listItem = /^\s*([-*+]|\d+\.)\s+(.+)$/.exec(line);
      if (listItem) {
        const ordered = /^\d/.test(listItem[1]);
        const list = document.createElement(ordered ? 'ol' : 'ul');
        while (index < lines.length) {
          const item = /^\s*([-*+]|\d+\.)\s+(.+)$/.exec(lines[index]);
          if (!item || /^\d/.test(item[1]) !== ordered) break;
          const element = document.createElement('li');
          appendInline(element, item[2]);
          list.append(element);
          index++;
        }
        target.append(list);
        continue;
      }
      if (/^\s*>/.test(line)) {
        const quote = document.createElement('blockquote');
        while (index < lines.length && /^\s*>/.test(lines[index])) {
          const paragraph = document.createElement('p');
          appendInline(paragraph, lines[index++].replace(/^\s*>\s?/, ''));
          quote.append(paragraph);
        }
        target.append(quote);
        continue;
      }
      const paragraph = [];
      while (index < lines.length && lines[index].trim()
        && !/^\s*```|^#{1,3}\s|^\s*([-*+]|\d+\.)\s|^\s*>/.test(lines[index])) {
        paragraph.push(lines[index++]);
      }
      const element = document.createElement('p');
      appendInline(element, paragraph.join(' '));
      target.append(element);
    }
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
        if (turn.assistant) addMessage(turn.mode === 'openai' ? 'RELIFE' : 'RELIFE · Preview', turn.assistant, false);
        if (turn.state && turn.state !== 'completed' || turn.unsaved) {
          const note = document.createElement('p');
          note.className = 'chat-sidebar__status';
          note.textContent = turn.unsaved ? 'This chat update could not be saved. Copy it before leaving this page.'
            : turn.state === 'pending' && requests.has(chat.id) ? 'RELIFE is responding…'
            : turn.error || 'Response interrupted. Retry may generate another response.';
          messages.append(note);
          if (turn === chat.turns.at(-1) && !turn.unsaved && !requests.has(chat.id)) {
            const retry = document.createElement('button');
            retry.type = 'button'; retry.className = 'chat-sidebar__retry'; retry.textContent = 'Retry response';
            retry.addEventListener('click', () => sendTurn(turn));
            messages.append(retry);
          }
        }
      }
    } else {
      const empty = document.createElement('p');
      empty.className = 'chat-sidebar__empty';
      const title = document.createElement('strong');
      title.textContent = 'Start a new conversation';
      const hint = document.createElement('span');
      hint.textContent = 'Chat history is saved in this browser. Screen context is sent to OpenAI except in Graph, where data stays local. Use + to start a separate chat.';
      empty.append(title, hint);
      messages.append(empty);
    }
    const busy = requests.has(activeChat);
    input.disabled = busy;
    panel.querySelector('.chat-sidebar__send').disabled = busy;
    messages.setAttribute('aria-busy', String(busy));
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

  function writeEntry(entry, activate = false) {
    try {
      localStorage.setItem(entry.key, JSON.stringify(entry));
      volatileTurns.delete(entry.key);
      chats = readChats();
    } catch (_) {
      status.textContent = 'Could not save this chat. Check your browser storage and try again.';
      return false;
    }
    if (activate) selectChat(entry.chatId); else renderChat();
    return true;
  }

  function saveChatEvent(id, turn) {
    try {
      chats = readChats();
      const chat = chats.find(item => item.id === id);
      const entry = {key: chatKey + newId(), chatId: id,
        at: Math.max(Date.now(), (chat?.updatedAt ?? 0) + 1), ...turn};
      return writeEntry(entry, true) ? entry : null;
    } catch (_) {
      status.textContent = 'Could not save this chat. Check your browser storage and try again.';
      return null;
    }
  }

  const errors = {
    chat_not_configured: 'OpenAI is not configured. Set OPENAI_API_KEY on the server and restart it.',
    match_context_changed: 'Match search changed or is loading. Use Ask AI again to attach the current results.',
    graph_data_local_only: 'Graph data stays local. Use the read-only questions in the Graph tab instead of AI chat.',
    openai_credentials_invalid: 'The server OpenAI key was rejected. Check its configuration.',
    chat_rate_limited: 'Chat request limit reached. Wait a minute and retry.',
    chat_busy: 'The assistant is busy. Please retry shortly.',
    openai_rate_limited: 'OpenAI request limit reached. Please retry shortly.',
    chat_invalid_or_oversized_context: 'This conversation or screen context is too large or invalid. Start a new chat or reduce the displayed data.',
    chat_request_too_large: 'This conversation is too large. Start a new chat or reduce the displayed data.',
    chat_context_too_large: 'The screen context is too large to send completely. Reduce the displayed data.',
    chat_context_unavailable: 'The current screen context could not be collected. No message was sent.',
    openai_response_incomplete: 'OpenAI did not complete the response. Please retry.',
    openai_empty_response: 'OpenAI returned no response. Please retry.',
    openai_unavailable: 'OpenAI is unavailable. Please retry shortly.',
    chat_origin_rejected: 'The server rejected this page origin. Open RELIFE from its application URL.',
  };

  async function sendTurn(retryTurn = null) {
    const text = retryTurn?.user ?? input.value.trim();
    if (!text) return;
    const id = retryTurn?.chatId ?? activeChat ?? newId();
    if (requests.has(id)) return;
    let context;
    try {
      if (!window.RelifeChatContext) throw new Error('chat_context_unavailable');
      context = window.RelifeChatContext.capture();
      let match = retryTurn ? retryTurn.uiContext?.components?.find(component => component?.type === 'matchSearch') : pendingMatch;
      if (!retryTurn && match?.source === 'Relate operational Match') {
        const operational = document.querySelector('#workspace iframe[data-operational-match]');
        const fresh = operational?.contentDocument?.querySelector('.operational-match')?.relifeMatchContext();
        if (fresh?.searchId !== match.searchId) {
          pendingMatch = null;
          renderMatchTag();
          throw new Error('match_context_changed');
        }
        match = fresh;
      }
      if (match) {
        if (hasGraphContext(context)) throw new Error('graph_data_local_only');
        if (!Array.isArray(context.components)) throw new Error('chat_context_unavailable');
        context.components.push(match);
        if (JSON.stringify(context).length > 190000) throw new Error('chat_context_too_large');
      }
      const site = retryTurn ? retryTurn.uiContext?.components?.find(component => component?.type === 'mapLocation') : pendingSite;
      if (site) {
        if (hasGraphContext(context)) throw new Error('graph_data_local_only');
        if (!Array.isArray(context.components)) throw new Error('chat_context_unavailable');
        context.components.push(site);
        if (JSON.stringify(context).length > 190000) throw new Error('chat_context_too_large');
      }
    } catch (error) {
      status.textContent = errors[error.message] || errors.chat_context_unavailable;
      return;
    }
    if (text.length > 8000) { status.textContent = 'Messages can contain up to 8,000 characters.'; return; }
    const requestId = newId();
    const controller = new AbortController();
    requests.set(id, requestId);
    let entry;
    if (retryTurn) {
      entry = {...retryTurn, uiContext: context, requestId, state: 'pending', error: '', mode: 'openai'};
      if (!writeEntry(entry)) { requests.delete(id); renderChat(); return; }
    } else {
      entry = saveChatEvent(id, {user: text, assistant: '', uiContext: context,
        requestId, messageId: newId(), state: 'pending', mode: 'openai'});
      if (!entry) { requests.delete(id); renderChat(); return; }
      input.value = '';
      pendingMatch = null;
      renderMatchTag();
      pendingSite = null;
      renderSiteTag();
    }
    status.textContent = '';
    const history = (chats.find(chat => chat.id === id)?.turns ?? [])
      .filter(turn => turn.key !== entry.key && (!turn.state || turn.state === 'completed')
        && !hasGraphContext(turn.uiContext))
      .flatMap(turn => [{role: 'user', content: turn.user},
        ...(turn.mode === 'openai' && turn.assistant ? [{role: 'assistant', content: turn.assistant}] : [])]);
    const timeout = setTimeout(() => controller.abort(), 65000);
    try {
      const response = await fetch('/api/chat', {method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: {'Content-Type': 'application/json'}, signal: controller.signal,
        body: JSON.stringify({chatId: id, messageId: entry.messageId, requestId, message: text, history, uiContext: context})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = data.detail?.code;
        const error = new Error(errors[code] || (response.status === 404
          ? 'Chat requires the RELIFE backend. Open this page through the application server.'
          : 'Response not confirmed. Retry may generate another response.'));
        error.confirmed = Boolean(code) && code !== 'openai_timeout';
        throw error;
      }
      if (data.chatId !== id || data.messageId !== entry.messageId || data.requestId !== requestId || typeof data.text !== 'string' || !data.text.trim()) {
        throw new Error('Response not confirmed. Retry may generate another response.');
      }
      entry = {...entry, assistant: data.text, state: 'completed', model: data.model};
    } catch (error) {
      entry = {...entry, state: error.confirmed ? 'failed' : 'unknown',
        error: error.name === 'AbortError' ? 'Response timed out. Retry may generate another response.'
          : error instanceof TypeError ? 'Connection interrupted. Retry may generate another response.' : error.message};
    } finally {
      clearTimeout(timeout);
      requests.delete(id);
    }
    if (!writeEntry(entry)) {
      volatileTurns.set(entry.key, {...entry, unsaved: true});
      try { chats = readChats(); } catch (_) {
        const chat = chats.find(item => item.id === id);
        const index = chat?.turns.findIndex(turn => turn.key === entry.key);
        if (index >= 0) chat.turns[index] = {...entry, unsaved: true};
      }
      renderChat();
    }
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
  window.addEventListener('relife:map-ask-ai', event => {
    try {
      const payload = event.detail;
      if (payload?.type !== 'mapLocation' || typeof payload.name !== 'string' || !Array.isArray(payload.items)) return;
      const serialized = JSON.stringify(payload);
      if (serialized.length > 150000) throw new Error();
      pendingSite = JSON.parse(serialized);
    } catch (_) { status.textContent = errors.chat_context_too_large; return; }
    renderSiteTag(); collapsed = false; render(); save(); input.focus();
  });
  window.addEventListener('hashchange', () => {
    if (pendingMatch?.source === 'Relate operational Match') {
      pendingMatch = null;
      renderMatchTag();
    }
  });
  window.addEventListener('message', event => {
    const iframe = document.querySelector('#workspace iframe.conform-frame');
    const data = event.data;
    if (event.origin !== window.location.origin || !iframe || event.source !== iframe.contentWindow
        || data?.type !== 'relife.match.askAI' || data.payload?.type !== 'matchSearch'
        || !data.payload?.case || !Array.isArray(data.payload?.candidates)
        || !Number.isInteger(data.payload?.counts?.shown)) return;
    try {
      const serialized = JSON.stringify(data.payload);
      if (serialized.length > 150000) throw new Error('chat_context_too_large');
      pendingMatch = JSON.parse(serialized);
    } catch (_) { status.textContent = errors.chat_context_too_large; return; }
    renderMatchTag();
    collapsed = false;
    render(); save(); input.focus();
  });
  newChat.addEventListener('click', () => {
    if (!saveChatEvent(newId())) return;
    input.value = '';
    input.focus();
  });
  sessions.addEventListener('change', () => {
    selectChat(sessions.value);
    input.value = '';
  });
  panel.querySelector('form').addEventListener('submit', event => { event.preventDefault(); return sendTurn(); });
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
