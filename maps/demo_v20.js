(() => {
  'use strict';
  let cleanup;
  const preferencesKey = 'relife.map.demo.v20.preferences';
  const preferences = {view: 'satellite', opacity: {satellite: 100, map: 100}};
  try {
    const saved = JSON.parse(window.localStorage.getItem(preferencesKey));
    if (saved?.view === 'satellite' || saved?.view === 'map') preferences.view = saved.view;
    for (const view of ['satellite', 'map']) {
      const value = saved?.opacity?.[view];
      if (Number.isInteger(value) && value >= 10 && value <= 100) preferences.opacity[view] = value;
    }
  } catch (_) {
    // A sessão continua utilizável mesmo sem acesso ao armazenamento do navegador.
  }
  function savePreferences() {
    try { window.localStorage.setItem(preferencesKey, JSON.stringify(preferences)); } catch (_) {}
  }

  function unmount() {
    cleanup?.();
    cleanup = null;
  }

  function mount(container) {
    unmount();
    container.innerHTML = `<section class="relife-map" aria-label="Simulated satellite map" tabindex="0">
      <img class="relife-map__image" data-layer="satellite" src="./maps/satelite_vertical_v20.png" alt="" draggable="false">
      <img class="relife-map__image" data-layer="map" src="./maps/mapa_vertical_v20.png" alt="" draggable="false" hidden>
      <div class="relife-map__toolbar">
        <div class="relife-map__controls relife-map__views" role="group" aria-label="Map view">
          <button type="button" data-view="satellite" aria-label="Satellite view" title="Satellite view" aria-pressed="true" aria-expanded="false" aria-controls="map-opacity-control"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h6v6H4zM14 15h6v6h-6zM14 3l7 7-3 3-7-7zM3 14l7 7 3-3-7-7zM9 9l6 6M15 9l-3 3"/></svg></button>
          <button type="button" data-view="map" aria-label="Map view" title="Map view" aria-pressed="false" aria-expanded="false" aria-controls="map-opacity-control"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/></svg></button>
        </div>
        <div class="relife-map__opacity" id="map-opacity-control" data-opacity-control data-opacity-view="satellite" hidden>
          <input type="range" min="10" max="100" value="100" aria-label="Satellite opacity">
        </div>
        <div class="relife-map__controls" role="group" aria-label="Map zoom">
          <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
          <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
        </div>
      </div>
    </section>`;
    const map = container.querySelector('.relife-map');
    const image = map.querySelector('[data-layer="satellite"]');
    const mapImage = map.querySelector('[data-layer="map"]');
    const satelliteView = map.querySelector('[data-view="satellite"]');
    const mapView = map.querySelector('[data-view="map"]');
    const opacityControl = map.querySelector('[data-opacity-control]');
    const opacityInput = opacityControl.querySelector('input');
    const zoomIn = map.querySelector('[data-zoom="in"]');
    const zoomOut = map.querySelector('[data-zoom="out"]');
    let zoom = 0.85, x = 0, y = 0, drag = null;
    let activeView = preferences.view;
    const opacity = preferences.opacity;

    function render() {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const width = map.clientWidth, height = map.clientHeight;
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * 1.35 * zoom;
      const imageWidth = image.naturalWidth * scale, imageHeight = image.naturalHeight * scale;
      const limitX = Math.max(0, (imageWidth - width) / 2);
      const limitY = Math.max(0, (imageHeight - height) / 2);
      x = Math.max(-limitX, Math.min(limitX, x));
      y = Math.max(-limitY, Math.min(limitY, y));
      for (const layer of [image, mapImage]) {
        layer.style.width = `${imageWidth}px`;
        layer.style.height = `${imageHeight}px`;
        layer.style.left = `${width / 2 + x}px`;
        layer.style.top = `${height / 2 + y}px`;
      }
      zoomIn.disabled = zoom >= 1.6;
      zoomOut.disabled = zoom <= 0.75;
    }

    function changeZoom(delta) {
      zoom = Math.max(0.75, Math.min(1.6, Math.round((zoom + delta) * 100) / 100));
      render();
    }
    zoomIn.addEventListener('click', () => changeZoom(0.2));
    zoomOut.addEventListener('click', () => changeZoom(-0.2));
    function updateView() {
      const satellite = activeView === 'satellite';
      image.hidden = !satellite;
      mapImage.hidden = satellite;
      image.style.opacity = String(opacity.satellite / 100);
      mapImage.style.opacity = String(opacity.map / 100);
      satelliteView.setAttribute('aria-pressed', String(satellite));
      mapView.setAttribute('aria-pressed', String(!satellite));
      satelliteView.setAttribute('aria-expanded', String(satellite && !opacityControl.hidden));
      mapView.setAttribute('aria-expanded', String(!satellite && !opacityControl.hidden));
      opacityControl.dataset.opacityView = activeView;
      opacityInput.value = String(opacity[activeView]);
      opacityInput.setAttribute('aria-label', satellite ? 'Satellite opacity' : 'Map opacity');
    }
    function selectView(view) {
      if (view === activeView) {
        opacityControl.hidden = !opacityControl.hidden;
      } else {
        activeView = view;
        preferences.view = view;
        opacityControl.hidden = true;
        savePreferences();
      }
      updateView();
    }
    updateView();
    satelliteView.addEventListener('click', () => selectView('satellite'));
    mapView.addEventListener('click', () => selectView('map'));
    opacityInput.addEventListener('input', () => {
      opacity[activeView] = Number(opacityInput.value);
      (activeView === 'satellite' ? image : mapImage).style.opacity = String(opacity[activeView] / 100);
      savePreferences();
    });
    map.addEventListener('wheel', event => {
      if (!event.deltaY || event.target.closest('[data-opacity-control]')) return;
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 0.2 : -0.2);
    }, {passive: false});
    map.addEventListener('pointerdown', event => {
      if (event.target.closest('button, [data-opacity-control]') || !event.isPrimary || event.button !== 0) return;
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
      map.setPointerCapture(event.pointerId);
      map.classList.add('is-dragging');
    });
    map.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      x += event.clientX - drag.x; y += event.clientY - drag.y;
      drag.x = event.clientX; drag.y = event.clientY;
      render();
    });
    function endDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      map.classList.remove('is-dragging');
    }
    map.addEventListener('pointerup', endDrag);
    map.addEventListener('pointercancel', endDrag);
    map.addEventListener('lostpointercapture', endDrag);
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
    image.addEventListener('load', render);
    const observer = new ResizeObserver(render);
    observer.observe(map);
    render();
    cleanup = () => observer.disconnect();
  }

  window.RelifeMap = {mount, unmount};
})();
