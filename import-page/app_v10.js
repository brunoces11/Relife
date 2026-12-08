(() => {
  const form = document.querySelector('#capture');
  const $ = id => document.getElementById(id);
  const field = name => form.elements.namedItem(name);
  let files = [];
  let pending = null;
  let busy = false;
  let operatorBusy = false;
  let operatorUncertain = false;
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
    $('action-fields').hidden = !$('action-type').value;
    $('action-occurred').disabled = !$('action-type').value;
    const reusableLocation = Boolean($('existing-location').value);
    $('location').disabled = reusableLocation;
    $('latitude').disabled = reusableLocation;
    $('longitude').disabled = reusableLocation;
    $('open-map').disabled = reusableLocation;
    $('use-device-location').disabled = reusableLocation;
    $('picker-map').hidden = reusableLocation || $('picker-map').hidden;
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
      remove.addEventListener('click', () => { files.splice(index, 1); $('file-error').textContent = ''; renderFiles(); $('review').hidden = true; $('send').hidden = true; $('files').focus(); });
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
    $('review').hidden = true; $('send').hidden = true;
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
    const usesCatalogLocation = !!$('existing-location').value;
    const hasLocation = usesCatalogLocation || !!$('location').value.trim();
    const lat = !usesCatalogLocation && $('latitude').value !== '';
    const lon = !usesCatalogLocation && $('longitude').value !== '';
    $('location-context').setCustomValidity($('location-context').value.trim() && !hasLocation ? 'Informe um local para usar este contexto.' : '');
    $('latitude').setCustomValidity((lat || lon) && !hasLocation ? 'Informe um local para usar coordenadas.' : lat !== lon ? 'Informe latitude e longitude juntas.' : '');
    const hasSource = ['source-person', 'source-kind', 'source-note'].some(id => $(id).value.trim());
    $('action-type').setCustomValidity($('action-type').value && !hasSource
      ? 'Informe a fonte da ação nos campos da seção Acontecimento e local.' : '');
  }

  form.addEventListener('input', () => { toggle(); customValidation(); $('review').hidden = true; $('send').hidden = true; $('form-error').textContent = ''; });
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
      ['Local', $('existing-location').value ? $('existing-location').selectedOptions[0].textContent : $('location').value], ['Contexto do local', $('location-context').value],
      ['Coordenadas', $('latitude').value ? `${$('latitude').value}, ${$('longitude').value}` : ''],
      ['Fonte', [$('source-person').value, $('source-kind').value, $('source-note').value].filter(s => s.trim()).join(' · ')],
      ['Ação operacional', $('action-type').value || 'Nenhuma'],
      ['Horário da ação', $('action-occurred').value || 'Desconhecido'],
      ['Arquivos', files.length ? files.map(file => file.name).join(', ') : 'Nenhum']
    ];
    const title = document.createElement('strong'); title.textContent = 'Revise o preenchimento';
    const description = document.createElement('p'); description.textContent = 'Este cadastro ainda não foi enviado.';
    const list = document.createElement('dl');
    for (const [label, value] of items) if (value.trim()) {
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = value;
      list.append(dt, dd);
    }
    $('review').replaceChildren(title, description, list);
    $('review').hidden = false;
    $('send').hidden = false;
    $('form-error').textContent = '';
  });
  // Operadores são criados separadamente: o endpoint não possui idempotência.
  $('create-operator').addEventListener('click', async () => {
    if (operatorBusy) return;
    const name = $('operator-name').value.trim();
    if (!name || name.length > 100) { $('operator-status').textContent = 'Informe um nome declarado válido.'; return; }
    if (operatorUncertain && !window.confirm('O resultado da tentativa anterior é desconhecido e o operador pode ter sido criado. Criar novamente pode gerar outro operador. Continuar?')) return;
    operatorBusy = true; lockForm(true);
    $('operator-status').textContent = 'Criando operador…';
    try {
      const response = await fetch('/api/operators', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({declared_name:name})});
      if (!response.ok) {
        if (response.status >= 500) throw new Error('unknown');
        $('operator-status').textContent = `Não foi possível criar o operador (HTTP ${response.status}). Confira o nome.`;
        return;
      }
      const operator = await response.json();
      if (!operator.id || !operator.code) throw new Error('unknown');
      operatorUncertain = false;
      $('operator-id').value = operator.id;
      form.querySelector('input[name="operator-type"][value="existing"]').checked = true;
      toggle();
      $('operator-status').textContent = `Operador criado: ${operator.code}. Guarde o identificador ${operator.id} para reutilizá-lo.`;
      $('review').hidden = true; $('send').hidden = true;
    } catch (_) {
      operatorUncertain = true;
      $('operator-status').textContent = 'Resultado da criação desconhecido. O operador pode ter sido criado. Uma nova tentativa pode criar outro operador; se souber o identificador, selecione operador já cadastrado.';
    } finally { operatorBusy = false; lockForm(false); }
  });

  function payload() {
    const value = id => $(id).value.trim() || null;
    const person = {name: field('identity').value === 'known' ? value('name') : null,
      characteristics: field('identity').value === 'unknown' ? $('characteristics').value.split(',').map(s => s.trim()).filter(Boolean) : [],
      age: field('age-type').value === 'informed' ? {informed:Number($('age').value)} : {estimated_min:Number($('age-min').value), estimated_max:Number($('age-max').value)},
      description:value('description'), ethnicity:value('ethnicity')};
    const source = {supplied_by:value('source-person'), classification:value('source-kind'), note:value('source-note')};
    const locationId = value('existing-location');
    const location = !locationId && value('location') ? {description:value('location'), latitude:$('latitude').value === '' ? null : Number($('latitude').value), longitude:$('longitude').value === '' ? null : Number($('longitude').value)} : null;
    const actionType = value('action-type');
    const actionSource = Object.values(source).some(Boolean) ? source : null;
    const action = actionType ? {
      type: actionType,
      occurred_at: $('action-occurred').value ? new Date($('action-occurred').value).toISOString() : null,
      time_precision: $('action-occurred').value ? 'exact' : 'unknown',
      source: actionSource,
    } : null;
    const measure = id => {
      const min = value(id), max = value(id + '-max');
      return min === null && max === null ? null
        : {minimum:Number(min ?? max), maximum:Number(max ?? min)};
    };
    const glass = value('observed-glass');
    const traits = {
      sex:value('observed-sex'), gender:value('observed-gender'), hair:value('observed-hair'),
      eyes:value('observed-eyes'), glass:glass === null ? null : glass === 'yes',
      build:value('observed-build'), clothing:value('observed-clothing'),
      height_cm:measure('observed-height'), weight_kg:measure('observed-weight'),
    };
    return {operator_id:value('operator-id'), person, action, record:{content:`Tipo de relato: ${$('purpose').value}\n${$('content').value.trim()}`,
      occurred_at:$('occurred').value ? new Date($('occurred').value).toISOString() : null,
      time_precision:$('occurred').value ? $('precision').value : 'unknown', location, location_id:locationId,
      location_context:value('location-context'), traits:Object.values(traits).some(item=>item !== null) ? traits : null,
      source:actionSource}};
  }
  function lockForm(locked) {
    for (const element of form.querySelectorAll('input,select,textarea,button')) {
      if (!['retry','new-submission'].includes(element.id)) element.disabled = locked;
    }
    if (!locked) toggle();
  }
  function key() {
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  $('send').addEventListener('click', () => {
    if (pending || busy) return;
    customValidation();
    if (!form.reportValidity() || $('file-error').textContent) return;
    if (field('operator-type').value !== 'existing') {
      $('form-error').textContent = 'Crie o operador primeiro ou informe o identificador de um operador existente.';
      $('form-error').focus(); return;
    }
    pending = {key:key(), payload:JSON.stringify(payload()), files:[...files], uncertain:false};
    lockForm(true); $('send').hidden = true;
    transmit();
  });
  async function transmit() {
    if (!pending || busy) return;
    busy = true; $('retry').hidden = true;
    $('send-status').textContent = 'Enviando e aguardando confirmação do servidor…';
    try {
      const body = new FormData(); body.append('payload', pending.payload);
      for (const file of pending.files) body.append('attachments', file, file.name);
      const response = await fetch('/api/submissions', {method:'POST', headers:{'Idempotency-Key':pending.key}, body});
      if (!response.ok) {
        if (response.status === 409) {
          let detail;
          try { detail = await response.json(); } catch (_) { /* Resultado não confirmado. */ }
          if (detail?.detail?.code === 'submission_failed') {
            pending.uncertain = true;
            $('send-status').textContent = 'O servidor informou que este envio falhou e não foi concluído. Dados parciais podem ter sido registrados. O preenchimento e os arquivos permanecem preservados nesta página; não inicie outro cadastro sem verificar os dados existentes.';
            return;
          }
        }
        if (!pending.uncertain && [404,413,415,422].includes(response.status)) {
          pending = null; lockForm(false);
          $('send-status').textContent = `Envio recusado (HTTP ${response.status}). Confira operador, campos e arquivos; o preenchimento foi preservado.`;
          return;
        }
        throw new Error(`HTTP ${response.status}`);
      }
      const submission = await response.json();
      if (submission.status !== 'completed' || !submission.person_id) throw new Error('Resposta incompleta');
      const detailResponse = await fetch(`/api/people/${encodeURIComponent(submission.person_id)}`);
      if (!detailResponse.ok) throw new Error(`Consulta HTTP ${detailResponse.status}`);
      const detail = await detailResponse.json();
      if (!detail.person?.code || !detail.person?.reference) throw new Error('Resumo indisponível');
      const result = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = 'Cadastro confirmado';
      const reference = document.createElement('p'); reference.textContent = `Código: ${detail.person.code} — Referência: ${detail.person.reference}`;
      const summary = document.createElement('p'); summary.textContent = `Acontecimento registrado. Anexos confirmados: ${detail.attachments.length}. Identificador da pessoa: ${submission.person_id}.`;
      result.append(title, reference, summary); $('send-status').replaceChildren(result);
      pending = null; $('retry').hidden = true; $('new-submission').hidden = false;
    } catch (error) {
      pending.uncertain = true;
      $('send-status').textContent = `Resultado ainda não confirmado (${error.message}). O cadastro pode já existir. Tente novamente o mesmo envio; os dados e arquivos permanecem bloqueados para evitar duplicidade. Não feche ou atualize esta página enquanto o resultado estiver pendente.`;
      $('retry').hidden = false;
    } finally { busy = false; }
  }
  $('retry').addEventListener('click', transmit);
  $('new-submission').addEventListener('click', () => {
    form.reset(); files = []; renderFiles(); lockForm(false); toggle();
    $('operator-status').textContent = ''; $('send-status').textContent = ''; $('form-error').textContent = '';
    $('file-error').textContent = ''; $('review').hidden = true; $('send').hidden = true; $('new-submission').hidden = true;
    window.scrollTo(0,0);
  });
  async function loadLocationCatalog() {
    const select = $('existing-location');
    const status = $('location-directory-status');
    try {
      const response = await fetch('/api/locations');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const locations = await response.json();
      for (const location of locations.filter(item => item.is_catalog)) {
        select.append(new Option(`${location.description} · ${location.kind}`, location.id));
      }
      status.textContent = locations.some(item => item.is_catalog)
        ? 'Selecione um local cadastrado ou informe um local novo abaixo.'
        : 'Nenhum local reutilizável cadastrado. Informe um local novo abaixo.';
    } catch (error) {
      status.textContent = `Não foi possível carregar os locais cadastrados (${error.message}). Você ainda pode informar um local novo.`;
    }
  }
  $('existing-location').addEventListener('change', () => { toggle(); customValidation(); });
  window.addEventListener('beforeunload', event => { if (pending || operatorBusy) { event.preventDefault(); event.returnValue = ''; } });
  toggle();
  loadLocationCatalog();
})();
