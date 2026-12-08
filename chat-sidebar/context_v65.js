(() => {
  'use strict';
  const excluded = '.chat-sidebar,[data-target-mode-root],script,style,noscript';
  function visible(element) {
    return !element.closest(excluded) && !element.closest('[hidden]') && element.getClientRects().length > 0
      && element.ownerDocument.defaultView.getComputedStyle(element).visibility !== 'hidden';
  }
  function inViewport(element) {
    if (!visible(element)) return false;
    const view = element.ownerDocument.defaultView;
    let box = {left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight};
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (/(hidden|clip|auto|scroll)/.test(view.getComputedStyle(parent).overflow)) {
        const bounds = parent.getBoundingClientRect();
        box = {left: Math.max(box.left, bounds.left), top: Math.max(box.top, bounds.top),
          right: Math.min(box.right, bounds.right), bottom: Math.min(box.bottom, bounds.bottom)};
      }
    }
    const rect = element.getBoundingClientRect();
    return rect.right > box.left && rect.left < box.right && rect.bottom > box.top && rect.top < box.bottom;
  }
  function capture() {
    const workspace = document.querySelector('#workspace');
    if (!workspace) throw new Error('chat_context_unavailable');
    const active = document.querySelector('.tab.active,[data-tab="intro"][aria-current="page"]');
    const result = {
      version: 1, capturedAt: new Date().toISOString(),
      screen: {title: document.title, path: location.pathname, hash: location.hash,
        tab: active?.dataset.tab || '', tabLabel: active?.textContent.trim() || '', language: document.documentElement.lang},
      viewport: {width: innerWidth, height: innerHeight, scrollX, scrollY},
      complete: true, limitations: [], sections: [], components: [],
    };
    const match = workspace.querySelector('.operational-match');
    if (match) {
      const context = match.relifeMatchContext?.();
      if (context) {
        result.components.push(context);
        result.complete = !context.partial;
        if (context.partial) result.limitations.push('Only the current page of Match results was included.');
      }
      return result;
    }
    function read(scope, label) {
      const nodes = selector => [...scope.querySelectorAll(selector)].filter(visible);
      result.sections.push({label, text: scope.innerText || '',
        controls: nodes('input,select,textarea').filter(element => {
          const identity = [element.name, element.id, element.autocomplete, element.type].join(' ');
          return !/password|secret|token|api.?key|credit.?card/i.test(identity)
            && !['hidden', 'file'].includes(element.type);
        }).map(element => ({name: element.name || element.id,
          label: element.getAttribute('aria-label') || element.labels?.[0]?.innerText || '',
          value: element.type === 'checkbox' || element.type === 'radio' ? element.checked : element.value,
          selectedLabel: element.selectedOptions ? [...element.selectedOptions].map(option => option.textContent) : undefined})),
        labels: nodes('[aria-label],[title],[aria-pressed="true"],[aria-selected="true"]').map(element => ({
          text: element.textContent.trim(), label: element.getAttribute('aria-label'), title: element.getAttribute('title'),
          selected: element.getAttribute('aria-pressed') === 'true' || element.getAttribute('aria-selected') === 'true'})),
        images: nodes('img').map(element => ({alt: element.alt, title: element.title,
          loaded: element.complete && element.naturalWidth > 0, pixelsInterpreted: false})),
        metrics: nodes('[data-metric]').map(element => ({name: element.dataset.metric,
          label: element.parentElement.innerText, value: element.textContent,
          source: element.getAttribute('data-source'), synthetic: element.getAttribute('data-synthetic') === 'true'})),
      });
      const people = nodes('[data-person-id]');
      if (people.length || scope.querySelector('.people-grid')) result.components.push({type: 'people',
        source: scope.querySelector('.people-grid')?.getAttribute('data-source') || '/api/dashboard/people',
        synthetic: Boolean(scope.querySelector('.people-preview-note:not([hidden])')),
        pageCount: people.length, viewportCount: people.filter(inViewport).length,
        page: people.map(element => ({id: element.dataset.personId, reference: element.getAttribute('aria-label'),
          inViewport: inViewport(element), selected: element.getAttribute('aria-pressed') === 'true'})),
        loading: scope.querySelector('.people-grid')?.getAttribute('aria-busy') === 'true'});
      const providers = nodes('[data-chat-context]');
      for (const element of providers) {
        try { result.components.push(element.relifeChatContext()); }
        catch (_) { result.complete = false; result.limitations.push('A component could not export its current state.'); }
      }
      if (nodes('canvas').length && !providers.length) {
        result.complete = false;
        result.limitations.push('Canvas pixels are unavailable; only surrounding text and labels are included.');
      }
      for (const frame of nodes('iframe')) {
        try {
          if (!frame.contentDocument?.body || frame.contentDocument.readyState !== 'complete') throw new Error();
          read(frame.contentDocument.body, frame.title || 'Embedded page');
        } catch (_) {
          result.complete = false;
          result.limitations.push('An embedded page is unavailable or still loading.');
        }
      }
    }
    read(document.querySelector('.main-area') || workspace, 'Current page');
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) read(sidebar, 'Navigation and operators');
    for (const modal of document.querySelectorAll('body > dialog[open],body > [role="dialog"],.operator-modal')) {
      if (visible(modal) && !modal.closest('.main-area,.sidebar')) read(modal, 'Open dialog');
    }
    result.limitations.push('Images are described by metadata only; their pixels have not been interpreted.');
    if (JSON.stringify(result).length > 220_000) throw new Error('chat_context_too_large');
    return result;
  }
  window.RelifeChatContext = {capture};
})();
