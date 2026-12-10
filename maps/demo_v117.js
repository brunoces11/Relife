(() => {
  'use strict';
  let cleanup, requestController;
  const preferencesKey = 'relife.map.demo.v20.preferences';
  const preferences = {view: 'satellite', opacity: {satellite: 100, map: 100}};
  try {
    const saved = JSON.parse(window.localStorage.getItem(preferencesKey));
    if (saved?.view === 'satellite' || saved?.view === 'map') preferences.view = saved.view;
    for (const view of ['satellite', 'map']) {
      const value = saved?.opacity?.[view];
      if (Number.isInteger(value) && value >= 0 && value <= 100) preferences.opacity[view] = value;
    }
  } catch (_) {
    // A sessão continua utilizável mesmo sem acesso ao armazenamento do navegador.
  }
  const simulatedLayers = [];
  const simulatedImages = ['./assets/degradacao1.png', './assets/degradacao2.png'];
  let currentView = preferences.view;
  function savePreferences() {
    try { window.localStorage.setItem(preferencesKey, JSON.stringify(preferences)); } catch (_) {}
  }

  function unmount() {
    cleanup?.();
    cleanup = null;
    requestController?.abort();
    requestController = null;
  }

  function mount(container, requestedItem) {
    unmount();
    container.innerHTML = `<section class="relife-map" aria-label="Mapa esquemático de locais informados em relatos" tabindex="0">
      <div class="relife-map__layer"><img class="relife-map__image" data-layer="map" src="./maps/mapa_vertical_v20.png" alt="" draggable="false"></div>
      <div class="relife-map__layer"><img class="relife-map__image" data-layer="satellite" src="./maps/satelite_vertical_v20.png" alt="" draggable="false"></div>
      <div class="relife-map__markers" data-map-markers aria-label="Locais registrados"></div>
      <div class="relife-map__topbar" role="group" aria-label="Controles do mapa">
        <button type="button" disabled>Mostrar / ocultar barra do mapa</button>
        <button type="button" data-map-position-toggle aria-pressed="false" disabled>Ativar / desativar posicionamento dos pontos de atendimento</button>
        <button type="button" data-map-position-confirm hidden>Confirmar posições</button>
        <button type="button" data-map-position-cancel hidden>Cancelar</button>
        <button type="button" disabled>Adicionar novo local</button>
        <span data-map-position-status role="status" aria-live="polite"></span>
      </div>
      <div class="relife-map__position-hint" data-map-position-hint hidden>Selecione e arraste os pontos para reposicioná-los.</div>
      <div class="relife-map__compare-label relife-map__compare-label--left" data-compare-left hidden></div>
      <div class="relife-map__compare-label relife-map__compare-label--right" data-compare-right hidden></div>
      <div class="relife-map__compare-divider" data-compare-divider hidden><div class="relife-map__compare-handle" data-compare-handle role="slider" tabindex="0" aria-label="Compare layers" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">↔</div></div>
      <div class="relife-map__compare-status" data-compare-status role="status" hidden></div>
      <aside class="relife-map__popup" aria-label="Location details" hidden>
        <header><div><small>LOCATION DETAILS</small><h2 data-popup-title></h2></div><button type="button" data-popup-close aria-label="Close location details">×</button></header>
        <div class="relife-map__popup-stats">
          <button type="button" data-map-drill="events"><strong data-popup-events></strong><span>Events</span><small>Ver detalhes →</small></button>
          <button type="button" data-map-drill="reports"><strong data-popup-reports></strong><span>Reports</span><small>Ver detalhes →</small></button>
          <button type="button" data-map-drill="actions"><strong data-popup-actions></strong><span>Actions</span><small>Ver detalhes →</small></button>
        </div>
        <p class="relife-map__popup-types" data-popup-review hidden></p>
        <p class="relife-map__popup-types" data-popup-types></p>
        <ul class="relife-map-requests" data-popup-requests hidden></ul>
        <div class="relife-map__popup-actions"><button type="button" data-site-ask>Perguntar à IA</button><button type="button" data-site-graph>Grafo</button></div>
      </aside>
      <aside class="relife-map__detail" aria-label="Detalhes dos locais" hidden><div class="relife-map__detail-heading"><div><h2 data-map-title>Locais registrados</h2><p data-map-summary>Carregando dados locais…</p></div><button type="button" data-map-clear aria-label="Fechar detalhes" hidden>×</button></div><div class="relife-map__detail-list" data-map-list></div><button type="button" class="relife-map__browse" data-map-browse hidden>Ver lista de locais</button></aside>
      <div class="relife-map__toolbar">
        <button type="button" class="relife-map__add-image" data-add-image aria-label="Load Satellite Image" title="Load Satellite Image">+</button>
        <button type="button" class="relife-map__compare-toggle" data-compare-toggle aria-label="Compare layer" title="Compare layer" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>
        <div class="relife-map__controls relife-map__views" role="group" aria-label="Map view">
          <button type="button" data-view="satellite" aria-label="D0" title="D0" aria-pressed="true" aria-expanded="false" aria-controls="map-opacity-control" style="font-size:15px;font-weight:700">D0</button>
          <button type="button" data-view="map" aria-label="Map view" title="Map view" aria-pressed="false" aria-expanded="false" aria-controls="map-opacity-control"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/></svg></button>
        </div>
        <div class="relife-map__opacity" id="map-opacity-control" data-opacity-control data-opacity-view="satellite" hidden>
          <input type="range" min="0" max="100" value="100" aria-label="Satellite opacity">
        </div>
        <div class="relife-map__controls" role="group" aria-label="Map zoom">
          <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
          <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
        </div>
      </div>
      <dialog class="relife-map-drill" data-map-drill-dialog aria-labelledby="map-drill-title">
        <header><h2 id="map-drill-title"></h2><form method="dialog"><button type="submit" aria-label="Fechar detalhes">×</button></form></header>
        <p data-map-drill-count role="status"></p>
        <div data-map-drill-records></div>
      </dialog>
      <dialog class="relife-map__upload-dialog" aria-labelledby="satellite-upload-title" aria-describedby="satellite-upload-description">
        <div class="relife-map__dialog-header"><h2 id="satellite-upload-title">Load Satellite Image Data</h2><button type="button" data-close-upload aria-label="Fechar">×</button></div>
        <p id="satellite-upload-description">Carregue imagens e dados atualizados de satélite para acompanhar a área operacional em campo.</p>
        <p class="relife-map__demo-label">Demonstração: será adicionada uma imagem fictícia de inundação.</p>
        <button type="button" class="relife-map__load-image" data-load-image>Carregar imagem</button>
        <small>(Formatos previstos: GeoTIFF, JPEG 2000, PNG e JPEG)</small>
      </dialog>
    </section>`;
    const map = container.querySelector('.relife-map');
    const image = map.querySelector('[data-layer="satellite"]');
    const mapImage = map.querySelector('[data-layer="map"]');
    const layerImages = new Map();
    const views = map.querySelector('.relife-map__views');
    const toolbar = map.querySelector('.relife-map__toolbar');
    const addImage = map.querySelector('[data-add-image]');
    const compareToggle = map.querySelector('[data-compare-toggle]');
    const compareDivider = map.querySelector('[data-compare-divider]');
    const compareHandle = map.querySelector('[data-compare-handle]');
    const compareLeft = map.querySelector('[data-compare-left]');
    const compareRight = map.querySelector('[data-compare-right]');
    const compareStatus = map.querySelector('[data-compare-status]');
    const uploadDialog = map.querySelector('.relife-map__upload-dialog');
    const satelliteView = map.querySelector('[data-view="satellite"]');
    const mapView = map.querySelector('[data-view="map"]');
    const opacityControl = map.querySelector('[data-opacity-control]');
    const opacityInput = opacityControl.querySelector('input');
    const zoomIn = map.querySelector('[data-zoom="in"]');
    const zoomOut = map.querySelector('[data-zoom="out"]');
    const markerLayer = map.querySelector('[data-map-markers]');
    const positionToggle = map.querySelector('[data-map-position-toggle]');
    const positionConfirm = map.querySelector('[data-map-position-confirm]');
    const positionCancel = map.querySelector('[data-map-position-cancel]');
    const positionStatus = map.querySelector('[data-map-position-status]');
    const positionHint = map.querySelector('[data-map-position-hint]');
    const popup = map.querySelector('.relife-map__popup');
    const drill = map.querySelector('[data-map-drill-dialog]');
    const panelTitle = map.querySelector('[data-map-title]');
    const panelSummary = map.querySelector('[data-map-summary]');
    const panelList = map.querySelector('[data-map-list]');
    const clearSelection = map.querySelector('[data-map-clear]');
    const browseSites = map.querySelector('[data-map-browse]');
    const detailPanel = map.querySelector('.relife-map__detail');
    clearSelection.closest('.relife-map__detail-heading').remove();
    panelList.remove();
    let zoom = 0.85, x = 0, y = 0, drag = null;
    let activeView = currentView;
    let compareEnabled = false, comparePosition = 50;
    const compareSelection = new Set();
    const opacity = preferences.opacity;
    let groups = [];
    let mapAnchors = new Map();
    let positionStorageAvailable = false;
    let editingPosition = false;
    const pendingAnchors = new Map();
    let savingAnchor = false;
    let selectedGroup = null;
    let showAllSites = false;
    let showPanel = false;
    let contextLoading = true, contextError = null;
    map.setAttribute('data-chat-context', 'map');
    map.relifeChatContext = () => ({type: 'map', source: '/api/map-records', authenticity: 'unknown',
      basemap: 'simulated', overlayImages: 'simulated', loading: contextLoading, error: contextError,
      groups, selected: selectedGroup?.key ?? null, zoom, x, y, view: currentView,
      simulatedLayers: simulatedLayers.slice(),
      compare: {enabled: compareEnabled, selected: [...compareSelection], displayed: comparePairReady() ? orderedPair() : [],
        status: compareState(), position: comparePosition},
      limitation: 'Marker positions on this fictitious basemap are schematic, not geographic navigation.'});

    const categoryLabels = {
      SUPPLY_REQUEST: 'Pedido de suprimentos',
      'Missing-person report': 'Desaparecimento',
      'Located-person report': 'Atendimento',
      'Forensic referral': 'Pericial',
      MISSING_REPORTED: 'Desaparecimento informado',
      SIGHTED: 'Avistamento',
      RESCUED: 'Resgate',
      IDENTIFIED: 'Identificação registrada',
      CARE_STARTED: 'Atendimento iniciado',
      CARE_ENDED: 'Atendimento encerrado',
      INTAKE_STARTED: 'Acolhimento iniciado',
      INTAKE_ENDED: 'Acolhimento encerrado',
      HOMELESS_REPORTED: 'Desabrigo informado',
      HOUSING_RESTORED: 'Moradia restabelecida',
      DISCHARGED: 'Alta registrada',
      TRANSFERRED: 'Transferência registrada',
      ARRIVED: 'Chegada confirmada',
      DEATH_REPORTED: 'Óbito informado',
      SEARCH_CLOSED: 'Busca encerrada',
    };
    const makeGroupSummary = group => {
      const reports = group.items.filter(item => item.record).length;
      const actions = group.items.filter(item => item.action).length;
      const requests = group.items.filter(item => item.supply).length;
      return `${group.items.length} eventos · ${reports} relatos · ${actions} ações${requests ? ` · ${requests} pedidos` : ""}`;
    };
    function positionPopup() {
      if (!selectedGroup || popup.hidden) return;
      const marker = [...markerLayer.querySelectorAll('[data-site-key]')].find(button => button.dataset.siteKey === selectedGroup.key);
      if (!marker) return;
      const bounds = map.getBoundingClientRect();
      const point = marker.getBoundingClientRect();
      if (point.right < bounds.left || point.left > bounds.right || point.bottom < bounds.top || point.top > bounds.bottom) {
        popup.style.visibility = 'hidden';
        return;
      }
      popup.style.visibility = '';
      const gap = 10, margin = 8;
      const width = popup.offsetWidth, height = popup.offsetHeight;
      const right = point.right - bounds.left + gap;
      const left = point.left - bounds.left - gap - width;
      const preferred = right + width <= bounds.width - margin || left < margin ? right : left;
      popup.style.left = `${Math.max(margin, Math.min(preferred, bounds.width - width - margin))}px`;
      popup.style.top = `${Math.max(margin, Math.min(point.top - bounds.top + point.height / 2 - height / 2, bounds.height - height - margin))}px`;
    }
    const confirmationLabels = {reported:'Informada', confirmed:'Confirmada', contested:'Contestada', retracted:'Retirada'};
    const needsReview = item => ['reported','contested'].includes(item.action?.confirmation);
    const date = value => value ? new Date(value).toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'}) : 'Não informado';
    const sourceName = source => [source?.supplied_by, source?.classification, source?.note].filter(Boolean).join(' · ');
    function syncMarkers() {
      const unreadRecords = new Set();
      const byLocation = new Map();
      for (const notice of window.RelifeInteraction?.unread('map') ?? []) {
        if (notice.location_id) byLocation.set(notice.location_id, (byLocation.get(notice.location_id) ?? 0) + 1);
        else unreadRecords.add(notice.target);
      }
      const groupsByKey = new Map(groups.map(group => [group.key, group]));
      for (const marker of markerLayer.querySelectorAll('[data-site-key]')) {
        const group = groupsByKey.get(marker.dataset.siteKey);
        if (!group) continue;
        const pendingAtLocation = [...group.locationIds].reduce((sum, id) => sum + (byLocation.get(id) ?? 0), 0);
        const visibleUnread = group.items.filter(item => item.record && unreadRecords.has(item.record.id)).length;
        const count = pendingAtLocation + visibleUnread;
        marker.classList.toggle('has-unread', count > 0);
        marker.dataset.unread = String(count);
        marker.setAttribute('aria-label', `${group.name}: ${makeGroupSummary(group)} · ${count} notificações não visualizadas`);
      }
    }

    function field(list, label, value) {
      if (value == null || value === '') return;
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      list.append(term, detail);
    }

    function showDrill(kind, group, trigger) {
      const labels = {events:'Events', reports:'Reports', actions:'Actions'};
      const selectedItems = group.items.filter(item => kind === 'events' || (kind === 'reports' ? item.record : item.action));
      const records = drill.querySelector('[data-map-drill-records]');
      drill.querySelector('h2').textContent = `${labels[kind]} · ${group.name}`;
      drill.querySelector('[data-map-drill-count]').textContent = selectedItems.length ?
        `${selectedItems.length} registros · ${selectedItems.filter(needsReview).length} ações a verificar` : 'Nenhum registro nesta categoria.';
      records.replaceChildren();
      for (const item of [...selectedItems].sort((a,b) => itemTime(b) - itemTime(a))) {
        const event = item.action ?? item.record ?? item.supply;
        const label = item.action ? categoryLabels[event.type] ?? event.type : item.record ? 'Relato' : 'Pedido de suprimentos';
        const record = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = `${label} · ${date(event.occurred_at ?? event.received_at ?? event.created_at)}${needsReview(item) ? ' · A verificar' : ''}`;
        const info = document.createElement('dl');
        field(info, 'Pessoa / item', item.reference);
        field(info, 'Descrição', event.content ?? event.description ?? (item.supply ? `${event.quantity} ${event.unit}` : label));
        field(info, 'Ocorrência', date(event.occurred_at));
        field(info, 'Recebimento', date(event.received_at ?? event.created_at));
        field(info, 'Origem', sourceName(event.source) || 'Não informada');
        field(info, 'Status', item.action ? confirmationLabels[event.confirmation] : item.record ? 'Registrado' : 'Pedido registrado');
        field(info, 'Acompanhamento', needsReview(item) ? 'Verificar a informação antes de tratar a ação como confirmada.' : null);
        field(info, 'Prioridade', event.priority);
        field(info, 'Responsável', event.performed_by || event.assigned_to);
        field(info, 'Registrado por', event.recorded_by ?? event.operator_id);
        field(info, 'Localidade', item.location.description);
        field(info, 'Contexto', event.location_context ?? ({origin:'Origem da transferência', destination:'Destino previsto da transferência'})[item.location_role]);
        field(info, 'Identificador', event.id);
        field(info, 'Revisão', event.revision);
        record.append(summary, info);
        record.addEventListener('toggle', () => {
          if (!record.open) return;
          if (item.record) window.RelifeInteraction?.markRead(`map:${event.id}`);
          if (item.supply || record.dataset.historyLoaded) return;
          record.dataset.historyLoaded = 'true';
          const history = document.createElement('section');
          history.textContent = 'Carregando detalhes…';
          record.append(history);
          const endpoint = item.action
            ? '/api/actions/'+encodeURIComponent(event.id)
            : '/api/people/'+encodeURIComponent(item.person_id);
          fetch(endpoint, {cache:'no-store'})
            .then(response => { if (!response.ok) throw new Error(); return response.json(); })
            .then(data => {
              history.replaceChildren();
              if (item.action) {
                const list = document.createElement('dl');
                for (const decision of data.decisions) field(list, `Revisão · ${date(decision.decided_at)}`,
                  [confirmationLabels[decision.status], decision.reason, sourceName(decision.source)].filter(Boolean).join(' · '));
                if (!data.decisions.length) history.textContent = 'Sem decisões de revisão registradas.';
                history.append(list);
              } else {
                for (const attachment of data.attachments.filter(entry => entry.record_id === event.id && entry.status === 'completed')) {
                  const link = document.createElement('a');
                  link.href = '/api/attachments/'+encodeURIComponent(attachment.id);
                  link.textContent = attachment.original_name;
                  history.append(link);
                }
              }
            }).catch(() => {
              history.textContent = 'Detalhes indisponíveis. Reabra o registro para tentar novamente.';
              record.addEventListener('toggle', () => {
                if (!record.open) { delete record.dataset.historyLoaded; history.remove(); }
              }, {once:true});
            });
        });
        records.append(record);
      }
      drill.showModal();
      drill.addEventListener('close', () => trigger.focus(), {once:true});
    }

    function itemTime(item) {
      const event = item.action ?? item.record ?? item.supply;
      return Date.parse(event.occurred_at ?? event.received_at ?? event.created_at);
    }

    popup.querySelector('.relife-map__popup-stats').addEventListener('click', event => {
      const trigger = event.target.closest('[data-map-drill]');
      if (trigger && selectedGroup && !drill.open) showDrill(trigger.dataset.mapDrill, selectedGroup, trigger);
    });

    function showPopup(group) {
      popup.querySelector('[data-site-graph]').disabled = !group.siteId;
      popup.querySelector('[data-popup-title]').textContent = group.name;
      popup.querySelector('[data-popup-events]').textContent = group.items.length;
      popup.querySelector('[data-popup-reports]').textContent = group.items.filter(item => item.record).length;
      popup.querySelector('[data-popup-actions]').textContent = group.items.filter(item => item.action).length;
      const reviewCount = group.items.filter(needsReview).length;
      const review = popup.querySelector('[data-popup-review]');
      review.hidden = reviewCount === 0;
      review.textContent = `${reviewCount} ações a verificar`;
      const types = Object.entries(group.counts).filter(([type]) => type).sort((a, b) => b[1] - a[1]).slice(0, 2);
      popup.querySelector('[data-popup-types]').textContent = types.length
        ? types.map(([type, count]) => `${categoryLabels[type] ?? type}: ${count}`).join(' · ')
        : 'No activity type available';
      const requestList = popup.querySelector('[data-popup-requests]');
      const relevant = group.items.filter(item => item.supply || itemId(item) === requestedItem);
      requestList.hidden = relevant.length === 0;
      requestList.replaceChildren(...relevant.map(item => {
        const row = document.createElement('li');
        row.dataset.popupItem = itemId(item);
        row.tabIndex = -1;
        row.textContent = item.supply
          ? `${item.supply.item} · ${item.supply.quantity} ${item.supply.unit}`
          : item.record?.content || item.action?.type || item.reference;
        return row;
      }));
      popup.hidden = false;
      positionPopup();
    }
    popup.querySelector('[data-site-ask]').addEventListener('click', () => {
      if (!selectedGroup) return;
      const group = selectedGroup;
      window.dispatchEvent(new CustomEvent('relife:map-ask-ai', {detail: {
        type: 'mapLocation', source: '/api/map-records', name: group.name,
        locationIds: [...group.locationIds], siteId: group.siteId,
        items: group.items, counts: group.counts,
        limitation: 'Events linked to this location do not establish current presence.'
      }}));
    });
    popup.querySelector('[data-site-graph]').addEventListener('click', () => {
      if (selectedGroup?.siteId) location.hash = 'grafo?' + new URLSearchParams({location_id: selectedGroup.siteId});
    });
    function renderPanel(group = null, showList = false) {
      selectedGroup = group;
      showAllSites = !group && showList;
      detailPanel.hidden = !showPanel;
      clearSelection.hidden = !group;
      browseSites.hidden = Boolean(group);
      browseSites.textContent = showAllSites ? 'Ocultar lista de locais' : 'Ver lista de locais';
      panelTitle.textContent = group ? group.name : 'Locais registrados';
      panelSummary.textContent = group
        ? makeGroupSummary(group)
        : `${groups.length} locais · ${groups.reduce((total, item) => total + item.items.length, 0)} registros. Selecione um ponto para ver o contexto.`;
      panelList.replaceChildren();
      if (!group) {
        if (!showAllSites) return;
        for (const item of groups) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'relife-map__site-row';
          button.dataset.siteKey = item.key;
          const name = document.createElement('strong');
          name.textContent = item.name;
          const summary = document.createElement('small');
          summary.textContent = makeGroupSummary(item);
          button.append(name, summary);
          panelList.append(button);
        }
        return;
      }
      for (const item of [...group.items].sort((a,b) => Number(itemId(b) === requestedItem) - Number(itemId(a) === requestedItem)).slice(0, 8)) {
        const row = document.createElement('article');
        row.className = 'relife-map__record-row';
        row.dataset.mapItem = itemId(item) || '';
        row.tabIndex = -1;
        const code = document.createElement('strong');
        code.textContent = item.reference.split(' | ')[0];
        const classification = document.createElement('span');
        const type = item.supply ? 'SUPPLY_REQUEST' : item.action?.type ?? item.record?.source?.classification ?? '';
        classification.textContent = categoryLabels[type] ?? 'Registro de campo';
        const context = document.createElement('small');
        const actionState = item.action
          ? `${item.action.confirmation} · ${item.location_role === 'origin' ? 'origem' : item.location_role === 'destination' ? 'destino previsto' : 'local da ação'}`
          : item.record?.location_context || 'Contexto não informado';
        context.textContent = item.supply ? `${item.supply.quantity} ${item.supply.unit}` : item.action?.description || actionState;
        row.append(code, classification, context);
        panelList.append(row);
      }
      if (group.items.length > 8) {
        const more = document.createElement('small');
        more.className = 'relife-map__more';
        more.textContent = `E mais ${group.items.length - 8} registros neste local.`;
        panelList.append(more);
      }
    }
    function selectGroup(group) {
      showPanel = true;
      renderPanel(group);
      markerLayer.querySelectorAll('[data-site-key]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.siteKey === group.key));
      });
      showPopup(group);
    }
    const itemId = item => item.supply?.id ?? item.record?.id ?? item.action?.id;
    const clampUnit = value => Math.max(0, Math.min(1, value));
    const translate = value => window.RelifeI18n?.t(value) ?? value;
    const normalizedPoint = (x, y) => ({
      x: Math.round(clampUnit(x) * 1_000_000) / 1_000_000,
      y: Math.round(clampUnit(y) * 1_000_000) / 1_000_000,
    });
    function setPositionStatus(message = '') {
      positionStatus.textContent = message ? translate(message) : '';
    }
    function updatePositionControls() {
      positionToggle.disabled = savingAnchor || !positionStorageAvailable || !image.naturalWidth || !image.naturalHeight
        || !groups.some(group => group.siteId);
      positionToggle.setAttribute('aria-pressed', String(editingPosition));
      positionConfirm.hidden = !editingPosition;
      positionCancel.hidden = !editingPosition;
      positionConfirm.disabled = !pendingAnchors.size || savingAnchor || Boolean(drag);
      positionCancel.disabled = savingAnchor || Boolean(drag);
    }
    function setMarkerPosition(marker, point) {
      marker.dataset.anchorX = String(point.x);
      marker.dataset.anchorY = String(point.y);
      marker.style.left = `${point.x * 100}%`;
      marker.style.top = `${point.y * 100}%`;
    }
    function setPositionMode(enabled) {
      editingPosition = enabled;
      map.classList.toggle('is-position-editing', enabled);
      positionHint.hidden = !enabled;
      if (enabled) popup.hidden = true;
      updatePositionControls();
    }
    function cancelPendingAnchors() {
      if (savingAnchor || drag) return;
      const hadPending = pendingAnchors.size > 0;
      for (const item of pendingAnchors.values()) setMarkerPosition(item.marker, item.previous);
      pendingAnchors.clear();
      setPositionMode(false);
      setPositionStatus(hadPending ? 'Ajuste cancelado.' : '');
    }
    async function savePendingAnchors() {
      if (!pendingAnchors.size || savingAnchor || drag) return;
      const candidates = [...pendingAnchors.values()];
      savingAnchor = true;
      updatePositionControls();
      setPositionStatus('Salvando posições…');
      try {
        const response = await fetch('/api/map-anchors', {
          method: 'PUT', cache: 'no-store', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({items: candidates.map(({siteId, x, y}) => ({site_id: siteId, x, y}))}),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data.items) || data.items.length !== candidates.length) throw new Error('Resposta de posições inválida');
        const savedById = new Map(data.items.map(item => [item.site_id, item]));
        if (savedById.size !== candidates.length || candidates.some(candidate => {
          const item = savedById.get(candidate.siteId);
          return !item || !Number.isFinite(item.x) || !Number.isFinite(item.y)
            || item.x !== candidate.x || item.y !== candidate.y;
        })) throw new Error('Resposta de posições inválida');
        for (const candidate of candidates) {
          const point = normalizedPoint(candidate.x, candidate.y);
          mapAnchors.set(candidate.siteId, point);
          setMarkerPosition(candidate.marker, point);
        }
        pendingAnchors.clear();
        setPositionMode(false);
        setPositionStatus('Posições salvas.');
      } catch (error) {
        setPositionStatus('Não foi possível salvar as posições. Tente novamente ou cancele os ajustes.');
        console.error('Falha ao salvar posições dos pontos no Relate:', error);
      } finally {
        savingAnchor = false;
        updatePositionControls();
      }
    }
    function addMarkers(items) {
      const previousKey = selectedGroup?.key;
      const byLocation = new Map();
      for (const item of items) {
        const location = item.location;
        if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) continue;
        const key = `${location.description}|${location.latitude}|${location.longitude}`;
        if (!byLocation.has(key)) {
          byLocation.set(key, {
            key, name: location.description || 'Local sem descrição',
            latitude: location.latitude, longitude: location.longitude, items: [], counts: {},
            locationIds: new Set(), catalogLocationIds: new Set(),
          });
        }
        const group = byLocation.get(key);
        if (location.id) {
          group.locationIds.add(location.id);
          if (location.is_catalog) group.catalogLocationIds.add(location.id);
        }
        group.items.push(item);
        const classification = item.supply ? 'SUPPLY_REQUEST' : item.action?.type ?? item.record?.source?.classification ?? '';
        group.counts[classification] = (group.counts[classification] ?? 0) + 1;
      }
      groups = [...byLocation.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      for (const group of groups) {
        const stableIds = group.catalogLocationIds.size ? group.catalogLocationIds : group.locationIds;
        group.siteId = [...stableIds].sort()[0] || null;
      }
      markerLayer.replaceChildren();
      if (!groups.length) {
        selectedGroup = null;
        popup.hidden = true;
        panelSummary.textContent = 'Ainda não há locais registrados com coordenadas.';
        updatePositionControls();
        return;
      }
      const minLat = Math.min(...groups.map(group => group.latitude));
      const maxLat = Math.max(...groups.map(group => group.latitude));
      const minLng = Math.min(...groups.map(group => group.longitude));
      const maxLng = Math.max(...groups.map(group => group.longitude));
      const spreadLat = maxLat - minLat || 1;
      const spreadLng = maxLng - minLng || 1;
      for (const group of groups) {
        const horizontal = 12 + ((group.longitude - minLng) / spreadLng) * 76;
        const vertical = 12 + ((maxLat - group.latitude) / spreadLat) * 76;
        const marker = document.createElement('button');
        marker.type = 'button';
        marker.className = 'relife-map__marker';
        marker.dataset.siteKey = group.key;
        marker.dataset.siteId = group.siteId || '';
        const savedPoint = group.siteId ? mapAnchors.get(group.siteId) : null;
        setMarkerPosition(marker, savedPoint || {x: horizontal / 100, y: vertical / 100});
        marker.setAttribute('aria-label', `${group.name}: ${makeGroupSummary(group)}`);
        marker.setAttribute('aria-pressed', 'false');
        const count = document.createElement('span');
        count.textContent = String(group.items.length);
        marker.append(count);
        markerLayer.append(marker);
      }
      updatePositionControls();
      syncMarkers();
      const targetedGroup = requestedItem && groups.find(group => group.items.some(item => itemId(item) === requestedItem));
      const previousGroup = targetedGroup || groups.find(group => group.key === previousKey);
      if (previousGroup) {
        selectGroup(previousGroup);
        if (targetedGroup) {
          map.querySelector(`[data-popup-item="${requestedItem}"]`)?.focus();
          requestedItem = null;
        }
      }
      else { popup.hidden = true; renderPanel(); }
    }
    async function loadRecords() {
      contextLoading = true;
      contextError = null;
      requestController?.abort();
      const controller = new AbortController();
      requestController = controller;
      try {
        const endpoint = '/api/map-records' + (requestedItem ? '?' + new URLSearchParams({record_id:requestedItem}) : '');
        const response = await fetch(endpoint, {cache: 'no-store', signal: controller.signal});
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data.items) || !Array.isArray(data.actions)) throw new Error('Formato de relatos inesperado');
        if (!map.isConnected || requestController !== controller) return;
        contextLoading = false;
        const [supplies, locations, anchorResult] = await Promise.all([
          ...['/api/supplies', '/api/locations'].map(async path => {
            try {
              const result = await fetch(path, {cache:'no-store', signal:controller.signal});
              return result.ok ? await result.json() : [];
            } catch { return []; }
          }),
          fetch('/api/map-anchors', {cache:'no-store', signal:controller.signal})
            .then(result => result.ok ? result.json() : null).catch(() => null),
        ]);
        if (!map.isConnected || requestController !== controller || editingPosition) return;
        positionStorageAvailable = Array.isArray(anchorResult?.items);
        mapAnchors = new Map(positionStorageAvailable
          ? anchorResult.items.filter(item => typeof item.site_id === 'string'
            && Number.isFinite(item.x) && item.x >= 0 && item.x <= 1
            && Number.isFinite(item.y) && item.y >= 0 && item.y <= 1)
            .map(item => [item.site_id, normalizedPoint(item.x, item.y)])
          : []);
        setPositionStatus(positionStorageAvailable ? '' : 'Posições salvas indisponíveis; edição desativada.');
        const places = new Map(locations.map(location => [location.id, location]));
        const requests = supplies.filter(item => item.requested && places.has(item.location_id)).map(supply => ({
          location: places.get(supply.location_id), reference:supply.item, supply,
        }));
        addMarkers([...data.items, ...data.actions, ...requests]);
      } catch (error) {
        if (error.name === 'AbortError' || !map.isConnected || requestController !== controller) return;
        contextLoading = false;
        contextError = 'map_records_unavailable';
        showPanel = true;
        detailPanel.hidden = false;
        panelTitle.textContent = 'Dados indisponíveis';
        panelSummary.textContent = 'Não foi possível consultar os registros do mapa.';
        panelList.replaceChildren();
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'relife-map__retry';
        retry.dataset.mapRetry = '';
        retry.textContent = 'Tentar novamente';
        panelList.append(retry);
        console.error('Falha ao carregar registros para o mapa RELIFE:', error);
      }
    }

    function render() {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const width = map.clientWidth, height = map.clientHeight;
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * 1.35 * zoom;
      const imageWidth = image.naturalWidth * scale, imageHeight = image.naturalHeight * scale;
      const limitX = Math.max(0, (imageWidth - width) / 2);
      const limitY = Math.max(0, (imageHeight - height) / 2);
      x = Math.max(-limitX, Math.min(limitX, x));
      y = Math.max(-limitY, Math.min(limitY, y));
      for (const layer of [mapImage, image, ...layerImages.values()]) {
        layer.style.width = `${imageWidth}px`;
        layer.style.height = `${imageHeight}px`;
        layer.style.left = `${width / 2 + x}px`;
        layer.style.top = `${height / 2 + y}px`;
      }
      markerLayer.style.width = `${imageWidth}px`;
      markerLayer.style.height = `${imageHeight}px`;
      markerLayer.style.left = `${width / 2 + x}px`;
      markerLayer.style.top = `${height / 2 + y}px`;
      updatePositionControls();
      positionPopup();
      zoomIn.disabled = zoom >= 1.6;
      zoomOut.disabled = zoom <= 0.75;
    }

    function changeZoom(delta) {
      zoom = Math.max(0.75, Math.min(1.6, Math.round((zoom + delta) * 100) / 100));
      render();
    }
    zoomIn.addEventListener('click', () => changeZoom(0.2));
    zoomOut.addEventListener('click', () => changeZoom(-0.2));
    const allViews = () => ['map', 'satellite', ...simulatedLayers];
    const layerFor = view => view === 'map' ? mapImage : view === 'satellite' ? image : layerImages.get(view);
    const orderedPair = () => allViews().filter(view => compareSelection.has(view));
    const layerName = view => view === 'map' ? 'Map' : view === 'satellite' ? 'D0' : `D${view.slice(6)}`;
    function compareState() {
      if (!compareEnabled) return 'off';
      if (compareSelection.size !== 2) return 'selecting';
      const layers = [image, ...orderedPair().map(layerFor)];
      if (layers.some(layer => !layer || (layer.complete && (!layer.naturalWidth || !layer.naturalHeight)))) return 'error';
      return layers.every(layer => layer.complete && layer.naturalWidth && layer.naturalHeight) ? 'ready' : 'loading';
    }
    function comparePairReady() { return compareState() === 'ready'; }
    function setComparePosition(value) {
      comparePosition = Math.max(0, Math.min(100, value));
      compareDivider.style.left = `${comparePosition}%`;
      compareHandle.style.transform = `translate(${-comparePosition}%, -50%)`;
      compareHandle.setAttribute('aria-valuenow', String(Math.round(comparePosition)));
      if (comparePairReady()) layerFor(orderedPair()[1]).parentElement.style.clipPath = `inset(0 0 0 ${comparePosition}%)`;
    }
    function watchLayer(layer) {
      const refresh = () => { if (map.isConnected) { render(); updateView(); } };
      layer.addEventListener('load', refresh);
      layer.addEventListener('error', refresh);
    }
    function updateView() {
      const satellite = activeView === 'satellite';
      const flood = activeView.startsWith('flood-');
      const selectedIndex = flood ? simulatedLayers.indexOf(activeView) : -1;
      mapImage.hidden = false;
      image.hidden = activeView === 'map';
      image.style.opacity = String(compareEnabled ? 1 : opacity.satellite / 100);
      mapImage.style.opacity = String(compareEnabled ? 1 : opacity.map / 100);
      simulatedLayers.forEach((view, index) => {
        const layer = layerImages.get(view);
        layer.hidden = index > selectedIndex;
        layer.style.opacity = String(compareEnabled ? 1 : (opacity[view] ?? 100) / 100);
      });
      allViews().forEach(view => {
        const layer = layerFor(view);
        layer.parentElement.hidden = false;
        layer.parentElement.style.clipPath = '';
      });
      const state = compareState(), pair = orderedPair();
      if (state === 'ready') {
        allViews().forEach(view => {
          const layer = layerFor(view);
          layer.parentElement.hidden = !compareSelection.has(view);
          layer.hidden = !compareSelection.has(view);
        });
        compareLeft.textContent = layerName(pair[0]);
        compareRight.textContent = layerName(pair[1]);
        setComparePosition(comparePosition);
      }
      compareDivider.hidden = compareLeft.hidden = compareRight.hidden = state !== 'ready';
      compareStatus.hidden = state !== 'loading' && state !== 'error';
      compareStatus.textContent = state === 'loading' ? 'Loading comparison images…' : state === 'error' ? 'Comparison images unavailable. Choose another layer.' : '';
      compareToggle.setAttribute('aria-pressed', String(compareEnabled));
      opacityInput.disabled = compareEnabled;
      views.querySelectorAll('[data-view], [data-simulated-view]').forEach(button => {
        const view = button.dataset.view || button.dataset.simulatedView;
        if (compareEnabled) {
          const selected = compareSelection.has(view);
          button.setAttribute('role', 'checkbox');
          button.setAttribute('aria-checked', String(selected));
          button.removeAttribute('aria-pressed');
          button.removeAttribute('aria-expanded');
          button.removeAttribute('aria-controls');
          button.disabled = !selected && compareSelection.size === 2;
        } else {
          button.removeAttribute('role');
          button.removeAttribute('aria-checked');
          button.setAttribute('aria-pressed', String(view === activeView));
          button.setAttribute('aria-expanded', String(view === activeView && !opacityControl.hidden));
          button.setAttribute('aria-controls', 'map-opacity-control');
          button.disabled = false;
        }
      });
      opacityControl.dataset.opacityView = activeView;
      opacityInput.value = String(opacity[activeView] ?? 100);
      opacityInput.setAttribute('aria-label', flood ? `D${selectedIndex + 1} opacity` : satellite ? 'D0 opacity' : 'Map opacity');
      const activeButton = flood ? views.querySelector(`[data-simulated-view="${activeView}"]`) : satellite ? satelliteView : mapView;
      if (activeButton) opacityControl.style.top = `${activeButton.getBoundingClientRect().top - toolbar.getBoundingClientRect().top}px`;
    }
    function selectView(view) {
      if (compareEnabled) {
        if (compareSelection.has(view)) compareSelection.delete(view);
        else if (compareSelection.size < 2) compareSelection.add(view);
        if (compareSelection.size === 2) comparePosition = 50;
        updateView();
        return;
      }
      if (view === activeView) {
        opacityControl.hidden = !opacityControl.hidden;
      } else {
        activeView = view;
        currentView = view;
        if (view === 'satellite' || view === 'map') preferences.view = view;
        opacityControl.hidden = true;
        savePreferences();
      }
      updateView();
    }
    function appendLayerButton(view) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.simulatedView = view;
      button.setAttribute('aria-label', `D${view.slice(6)}`);
      button.title = `D${view.slice(6)}`;
      button.setAttribute('aria-controls', 'map-opacity-control');
      button.textContent = `D${view.slice(6)}`;
      views.prepend(button);
      const layer = document.createElement('img');
      layer.className = 'relife-map__image';
      layer.dataset.layer = view;
      layer.src = simulatedImages[simulatedLayers.indexOf(view)];
      layer.alt = '';
      layer.draggable = false;
      layer.hidden = true;
      const layerBox = document.createElement('div');
      layerBox.className = 'relife-map__layer';
      layerBox.append(layer);
      map.insertBefore(layerBox, markerLayer);
      layerImages.set(view, layer);
      watchLayer(layer);
      render();
    }
    watchLayer(mapImage);
    watchLayer(image);
    simulatedLayers.forEach(appendLayerButton);
    addImage.disabled = simulatedLayers.length >= simulatedImages.length;
    updateView();
    positionToggle.addEventListener('click', () => {
      if (editingPosition) {
        cancelPendingAnchors();
        return;
      }
      setPositionMode(true);
      setPositionStatus('');
    });
    positionConfirm.addEventListener('click', savePendingAnchors);
    positionCancel.addEventListener('click', cancelPendingAnchors);
    compareToggle.addEventListener('click', () => {
      if (drag) {
        if (drag.type === 'marker') { setMarkerPosition(drag.marker, drag.start); drag.marker.classList.remove('is-position-dragging'); map.classList.remove('is-position-point-dragging'); }
        const id = drag.id;
        drag = null;
        if (map.hasPointerCapture(id)) map.releasePointerCapture(id);
        map.classList.remove('is-dragging');
        updatePositionControls();
      }
      compareEnabled = !compareEnabled;
      compareSelection.clear();
      comparePosition = 50;
      opacityControl.hidden = true;
      updateView();
    });
    satelliteView.addEventListener('click', () => selectView('satellite'));
    mapView.addEventListener('click', () => selectView('map'));
    views.addEventListener('click', event => {
      const button = event.target.closest('[data-simulated-view]');
      if (button) selectView(button.dataset.simulatedView);
    });
    views.addEventListener('scroll', () => { opacityControl.hidden = true; updateView(); });
    addImage.addEventListener('click', () => uploadDialog.showModal());
    map.querySelector('[data-close-upload]').addEventListener('click', () => uploadDialog.close());
    map.querySelector('[data-load-image]').addEventListener('click', () => {
      if (simulatedLayers.length >= simulatedImages.length) return;
      const view = `flood-${simulatedLayers.length + 1}`;
      simulatedLayers.push(view);
      opacity[view] = 100;
      appendLayerButton(view);
      addImage.disabled = simulatedLayers.length >= simulatedImages.length;
      uploadDialog.close();
      if (compareEnabled) updateView(); else selectView(view);
      views.querySelector(`[data-simulated-view="${view}"]`).scrollIntoView({block: 'nearest'});
    });
    opacityInput.addEventListener('input', () => {
      if (compareEnabled) return;
      opacity[activeView] = Number(opacityInput.value);
      (activeView === 'satellite' ? image : activeView === 'map' ? mapImage : layerImages.get(activeView)).style.opacity = String(opacity[activeView] / 100);
      savePreferences();
    });
    map.addEventListener('wheel', event => {
      if (!event.deltaY || event.target.closest('[data-opacity-control], .relife-map__topbar, dialog')) return;
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 0.2 : -0.2);
    }, {passive: false});
    map.addEventListener('pointerdown', event => {
      if (event.target.closest('[data-compare-handle]') && !compareDivider.hidden && event.isPrimary && event.button === 0) {
        event.preventDefault();
        compareHandle.focus();
        drag = {id: event.pointerId, type: 'compare'};
        map.setPointerCapture(event.pointerId);
        return;
      }
      const marker = event.target.closest('[data-site-key]');
      if (editingPosition && !savingAnchor && marker && marker.dataset.siteId
          && event.isPrimary && event.button === 0) {
        event.preventDefault();
        const start = normalizedPoint(Number(marker.dataset.anchorX), Number(marker.dataset.anchorY));
        const layerRect = markerLayer.getBoundingClientRect();
        const offset = layerRect.width && layerRect.height ? {
          x: (event.clientX - (layerRect.left + start.x * layerRect.width)) / layerRect.width,
          y: (event.clientY - (layerRect.top + start.y * layerRect.height)) / layerRect.height,
        } : {x: 0, y: 0};
        drag = {id: event.pointerId, type: 'marker', marker, siteId: marker.dataset.siteId,
          start, current: start, offset, moved: false};
        map.setPointerCapture(event.pointerId);
        map.classList.add('is-position-point-dragging');
        marker.classList.add('is-position-dragging');
        updatePositionControls();
        return;
      }
      if (event.target.closest('button, [data-opacity-control], .relife-map__detail, .relife-map__popup, .relife-map__topbar, dialog') || !event.isPrimary || event.button !== 0) return;
      drag = {id: event.pointerId, type: 'map', x: event.clientX, y: event.clientY};
      map.setPointerCapture(event.pointerId);
      map.classList.add('is-dragging');
    });
    map.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      if (drag.type === 'compare') {
        const rect = map.getBoundingClientRect();
        if (rect.width > 0) setComparePosition(100 * (event.clientX - rect.left) / rect.width);
        return;
      }
      if (drag.type === 'marker') {
        const rect = markerLayer.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const point = normalizedPoint((event.clientX - rect.left) / rect.width - drag.offset.x,
          (event.clientY - rect.top) / rect.height - drag.offset.y);
        drag.current = point;
        drag.moved = drag.moved || point.x !== drag.start.x || point.y !== drag.start.y;
        setMarkerPosition(drag.marker, point);
        return;
      }
      x += event.clientX - drag.x; y += event.clientY - drag.y;
      drag.x = event.clientX; drag.y = event.clientY;
      render();
    });
    function endDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      if (drag.type === 'marker') {
        if (event.type === 'pointerup' && drag.moved) {
          const previous = pendingAnchors.get(drag.siteId)?.previous ?? drag.start;
          if (drag.current.x === previous.x && drag.current.y === previous.y) pendingAnchors.delete(drag.siteId);
          else pendingAnchors.set(drag.siteId, {
            siteId: drag.siteId, x: drag.current.x, y: drag.current.y, previous, marker: drag.marker,
          });
          setPositionStatus(pendingAnchors.size ? 'Os ajustes estão prontos. Confirme para salvar.' : '');
        } else {
          setMarkerPosition(drag.marker, drag.start);
        }
        drag.marker.classList.remove('is-position-dragging');
        map.classList.remove('is-position-point-dragging');
      }
      drag = null;
      map.classList.remove('is-dragging');
      updatePositionControls();
    }
    map.addEventListener('pointerup', endDrag);
    map.addEventListener('pointercancel', endDrag);
    map.addEventListener('lostpointercapture', endDrag);
    compareHandle.addEventListener('keydown', event => {
      let value = comparePosition;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') value -= 1;
      else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') value += 1;
      else if (event.key === 'Home') value = 0;
      else if (event.key === 'End') value = 100;
      else return;
      event.preventDefault();
      setComparePosition(value);
    });
    map.addEventListener('keydown', event => {
      if (event.target !== map) return;
      if (event.key === '+') changeZoom(0.2);
      else if (event.key === '-') changeZoom(-0.2);
      else if (event.key === 'ArrowLeft') x += 40;
      else if (event.key === 'ArrowRight') x -= 40;
      else if (event.key === 'ArrowUp') y += 40;
      else if (event.key === 'ArrowDown') y -= 40;
      else return;
      event.preventDefault();
      render();
    });
    markerLayer.addEventListener('click', event => {
      const marker = event.target.closest('[data-site-key]');
      if (!marker) return;
      if (editingPosition) return;
      const group = groups.find(item => item.key === marker.dataset.siteKey);
      if (group) selectGroup(group);
    });
    popup.querySelector('[data-popup-close]').addEventListener('click', () => {
      popup.hidden = true;
      selectedGroup = null;
      markerLayer.querySelectorAll('[data-site-key]').forEach(button => button.setAttribute('aria-pressed', 'false'));
    });
    panelList.addEventListener('click', event => {
      const row = event.target.closest('[data-site-key]');
      if (!row) return;
      const group = groups.find(item => item.key === row.dataset.siteKey);
      if (group) selectGroup(group);
    });
    clearSelection.addEventListener('click', () => {
      showPanel = false;
      renderPanel();
      markerLayer.querySelectorAll('[data-site-key]').forEach(button => button.setAttribute('aria-pressed', 'false'));
    });
    browseSites.addEventListener('click', () => renderPanel(null, !showAllSites));
    panelList.addEventListener('click', event => {
      if (event.target.closest('[data-map-retry]')) loadRecords();
    });
    image.addEventListener('load', render);
    const observer = new ResizeObserver(render);
    observer.observe(map);
    const refreshOnFocus = () => { if (map.isConnected && !editingPosition && !pendingAnchors.size) loadRecords(); };
    window.addEventListener('focus', refreshOnFocus);
    const refreshActivity = () => { syncMarkers(); refreshOnFocus(); };
    window.addEventListener('relife:activity-changed', refreshActivity);
    window.addEventListener('relife:notification-read', syncMarkers);
    render();
    cleanup = () => {
      if (drag && map.hasPointerCapture(drag.id)) map.releasePointerCapture(drag.id);
      drag = null;
      observer.disconnect();
      window.removeEventListener('focus', refreshOnFocus);
      window.removeEventListener('relife:activity-changed', refreshActivity);
      window.removeEventListener('relife:notification-read', syncMarkers);
    };
    loadRecords();
  }

  window.RelifeMap = {mount, unmount};
})();
