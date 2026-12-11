/* RELIFE interface language (English by default, Portuguese stored for the browser session).
 * Adapted from the Internet Radar i18n.js: one central dictionary, t() for dynamic copy and
 * apply() over text nodes and accessibility attributes. Only fixed interface copy listed in
 * i18n/relife-dictionary.js is translated; records, names, reports and values sent to the API
 * are never changed. Load the dictionary first, then this file, synchronously in <head>. */
(function (root) {
  'use strict';
  const doc = root.document;
  const LANGUAGE_KEY = 'relife-i18n-language';
  const STATE_KEY = 'relife-i18n-state';
  const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'data-tooltip'];
  // DATA: never touched (user content, data marked by the page). CONTENT: own text kept, attributes still translated.
  const DATA = '[data-i18n-skip],[translate="no"],.chat-sidebar__bubble';
  const CONTENT = 'script,style,noscript,textarea,code,pre,[contenteditable="true"]';
  const SKIP = DATA + ',' + CONTENT;
  const PAGE_PATH = /^\/(?:$|dashboard|landing|import|credits|style-guide|conform-demo\/|index(?:_v\d+)?\.html)/;

  function resolveLanguage() {
    const value = new URLSearchParams(root.location.search).get('lang');
    if (value === 'en') return 'en';
    if (value === 'pt' || value === 'pt-BR') return 'pt';
    try { if (root.sessionStorage.getItem(LANGUAGE_KEY) === 'pt') return 'pt'; } catch (_) { /* Storage restrictions must not block the interface. */ }
    try { if (root.parent !== root && root.parent.RelifeI18n) return root.parent.RelifeI18n.lang; } catch (_) { /* Cross-origin parent. */ }
    try {
      const referrer = new URL(doc.referrer);
      const inherited = referrer.origin === root.location.origin && referrer.searchParams.get('lang');
      if (inherited === 'pt' || inherited === 'pt-BR') return 'pt';
      if (inherited === 'en') return 'en';
    } catch (_) { /* No referrer. */ }
    return 'en';
  }

  const lang = resolveLanguage();
  const english = lang === 'en';
  const locale = english ? 'en-US' : 'pt-BR';
  // Preserve the active language in links, new tabs and reloads.
  if (new URLSearchParams(root.location.search).get('lang') !== lang) {
    try { const url = new URL(root.location.href); url.searchParams.set('lang', lang); root.history.replaceState(root.history.state, '', url.href); } catch (_) { /* Sandboxed. */ }
  }

  const norm = text => text.replace(/\s+/g, ' ').trim();
  const source = root.RELIFE_I18N_DICTIONARY || {pairs: [], patterns: []};
  const exact = new Map();
  for (const [pt, en] of source.pairs || []) {
    const from = norm(english ? pt : en), to = english ? en : pt;
    if (from && !exact.has(from)) exact.set(from, to);
  }
  const terms = new Map();
  for (const [pt, en] of source.terms || []) {
    const from = norm(english ? pt : en), to = english ? en : pt;
    if (from && !terms.has(from)) terms.set(from, to);
  }
  const TRANSLATED_SLOTS = /^(label|status|type|state)\d*$/;
  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const compile = (from, to) => {
    const names = [];
    const pattern = norm(from).split(/(\{\w+\})/).map(part => {
      const match = /^\{(\w+)\}$/.exec(part);
      if (!match) return escapeRegex(part);
      names.push(match[1]);
      return '(.+?)';
    }).join('');
    return {regex: new RegExp('^' + pattern + '$'), names, to};
  };
  const patterns = (source.patterns || []).map(([pt, en]) => english ? compile(pt, en) : compile(en, pt));

  // Automatic pass: interface copy only. Public t(): also the explicit-only terms.
  function lookup(text, values, withTerms) {
    if (text == null) return text;
    const raw = String(text), key = norm(raw);
    let result = exact.get(key);
    if (result === undefined && withTerms) result = terms.get(key);
    if (result === undefined) {
      for (const pattern of patterns) {
        const match = pattern.regex.exec(key);
        if (!match) continue;
        const captured = {};
        // Only interface labels inside a pattern are translated; names, codes and other data are kept.
        pattern.names.forEach((name, index) => {
          const value = match[index + 1], translated = TRANSLATED_SLOTS.test(name) ? exact.get(norm(value)) : undefined;
          captured[name] = translated === undefined ? value : translated;
        });
        result = pattern.to.replace(/\{(\w+)\}/g, (all, name) => name in captured ? captured[name] : all);
        break;
      }
    }
    if (result === undefined) {
      // Copy preceded by a separator, e.g. "— optional", keeps the separator.
      const prefixed = /^([—–·•]\s*)(.+)$/.exec(key);
      const rest = prefixed && lookup(prefixed[2], null, withTerms);
      result = rest && rest !== prefixed[2] ? prefixed[1] + rest : raw;
    }
    if (values) result = result.replace(/\{(\w+)\}/g, (all, name) => name in values ? values[name] : all);
    return result;
  }
  const t = (text, values) => lookup(text, values, true);
  const translate = raw => {
    const trimmed = raw.trim();
    if (!trimmed || !/[A-Za-zÀ-ÿ]/.test(trimmed)) return raw;
    const translated = lookup(trimmed, null, false);
    return translated === trimmed ? raw : raw.replace(trimmed, translated);
  };

  function localizeUrl(value) {
    if (!value) return value;
    try {
      const url = new URL(value, root.location.href);
      if (url.origin !== root.location.origin || !PAGE_PATH.test(url.pathname) || /\.(?:js|css|png|jpe?g|svg|json|wasm|pdf|csv|zip)$/i.test(url.pathname)) return value;
      if (url.pathname === root.location.pathname && url.search === root.location.search && url.hash && value.trim().startsWith('#')) return value;
      if (url.searchParams.get('lang') === lang) return value;
      url.searchParams.set('lang', lang);
      return url.href;
    } catch (_) { return value; }
  }

  const skipped = element => !!(element && element.closest && element.closest(SKIP));
  function translateElement(element) {
    if (element.hasAttribute('data-i18n')) {
      const value = t(element.getAttribute('data-i18n'));
      if (element.textContent !== value) element.textContent = value;
    }
    for (const attribute of ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (value) { const translated = translate(value); if (translated !== value) element.setAttribute(attribute, translated); }
    }
    if (element.tagName === 'OPTION' && !element.hasAttribute('value') && element.textContent) element.setAttribute('value', element.textContent);
    if (element.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(element.type) && element.value) {
      const translated = translate(element.value); if (translated !== element.value) element.value = translated;
    }
    if (element.tagName === 'META' && /^(description)$/i.test(element.getAttribute('name') || '')) {
      const value = element.getAttribute('content'); if (value) element.setAttribute('content', translate(value));
    }
    {
      if (element.tagName === 'A' && element.hasAttribute('href')) { const href = element.getAttribute('href'), next = localizeUrl(href); if (next !== href) element.setAttribute('href', next); }
      if (element.tagName === 'IFRAME' && element.hasAttribute('src')) { const src = element.getAttribute('src'), next = localizeUrl(src); if (next !== src) element.setAttribute('src', next); }
      if (element.tagName === 'FORM' && element.hasAttribute('action')) { const action = element.getAttribute('action'), next = localizeUrl(action); if (next !== action) element.setAttribute('action', next); }
    }
  }
  function translateText(node) {
    const value = node.nodeValue, translated = translate(value);
    if (translated === value) return;
    // An option without value submits its text: keep the original text as its value.
    const parent = node.parentElement;
    if (parent && parent.tagName === 'OPTION' && !parent.hasAttribute('value')) parent.setAttribute('value', parent.textContent);
    node.nodeValue = translated;
  }
  function apply(scope) {
    const start = scope || doc.documentElement;
    if (!start) return;
    if (start.nodeType === 3) { if (!skipped(start.parentElement)) translateText(start); return; }
    if (start.nodeType !== 1 && start.nodeType !== 9 && start.nodeType !== 11) return;
    if (start.nodeType === 1 && start.closest(DATA)) return;
    if (start.nodeType === 1 && start.closest(CONTENT)) { if (start.matches(CONTENT)) translateElement(start); return; }
    const walker = doc.createTreeWalker(start, 1 | 4, {
      acceptNode: node => {
        if (node.nodeType !== 1) return 1;
        if (node.matches(DATA)) return 2;
        if (node.matches(CONTENT)) { translateElement(node); return 2; }
        return 1;
      }
    });
    if (start.nodeType === 1) translateElement(start);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 3) translateText(node); else translateElement(node);
    }
  }

  let observer = null;
  function observe() {
    if (observer || !root.MutationObserver) return;
    observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'childList') record.addedNodes.forEach(node => apply(node));
        else if (record.type === 'characterData') { if (!skipped(record.target.parentElement)) translateText(record.target); }
        else if (record.target.nodeType === 1 && !record.target.closest(DATA)) translateElement(record.target);
      }
      observer.takeRecords();
    });
    observer.observe(doc.documentElement, {subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: [...ATTRIBUTES, 'href', 'src', 'value', 'data-i18n']});
  }

  // New tabs and popups opened by scripts keep the language.
  if (typeof root.open === 'function') {
    const open = root.open;
    root.open = function (url, ...rest) { return open.call(root, url == null ? url : localizeUrl(String(url)), ...rest); };
  }

  // Native dialogs opened by scripts show their message in the active language.
  for (const name of ['alert', 'confirm', 'prompt']) {
    const native = root[name];
    if (typeof native !== 'function') continue;
    root[name] = function (message, ...rest) { return native.call(root, message == null ? message : t(String(message)), ...rest); };
  }

  const dateFormat = (value, options) => new Intl.DateTimeFormat(locale, options).format(value instanceof Date ? value : new Date(value));
  const numberFormat = (value, options) => new Intl.NumberFormat(locale, options).format(value);

  const cardsKey = () => new URL(root.location.href).pathname;
  function rememberState() {
    try {
      root.sessionStorage.setItem(STATE_KEY, JSON.stringify({path: cardsKey(), scrollX: root.scrollX, scrollY: root.scrollY,
        open: Array.from(doc.querySelectorAll('details')).filter(item => !item.closest('dialog')).map(item => item.open)}));
    } catch (_) { /* Navigation still works without storage. */ }
  }
  function restoreState() {
    try {
      const value = root.sessionStorage.getItem(STATE_KEY);
      root.sessionStorage.removeItem(STATE_KEY);
      if (!value) return;
      const state = JSON.parse(value);
      if (state.path !== cardsKey()) return;
      const cards = Array.from(doc.querySelectorAll('details')).filter(item => !item.closest('dialog'));
      if (Array.isArray(state.open)) cards.forEach((card, index) => { if (typeof state.open[index] === 'boolean') card.open = state.open[index]; });
      if (Number.isFinite(state.scrollY)) {
        const style = doc.documentElement.style;
        const previousBehavior = style.scrollBehavior;
        style.scrollBehavior = 'auto';
        try {
          const scrollX = Number.isFinite(state.scrollX) ? state.scrollX : root.scrollX;
          root.scrollTo(scrollX, state.scrollY);
        } finally {
          style.scrollBehavior = previousBehavior;
        }
      }
    } catch (_) { /* Ignore unavailable storage. */ }
  }
  function switchLanguage(language) {
    const next = language === 'en' ? 'en' : 'pt';
    try { if (next === 'pt') root.sessionStorage.setItem(LANGUAGE_KEY, 'pt'); else root.sessionStorage.removeItem(LANGUAGE_KEY); } catch (_) { /* Navigation still works without storage. */ }
    if (next === lang) return;
    const url = new URL(root.location.href);
    rememberState();
    url.searchParams.set('lang', next);
    root.location.assign(url.href);
  }
  // Language buttons: <button data-lang-switch="pt|en">. The active one is marked with aria-pressed and aria-current.
  function bindSwitches(scope) {
    (scope || doc).querySelectorAll('[data-lang-switch]').forEach(button => {
      const active = button.getAttribute('data-lang-switch') === lang;
      button.setAttribute('aria-pressed', String(active));
      if (active) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
      if (button.dataset.langBound) return;
      button.dataset.langBound = 'true';
      button.addEventListener('click', () => switchLanguage(button.getAttribute('data-lang-switch')));
    });
  }

  doc.documentElement.lang = english ? 'en' : 'pt-BR';
  apply(); observe();
  const ready = () => { doc.documentElement.lang = english ? 'en' : 'pt-BR'; apply(); bindSwitches(); restoreState(); };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', ready, {once: true}); else ready();

  root.RelifeI18n = {lang, english, locale, t, apply, localizeUrl, switchLanguage, bindSwitches, formatDate: dateFormat, formatNumber: numberFormat};
})(window);
