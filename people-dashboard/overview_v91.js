(() => {
  'use strict';

  const groups = [
    ['In Care', '#6f48a4', [78, 86, 80, 111, 100, 127, 118, 152, 145, 182], 'Ana Silva|Bruno Costa|Carla Mendes'],
    ['In Shelter', '#246eac', [42, 61, 54, 44, 65, 59, 75, 64, 88, 96], 'Fernando Lima|Giovana Alves|Henrique Rocha'],
    ['Displaced', '#2d793c', [35, 51, 45, 58, 47, 56, 71, 52, 68, 74], 'Lucas Ferreira|Mariana Souza|Paulo Araújo'],
    ['Unidentified', '#86620f', [13, 16, 15, 22, 19, 26, 23, 33, 30, 38], ''],
    ['Discharged', '#087975', [6, 11, 14, 23, 30, 35, 41, 48, 55, 62], 'Vitor Nunes|Beatriz Castro|Cláudio Reis'],
    ['Deceased', '#ad3135', [0, 1, 1, 3, 4, 4, 6, 7, 8, 9], 'Joana Moraes|André Peixoto|Maria Gomes'],
    ['Missing', '#a04978', [18, 25, 32, 30, 41, 37, 34, 29, 38, 26], 'Miguel Barbosa|Nicole Cardoso|Rafael Mendes'],
  ];
  const firstNames = ['Adriana', 'Caio', 'Elisa', 'Felipe', 'Inês', 'Júlio', 'Lúcia', 'Marcos', 'Sofia', 'Tiago', 'Valéria'];
  const surnames = ['Almeida', 'Barros', 'Campos', 'Dias', 'Freitas', 'Matos', 'Moreira', 'Pinto', 'Ramos', 'Santos', 'Teixeira', 'Vieira'];
  const facilities = [
    {name: 'Central Hospital', color: '#305b7c', care: 93, beds: [72, 100], exits: [15, 6, 1],
      alerts: ['Supplies needed', 'Person in critical condition', 'Transport needed'],
      operators: [['Ana Lima', 'Physician'], ['João Silva', 'Nurse'], ['Carla Souza', 'Volunteer'], ['Pedro Alves', 'Firefighter']]},
    {name: 'Tent B2', color: '#6f48a4', care: 47, beds: [40, 60], exits: [7, 3, 1],
      alerts: ['Approaching capacity'],
      operators: [['Marina Costa', 'Nurse'], ['Rafael Pinto', 'Technician'], ['Larissa Melo', 'Volunteer']]},
    {name: 'Ipê Azul Shelter', color: '#246eac', care: 28, beds: [25, 40], exits: [5, 2, 1],
      alerts: ['Drinking water needed', 'Additional staff needed'],
      operators: [['Gustavo Lima', 'Coordinator'], ['Fernanda Reis', 'Nurse'], ['Bruno Martins', 'Volunteer']]},
    {name: 'Girassol Health Post', color: '#087975', care: 14, beds: [12, 20], exits: [3, 1, 0],
      alerts: ['Medical supplies needed'],
      operators: [['Patrícia Alves', 'Physician'], ['Daniel Rocha', 'Nurse']]},
  ];
  const period = Array.from({length: 10}, (_, index) => String(index + 10) + '/01');
  const shortDate = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC'});
  const dateTime = new Intl.DateTimeFormat('en-GB', {dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC'});
  const digits = value => String(value).padStart(3, '0');
  const total = series => series.at(-1);
  const names = groups.map(([label, color, series, examples], group) =>
    Array.from({length: total(series)}, (_, index) => {
      const order = index + 1 + groups.slice(0, group).reduce((sum, entry) => sum + total(entry[2]), 0);
      const careSite = facilities.findIndex((_, site) =>
        index < facilities.slice(0, site + 1).reduce((sum, point) => sum + point.care, 0));
      const age = 8 + (order * 11) % 79;
      const updated = Date.UTC(2026, 0, 19, 18, 0) - index * 13 * 60000;
      return {
        label, age: group === 3 ? `${Math.floor(age / 5) * 5}–${Math.floor(age / 5) * 5 + 4} yrs (est.)` : `${age} yrs`,
        date: shortDate.format(updated),
        code: 'DEMOP-' + digits(order),
        name: group === 3 ? 'NI_PERSON_' + digits(index + 1) :
          examples.split('|')[index] ?? firstNames[(order + group) % firstNames.length] + ' ' + surnames[Math.floor(order / firstNames.length) % surnames.length],
        location: group === 0 ? facilities[careSite].name :
          group === 1 ? facilities[2].name : group === 2 || group === 6 ? 'Unknown' : facilities[index % facilities.length].name,
        updated: dateTime.format(updated),
      };
    }));
  const people = names.flat();
  const stats = [
    ['People Assisted', people],
    ['Service Encounters', names[0], 'One care encounter per person in this demo.'],
    ['People Discharged', names[4]],
    ['Fatalities', names[5]],
    ['Missing Persons', names[6]],
    ['People Located', names[1].slice(0, 12), 'Located people who are currently in shelter.'],
    ['Displaced Persons', names[2]],
    ['People in Shelters', names[1]],
  ];

  function rowContext(person) {
    if (person.label === 'Unidentified') return '';
    if (person.location !== 'Unknown' && !['Discharged', 'Deceased'].includes(person.label)) return person.location;
    return 'Updated ' + person.date;
  }

  function rowList(records, showContext = false) {
    return `<ul class="overview-rows">${records.map(person => `<li><button type="button" data-person="${person.code}">
      <span>${person.name}</span><small>${person.age}</small>
      ${showContext && rowContext(person) ? `<span class="overview-row-context">${rowContext(person)}</span>` : ''}</button></li>`).join('')}</ul>`;
  }

  function renderGroup(index) {
    const [label, color] = groups[index];
    const records = names[index];
    return `<article class="overview-card overview-people" style="--overview-accent:${color}">
      <header><h3>${label}</h3><strong>${records.length}</strong></header>
      ${rowList(records.slice(0, 10), true)}
      ${records.length > 10 ? `<button type="button" class="overview-link" data-group="${index}" aria-label="View all — ${label}">View all</button>` : ''}
    </article>`;
  }

  function section(label, count, body) {
    return `<details open><summary><span>${label}</span>${count == null ? '' : `<strong>${count}</strong>`}</summary>
      <div class="overview-point-body">${body}</div></details>`;
  }

  function pointCard(point) {
    const exits = point.exits.reduce((sum, number) => sum + number, 0);
    return `<article class="overview-card overview-point" style="--overview-accent:${point.color}">
      <header><h3><svg class="overview-location-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>${point.name}</h3></header>
      ${section('Care / Beds', null, `<div class="overview-capacity">
        <div><b>${point.care}</b><small>In care</small></div>
        <div><b>${point.beds.join(' / ')}</b><small>Occupied / total beds</small></div></div>`)}
      ${section('Departures', exits, `<dl class="overview-exits">${['Discharges', 'Transfers', 'Deaths'].map((label, index) =>
        `<div><dt>${label}</dt><dd>${point.exits[index]}</dd></div>`).join('')}</dl>`)}
      ${section('Alerts', point.alerts.length, `<ul class="overview-alerts">${point.alerts.map(alert =>
        `<li><span aria-hidden="true">⚠</span> ${alert}</li>`).join('')}</ul>`)}
      ${section('Operators', point.operators.length, `<ul class="overview-operators">${point.operators.map(([name, role]) =>
        `<li><span class="overview-avatar" aria-hidden="true">${name.split(' ').map(part => part[0]).join('')}</span>
            <span><b>${name}</b><small>${role}</small></span></li>`).join('')}</ul>`)}
    </article>`;
  }

  function drawChart(canvas) {
    const {width, height} = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx || !width || !height) return;
    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    ctx.scale(pixelRatio, pixelRatio);
    const left = 36, right = width - 15, top = 10, bottom = height - 25;
    const maximum = 200;
    const x = index => left + index * (right - left) / (period.length - 1);
    const y = value => bottom - value * (bottom - top) / maximum;
    ctx.font = '12.333px system-ui';
    ctx.fillStyle = '#405a69';
    ctx.strokeStyle = '#dce5eb';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let value = 0; value <= maximum; value += 40) {
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillText(value, left - 6, y(value));
    }
    ctx.textAlign = 'center';
    period.forEach((date, index) => {
      if (width > 550 || index % 2 === 0 || index === period.length - 1 && width >= 380) {
        ctx.fillText(date, x(index), bottom + 14);
      }
    });
    for (const [, color, series] of groups) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      series.forEach((value, index) => {
        if (index === 0) ctx.moveTo(x(index), y(value));
        else ctx.lineTo(x(index), y(value));
      });
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x(series.length - 1), y(total(series)), 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function mount(root) {
    root.innerHTML = `<section class="overview-demo" aria-labelledby="overview-title">
      <header class="overview-heading"><h1 id="overview-title">Dashboard</h1><span>Simulated data</span></header>
      <section aria-labelledby="overview-points-title"><h2 id="overview-points-title">Care facilities</h2>
        <div class="overview-grid overview-grid-four">${facilities.map(pointCard).join('')}</div>
      </section>
      <div class="overview-top">
        <section class="dashboard-stats overview-card" aria-label="Demo statistics"><table>
          <thead><tr><th scope="col">STATS</th><th scope="col" aria-label="Total">#</th></tr></thead>
          <tbody>${stats.map(([label, records], index) => `<tr><th scope="row"><button type="button" data-stat="${index}">${label}</button></th>
            <td><button type="button" data-stat="${index}" aria-label="${label}: ${records.length}">${records.length}</button></td></tr>`).join('')}</tbody>
        </table></section>
        <section class="overview-card overview-chart" aria-labelledby="overview-chart-title">
          <h2 id="overview-chart-title">People by status over time</h2>
          <ul class="overview-legend">${groups.map(([label, color]) => `<li><span aria-hidden="true" style="background:${color}"></span>${label}</li>`).join('')}</ul>
          <p class="overview-axis">Number of people</p>
          <canvas role="img" aria-label="Seven series from January 10 to 19. Values are available in the following table."></canvas>
          <p class="overview-axis overview-time">Time · January</p>
          <details class="overview-chart-data"><summary>View chart data</summary>
            <div class="overview-table" tabindex="0" role="region" aria-label="Time series data">
              <table><thead><tr><th scope="col">Status</th>${period.map(day => `<th scope="col">${day}</th>`).join('')}</tr></thead>
              <tbody>${groups.map(([label, , values]) => `<tr><th scope="row">${label}</th>${values.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table>
            </div>
          </details>
        </section>
      </div>
      <section aria-labelledby="overview-people-title"><h2 id="overview-people-title">People by status</h2>
        <div class="overview-grid overview-grid-four">${[0, 1, 2, 3].map(renderGroup).join('')}</div>
        <div class="overview-grid overview-grid-three">${[4, 5, 6].map(renderGroup).join('')}</div>
      </section>
      <dialog class="overview-dialog" aria-labelledby="overview-dialog-title"></dialog>
    </section>`;

    const canvas = root.querySelector('canvas');
    const observer = new ResizeObserver(() => drawChart(canvas));
    observer.observe(canvas);
    const dialog = root.querySelector('dialog');
    let opener, currentList, selectedFromList;
    function renderDialog(title, body) {
      dialog.innerHTML = `<header><h2 id="overview-dialog-title">${title}</h2><button type="button" data-close autofocus>Close</button></header>${body}`;
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('[autofocus]').focus();
    }
    function showList() {
      const [title, records, description = ''] = currentList;
      renderDialog(title, `<p>Simulated data · ${records.length} people</p>${description ? `<p>${description}</p>` : ''}${rowList(records)}`);
      dialog.querySelector(`[data-person="${selectedFromList}"]`)?.focus();
    }
    function onClick(event) {
      const button = event.target.closest('button');
      if (event.target === dialog || button?.hasAttribute('data-close')) dialog.close();
      else if (button?.hasAttribute('data-back')) showList();
      else if (button?.dataset.person) {
        const person = people.find(item => item.code === button.dataset.person);
        if (dialog.open) selectedFromList = person.code;
        else opener = button;
        renderDialog(person.name, `<p>Simulated record</p><dl class="overview-record">
          <dt>Age</dt><dd>${person.age}</dd><dt>Reference</dt><dd>${person.code}</dd><dt>Status</dt><dd>${person.label}</dd>
          <dt>Last reported location</dt><dd>${person.location}</dd><dt>Last update</dt><dd>${person.updated}</dd>
          <dt>Source</dt><dd>Relife demo exercise</dd></dl>
          ${currentList ? '<button type="button" data-back>Back to list</button>' : ''}`);
      } else if (button?.hasAttribute('data-stat') || button?.hasAttribute('data-group')) {
        opener = button;
        const {stat, group} = button.dataset;
        currentList = stat !== undefined ? stats[Number(stat)] : [groups[Number(group)][0], names[Number(group)]];
        showList();
      }
    }
    function onClose() {
      opener?.focus();
      opener = currentList = selectedFromList = undefined;
    }
    root.addEventListener('click', onClick);
    dialog.addEventListener('close', onClose);
    return () => {
      observer.disconnect();
      if (dialog.open) dialog.close();
      root.removeEventListener('click', onClick);
      dialog.removeEventListener('close', onClose);
    };
  }

  window.RelifeDashboardDemo = {mount};
})();
