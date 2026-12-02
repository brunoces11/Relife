(() => {
  'use strict';
  const lat = document.querySelector('#latitude'), lng = document.querySelector('#longitude');
  const open = document.querySelector('#open-map'), device = document.querySelector('#use-device-location');
  const canvas = document.querySelector('#picker-map'), status = document.querySelector('#picker-status');
  let map, marker, locationGeneration = 0;
  function setPoint(point) {
    if (lat.disabled || lng.disabled) return;
    lat.value = point.lat; lng.value = point.lng;
    lat.dispatchEvent(new Event('input', {bubbles:true})); lng.dispatchEvent(new Event('input', {bubbles:true}));
    if (map) { marker?.setMap(null); marker = new google.maps.Marker({map, position:point}); map.panTo(point); }
  }
  open.addEventListener('click', async () => {
    if (map && !canvas.hidden) return;
    open.disabled = true; status.textContent = 'Carregando mapa…';
    try {
      const maps = await window.RelifeMaps.load();
      const hasPoint = lat.value !== '' && lng.value !== '' && lat.checkValidity() && lng.checkValidity();
      const center = hasPoint ? {lat:Number(lat.value), lng:Number(lng.value)} : {lat:0, lng:0};
      canvas.hidden = false;
      map = new maps.Map(canvas, {center, zoom:hasPoint ? 13 : 2, streetViewControl:false, mapTypeControl:false});
      if (hasPoint) marker = new maps.Marker({map, position:center});
      map.addListener('click', event => { if (!lat.disabled && !lng.disabled) { setPoint({lat:event.latLng.lat(), lng:event.latLng.lng()}); status.textContent = 'Ponto selecionado. Informe também o nome e contexto do local.'; } });
      window.RelifeMaps.onAuthFailure(() => { canvas.hidden = true; status.textContent = 'Mapa não autorizado. Você ainda pode informar o local e coordenadas manualmente.'; });
      status.textContent = 'Selecione um ponto no mapa; informe também o nome e contexto do local.';
    } catch (_) { status.textContent = 'Mapa indisponível ou não configurado. Você ainda pode informar o local e coordenadas manualmente.'; }
    finally { open.disabled = lat.disabled; }
  });
  device.addEventListener('click', () => {
    const generation = ++locationGeneration;
    if (!navigator.geolocation) { status.textContent = 'Localização do dispositivo indisponível; preencha manualmente se desejar.'; return; }
    status.textContent = 'Aguardando permissão para localização do dispositivo…';
    navigator.geolocation.getCurrentPosition(position => {
      if (generation !== locationGeneration || lat.disabled || lng.disabled) return;
      setPoint({lat:position.coords.latitude, lng:position.coords.longitude});
      status.textContent = 'Localização do seu dispositivo preenchida. Ela não confirma a localização da pessoa; informe o contexto.';
    }, () => { if (generation === locationGeneration) status.textContent = 'Localização não autorizada ou indisponível. O cadastro textual continua disponível.'; }, {timeout:10000});
  });
  for (const input of [lat, lng]) input.addEventListener('input', () => {
    locationGeneration++;
    if (!map) return;
    marker?.setMap(null); marker = null;
    if (lat.value !== '' && lng.value !== '' && lat.checkValidity() && lng.checkValidity()) {
      const point = {lat:Number(lat.value), lng:Number(lng.value)};
      marker = new google.maps.Marker({map, position:point}); map.panTo(point);
    }
  });
  document.querySelector('#capture').addEventListener('reset', () => { locationGeneration++; marker?.setMap(null); marker = null; status.textContent = ''; });
})();
