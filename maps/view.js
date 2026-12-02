(() => {
  'use strict';
  let root, generation = 0, markers = [], unsubscribe;
  function unmount() {
    generation++;
    markers.forEach(marker => marker.setMap(null)); markers = [];
    unsubscribe?.(); unsubscribe = null; root = null;
  }
  function mount(container) {
    unmount(); root = container;
    root.innerHTML = `<section class="relife-map"><h1>Local map</h1>
      <p>Ambiente público: use somente dados fictícios. Pontos representam relatos, não a localização atual confirmada de pessoas.</p>
      <button type="button" data-map-refresh>Atualizar relatos</button>
      <p data-map-status role="status"></p><p data-map-limit></p>
      <div data-map-canvas class="relife-map-canvas" aria-label="Mapa dos relatos" hidden></div>
      <div data-map-list class="relife-map-list"></div></section>`;
    root.querySelector('[data-map-refresh]').addEventListener('click', load);
    load();
  }
  function details(item) {
    const section = document.createElement('section');
    const title = document.createElement('strong'); title.textContent = item.reference; section.append(title);
    const r = item.record, l = item.location;
    const values = {'Local': l.description, 'Coordenadas': `${l.latitude}, ${l.longitude}`,
      'Contexto': r.location_context, 'Relato': r.content, 'Fonte': r.source ? Object.values(r.source).filter(Boolean).join(' · ') : null,
      'Acontecimento': r.occurred_at ? `${r.occurred_at} (${r.time_precision})` : null, 'Recebido': r.received_at,
      'Identificador do registro': r.id, 'Identificador da pessoa': item.person_id};
    for (const [key, value] of Object.entries(values)) {
      const p = document.createElement('p'), label = document.createElement('strong');
      label.textContent = `${key}: `; p.append(label, document.createTextNode(value || 'não informado')); section.append(p);
    }
    return section;
  }
  async function load() {
    if (!root) return;
    const current = root, token = ++generation;
    markers.forEach(marker => marker.setMap(null)); markers = [];
    unsubscribe?.(); unsubscribe = null;
    const status = current.querySelector('[data-map-status]'), canvas = current.querySelector('[data-map-canvas]');
    const list = current.querySelector('[data-map-list]'); list.replaceChildren(); canvas.hidden = true;
    current.querySelector('[data-map-limit]').textContent = '';
    status.textContent = 'Consultando relatos…';
    try {
      const response = await fetch('/api/map-records', {cache:'no-store'});
      if (!response.ok) throw new Error('data');
      const data = await response.json();
      if (root !== current || token !== generation) return;
      if (data.truncated) current.querySelector('[data-map-limit]').textContent = `Exibição limitada aos primeiros ${data.limit} relatos com coordenadas.`;
      for (const item of data.items) list.append(details(item));
      status.textContent = 'Carregando mapa…';
      try {
        const maps = await window.RelifeMaps.load();
        if (root !== current || token !== generation) return;
        canvas.hidden = false;
        const map = new maps.Map(canvas, {center:data.items.length ? {lat:data.items[0].location.latitude, lng:data.items[0].location.longitude} : {lat:0, lng:0}, zoom:data.items.length ? 4 : 2, streetViewControl:false, mapTypeControl:false});
        const bounds = new maps.LatLngBounds();
        const info = new maps.InfoWindow();
        for (const item of data.items) {
          const position = {lat:item.location.latitude, lng:item.location.longitude};
          bounds.extend(position);
          const marker = new maps.Marker({map, position, title:item.reference}); markers.push(marker);
          marker.addListener('click', () => { info.setContent(details(item)); info.open({map, anchor:marker}); });
        }
        if (data.items.length > 1) map.fitBounds(bounds);
        unsubscribe = window.RelifeMaps.onAuthFailure(() => { if (root === current && token === generation) { canvas.hidden = true; status.textContent = 'Mapa não autorizado. Os relatos seguem disponíveis abaixo.'; } });
        status.textContent = data.items.length ? `${data.items.length} relato(s) com coordenadas. Selecione um marcador ou consulte a lista.` : 'Nenhum relato com coordenadas cadastrado.';
      } catch (_) {
        if (root === current && token === generation) status.textContent = 'Mapa indisponível ou não configurado. Os relatos seguem disponíveis abaixo.';
      }
    } catch (_) {
      if (root === current && token === generation) status.textContent = 'Não foi possível consultar os relatos. Tente novamente.';
    }
  }
  window.addEventListener('focus', () => { if (root?.isConnected) load(); });
  window.RelifeMap = {mount, unmount};
})();
