(() => {
  'use strict';
  let cleanup;

  function unmount() {
    cleanup?.();
    cleanup = null;
  }

  function mount(container) {
    unmount();
    container.innerHTML = `<section class="relife-map" aria-label="Simulated satellite map" tabindex="0">
      <img class="relife-map__image" src="./maps/satelite_demo_v18.jpg" alt="" draggable="false">
      <div class="relife-map__controls" role="group" aria-label="Map zoom">
        <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
        <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
      </div>
    </section>`;
    const map = container.querySelector('.relife-map');
    const image = map.querySelector('img');
    const zoomIn = map.querySelector('[data-zoom="in"]');
    const zoomOut = map.querySelector('[data-zoom="out"]');
    let zoom = 1, x = 0, y = 0, drag = null;

    function render() {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const width = map.clientWidth, height = map.clientHeight;
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * 1.35 * zoom;
      const imageWidth = image.naturalWidth * scale, imageHeight = image.naturalHeight * scale;
      const limitX = Math.max(0, (imageWidth - width) / 2);
      const limitY = Math.max(0, (imageHeight - height) / 2);
      x = Math.max(-limitX, Math.min(limitX, x));
      y = Math.max(-limitY, Math.min(limitY, y));
      image.style.width = `${imageWidth}px`;
      image.style.height = `${imageHeight}px`;
      image.style.left = `${width / 2 + x}px`;
      image.style.top = `${height / 2 + y}px`;
      zoomIn.disabled = zoom >= 1.6;
      zoomOut.disabled = zoom <= 0.75;
    }

    function changeZoom(delta) {
      zoom = Math.max(0.75, Math.min(1.6, Math.round((zoom + delta) * 100) / 100));
      render();
    }
    zoomIn.addEventListener('click', () => changeZoom(0.2));
    zoomOut.addEventListener('click', () => changeZoom(-0.2));
    map.addEventListener('wheel', event => {
      if (!event.deltaY) return;
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 0.2 : -0.2);
    }, {passive: false});
    map.addEventListener('pointerdown', event => {
      if (event.target.closest('button') || !event.isPrimary || event.button !== 0) return;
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
