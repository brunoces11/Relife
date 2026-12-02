(() => {
  'use strict';
  let promise, authFailed = false;
  const listeners = new Set();
  window.gm_authFailure = () => { authFailed = true; for (const listener of listeners) listener(); };
  function onAuthFailure(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  function load() {
    if (authFailed) return Promise.reject(new Error('authentication'));
    if (promise) return promise;
    let scriptStarted = false;
    promise = (async () => {
      const response = await fetch('/api/maps/config', {cache:'no-store'});
      if (!response.ok) throw new Error('configuration');
      const {browser_key: key} = await response.json();
      if (!key) throw new Error('missing_key');
      return new Promise((resolve, reject) => {
        let finished = false;
        const finish = error => {
          if (finished) return;
          finished = true; clearTimeout(timer); removeListener();
          delete window.relifeMapsReady;
          if (error) reject(error); else resolve(window.google.maps);
        };
        const removeListener = onAuthFailure(() => finish(new Error('authentication')));
        const timer = setTimeout(() => finish(new Error('timeout')), 15000);
        window.relifeMapsReady = () => finish(window.google?.maps ? null : new Error('unavailable'));
        const script = document.createElement('script');
        const params = new URLSearchParams({key, loading:'async', callback:'relifeMapsReady', v:'weekly'});
        script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
        script.async = true;
        script.onerror = () => finish(new Error('network'));
        scriptStarted = true;
        document.head.append(script);
      });
    })().catch(error => {
      // Antes da inserção, uma nova tentativa não pode duplicar o script do Google.
      if (!scriptStarted) promise = undefined;
      throw error;
    });
    return promise;
  }
  window.RelifeMaps = {load, onAuthFailure};
})();
