(() => {
  const form = document.querySelector('#capture');
  const $ = id => document.getElementById(id);
  const field = name => form.elements.namedItem(name);
  let files = [];
  const formats = {jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', wav:'audio/wav', mp4:'video/mp4', pdf:'application/pdf'};
  const mib = 1024 * 1024;

  function toggle() {
    const known = field('identity').value === 'known';
    $('known-fields').hidden = !known;
    $('unknown-fields').hidden = known;
    $('name').required = known;
    $('characteristics').required = !known;
    const informed = field('age-type').value === 'informed';
    $('informed-fields').hidden = !informed;
    $('estimated-fields').hidden = informed;
    $('age').required = informed;
    $('age-min').required = $('age-max').required = !informed;
    const isNew = field('operator-type').value === 'new';
    $('new-operator').hidden = !isNew;
    $('existing-operator').hidden = isNew;
    $('operator-name').required = isNew;
    $('operator-id').required = !isNew;
    $('precision-field').hidden = !$('occurred').value;
    // Campos ocultos não participam da validação nativa.
    for (const id of ['name','characteristics','age','age-min','age-max','operator-name','operator-id']) {
      $(id).disabled = $(id).closest('[hidden]') !== null;
    }
    preview();
  }

  function preview() {
    const known = field('identity').value === 'known';
    const name = $('name').value.trim();
    const traits = $('characteristics').value.split(',').map(s => (s.toUpperCase().match(/[\p{L}\p{N}]+/gu) || []).join('_')).filter(Boolean);
    const label = known ? (name || 'NOME') : (traits.length ? `NI_${traits.join('_')}` : 'DESCRIÇÃO');
    const number = id => $(id).value === '' ? '' : String(Number($(id).value)).padStart(2, '0');
    const age = field('age-type').value === 'informed'
      ? (number('age') ? `${number('age')}A` : 'IDADE')
      : (number('age-min') && number('age-max') ? `${number('age-min')}A${number('age-max')}` : 'FAIXA');
    $('reference').textContent = `XXXXX-... | ${label} | ${age}`;
  }

  function renderFiles() {
    const list = $('file-list');
    list.replaceChildren();
    files.forEach((file, index) => {
      const item = document.createElement('li');
      if (file.type === 'image/jpeg' || file.type === 'image/png') {
        const image = document.createElement('img');
        image.alt = '';
        const loading = document.createElement('small');
        loading.setAttribute('role', 'status');
        loading.textContent = 'Carregando prévia…';
        const url = URL.createObjectURL(file);
        image.onload = () => { URL.revokeObjectURL(url); loading.remove(); };
        image.onerror = () => { URL.revokeObjectURL(url); image.remove(); loading.textContent = 'Prévia indisponível'; };
        image.src = url;
        item.append(image, loading);
      }
      const description = document.createElement('span');
      description.textContent = `${file.name} (${(file.size / mib).toFixed(2)} MiB)`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Retirar';
      remove.setAttribute('aria-label', `Retirar ${file.name}`);
      remove.addEventListener('click', () => { files.splice(index, 1); $('file-error').textContent = ''; renderFiles(); $('review').hidden = true; $('files').focus(); });
      item.append(description, remove);
      list.append(item);
    });
  }

  $('files').addEventListener('change', event => {
    const incoming = Array.from(event.target.files);
    const combined = [...files, ...incoming];
    let error = '';
    if (combined.length > 5) error = 'Selecione no máximo 5 arquivos.';
    else if (combined.some(file => file.size > 20 * mib)) error = 'Cada arquivo deve ter no máximo 20 MiB.';
    else if (combined.reduce((sum, file) => sum + file.size, 0) >= 50 * mib) error = 'O total de arquivos deve ser menor que 50 MiB para permitir os dados e cabeçalhos da requisição.';
    else if (incoming.some(file => {
      const extension = file.name.split('.').pop().toLowerCase();
      return !formats[extension] || file.type.toLowerCase() !== formats[extension] || file.name.length > 100;
    })) error = 'Use arquivos JPEG, PNG, WAV, MP4 ou PDF com extensão e tipo correspondentes e nome de até 100 caracteres.';
    $('file-error').textContent = error;
    if (!error) files = combined;
    event.target.value = '';
    renderFiles();
  });

  function customValidation() {
    $('operator-name').setCustomValidity($('operator-name').value && !$('operator-name').value.trim() ? 'Informe um texto válido.' : '');
    const content = $('content').value.trim();
    const combined = `Tipo de relato: ${$('purpose').value}\n${content}`;
    $('content').setCustomValidity($('content').value && !content ? 'Informe um texto válido.' : $('purpose').value && Array.from(combined).length > 500 ? 'O tipo de relato e o texto juntos não podem ultrapassar 500 caracteres.' : '');
    const name = $('name').value.trim();
    $('name').setCustomValidity($('name').value && !name ? 'Informe um nome válido.' : name && (/^(NI_|I_)/i.test(name) || /[|\p{C}]/u.test(name)) ? 'Não use prefixos reservados, barras verticais ou caracteres de controle.' : '');
    const traits = $('characteristics').value.split(',').map(s => s.trim()).filter(Boolean);
    $('characteristics').setCustomValidity($('characteristics').value && !traits.length || traits.length > 3 || traits.some(s => s.length > 100 || /[|\p{C}]/u.test(s) || !/[\p{L}\p{N}]/u.test(s)) ? 'Informe até três características válidas de até 100 caracteres cada.' : '');
    $('age-max').setCustomValidity($('age-min').value !== '' && $('age-max').value !== '' && Number($('age-min').value) > Number($('age-max').value) ? 'A idade máxima deve ser maior ou igual à mínima.' : '');
    $('operator-id').setCustomValidity($('operator-id').value && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test($('operator-id').value.trim()) ? 'Informe um UUID válido.' : '');
    const hasLocation = !!$('location').value.trim();
    const lat = $('latitude').value !== '', lon = $('longitude').value !== '';
    $('location-context').setCustomValidity($('location-context').value.trim() && !hasLocation ? 'Informe um local para usar este contexto.' : '');
    $('latitude').setCustomValidity((lat || lon) && !hasLocation ? 'Informe um local para usar coordenadas.' : lat !== lon ? 'Informe latitude e longitude juntas.' : '');
  }

  form.addEventListener('input', () => { toggle(); customValidation(); $('review').hidden = true; $('form-error').textContent = ''; });
  form.addEventListener('change', toggle);
  form.addEventListener('submit', event => {
    event.preventDefault();
    customValidation();
    if (!form.checkValidity() || $('file-error').textContent) {
      $('form-error').textContent = 'Confira os campos indicados e corrija os dados antes de revisar.';
      if (!form.reportValidity()) return;
      $('files').focus();
      return;
    }
    const items = [
      ['Propósito', $('purpose').value], ['Relato', $('content').value], ['Referência provisória', $('reference').textContent],
      ['Descrição', $('description').value], ['Etnia informada', $('ethnicity').value],
      ['Operador', field('operator-type').value === 'new' ? `Novo: ${$('operator-name').value}` : `Identificador: ${$('operator-id').value}`],
      ['Acontecimento', $('occurred').value ? `${$('occurred').value.replace('T', ' ')} (${ $('precision').selectedOptions[0].textContent.toLowerCase() }, horário local)` : 'Horário desconhecido'],
      ['Local', $('location').value], ['Contexto do local', $('location-context').value],
      ['Coordenadas', $('latitude').value ? `${$('latitude').value}, ${$('longitude').value}` : ''],
      ['Fonte', [$('source-person').value, $('source-kind').value, $('source-note').value].filter(s => s.trim()).join(' · ')],
      ['Arquivos', files.length ? files.map(file => file.name).join(', ') : 'Nenhum']
    ];
    const title = document.createElement('strong'); title.textContent = 'Revise o preenchimento';
    const description = document.createElement('p'); description.textContent = 'Nenhum dado foi salvo ou enviado.';
    const list = document.createElement('dl');
    for (const [label, value] of items) if (value.trim()) {
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = value;
      list.append(dt, dd);
    }
    $('review').replaceChildren(title, description, list);
    $('review').hidden = false;
    $('form-error').textContent = '';
  });
  toggle();
})();
