(() => {
  // How it works, v60: linha do tempo em 5 passos (até a identificação), textos curtos e o caso RL-1055 em destaque.
  const glyphs = {
    register: '<circle cx="10" cy="8" r="3.2"/><path d="M4 19c.6-3 2.7-4.6 6-4.6 1.3 0 2.4.2 3.3.7M18 14v6M15 17h6"/>',
    action: '<path d="M3 12h4l2.5-6 5 12 2.5-6h4"/>',
    match: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5M8 10.5h5M10.5 8v5"/>',
    identify: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5.5 16.2c.5-1.6 1.6-2.4 3-2.4s2.5.8 3 2.4M14 10h4M14 13.5h3"/>',
    review: '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6l-7-3Z"/><path d="m8.8 12 2.2 2.2 4.3-4.4"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>'
  };
  const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name]}</svg>`;

  const content = {
    en: {
      title: 'How RELIFE works',
      summary: 'Reports, actions and reviews stay separate and linked, so every fact keeps its source.',
      workflow: 'From report to identification',
      steps: [
        ['register', 'Register', 'Create the person and keep the report exactly as received, with its source.'],
        ['action', 'Record actions', 'Teams log explicit events: sighting, rescue, care, transfer, discharge.'],
        ['match', 'Find matches', 'Search by name, age, features and place; Conform cross-checks clues and suggests candidates.'],
        ['review', 'Review', 'A reviewer confirms or contests with a reason. History is never overwritten.'],
        ['identify', 'Identify & close', 'The identification updates the same record, the search is closed and the last known location stays visible.']
      ],
      codesLabel: 'Situations update automatically from actions',
      codes: [['CARE', 'in care'], ['INTA', 'in intake'], ['HOME', 'homeless'], ['MISS', 'missing'], ['DISC', 'discharged'], ['DECE', 'deceased'], ['UNID', 'unidentified']],
      caseEyebrow: 'SEE IT IN A CASE · CONFORM EXERCISE',
      caseTitle: 'RL-1055: Eduardo Martins, 52, reported missing',
      caseText: 'His workplace reported him missing. Two unidentified people found in the field could be him. An evacuation manifest and a bus pass support NI-056; NI-055 carries the same tool pouch, but the serial number conflicts, so Conform blocks that lead and asks to check the original source.',
      caseFacts: [['Supported', 'NI-056 · arrived at a shelter, 48–56 years'], ['Blocked', 'NI-055 · serial number conflict']],
      open: 'Open case RL-1055',
      team: 'Who does what',
      roles: [
        ['Registration', 'Creates people and keeps reports with their origin.'],
        ['Field teams', 'Record actions, participants, times and places.'],
        ['Reviewer', 'Confirms, contests or retracts an action.'],
        ['Search & care', 'Record starts, closures, transfers and outcomes.']
      ]
    },
    pt: {
      title: 'Como o RELIFE funciona',
      summary: 'Relatos, ações e revisões ficam separados e conectados, e cada fato mantém sua fonte.',
      workflow: 'Do relato à identificação',
      steps: [
        ['register', 'Cadastrar', 'Crie a pessoa e guarde o relato exatamente como chegou, com a fonte.'],
        ['action', 'Registrar ações', 'As equipes lançam eventos explícitos: avistamento, resgate, atendimento, transferência, alta.'],
        ['match', 'Buscar candidatos', 'Busca por nome, idade, características e local; o Conform cruza as pistas e sugere candidatos.'],
        ['review', 'Revisar', 'A pessoa revisora confirma ou contesta com justificativa. O histórico nunca é sobrescrito.'],
        ['identify', 'Identificar e encerrar', 'A identificação atualiza o mesmo cadastro, a busca é encerrada e a última localização conhecida fica visível.']
      ],
      codesLabel: 'Situações atualizadas automaticamente pelas ações',
      codes: [['CARE', 'em atendimento'], ['INTA', 'em acolhimento'], ['HOME', 'desabrigada'], ['MISS', 'desaparecida'], ['DISC', 'alta'], ['DECE', 'óbito'], ['UNID', 'não identificada']],
      caseEyebrow: 'VEJA EM UM CASO · EXERCÍCIO DO CONFORM',
      caseTitle: 'RL-1055: Eduardo Martins, 52 anos, desaparecido',
      caseText: 'O local de trabalho informou o desaparecimento. Duas pessoas não identificadas encontradas em campo podem ser ele. A lista de evacuação e um passe de ônibus sustentam a NI-056; a NI-055 tem a mesma bolsa de ferramentas, mas o número de série diverge, então o Conform bloqueia essa hipótese e pede para conferir a fonte original.',
      caseFacts: [['Sustentada', 'NI-056 · chegou a um abrigo, 48–56 anos'], ['Bloqueada', 'NI-055 · número de série divergente']],
      open: 'Abrir caso RL-1055',
      team: 'Quem faz o quê',
      roles: [
        ['Cadastro', 'Cria pessoas e guarda relatos com a origem.'],
        ['Equipes de campo', 'Registram ações, participantes, horários e locais.'],
        ['Revisão', 'Confirma, contesta ou retrata uma ação.'],
        ['Busca e atendimento', 'Registram inícios, encerramentos, transferências e resultados.']
      ]
    }
  };

  window.renderRelifeIntro = language => {
    const t = content[language];
    const languageLabel = language === 'pt' ? 'Idioma da introdução' : 'Introduction language';
    return `<article class="intro-page intro-v59 intro-v60" lang="${language === 'pt' ? 'pt-BR' : 'en'}" aria-labelledby="intro-title">
      <header class="intro-banner">
        <div><h1 id="intro-title" tabindex="-1">${t.title}</h1><p>${t.summary}</p></div>
        <div class="intro-language" role="group" aria-label="${languageLabel}">
          <button type="button" data-intro-language="en" lang="en" aria-pressed="${language === 'en'}">English</button>
          <button type="button" data-intro-language="pt" lang="pt-BR" aria-pressed="${language === 'pt'}">Português</button>
        </div>
      </header>
      <section class="intro-timeline-wrap" aria-labelledby="intro-workflow">
        <h2 id="intro-workflow">${t.workflow}</h2>
        <ol class="intro-timeline">${t.steps.map(([glyph, title, text], index) => `
          <li class="intro-step intro-step--${glyph}">
            <span class="intro-step-icon">${svg(glyph)}<b>${index + 1}</b></span>
            <h3>${title}</h3><p>${text}</p>
          </li>`).join('')}</ol>
        <div class="intro-codes" role="list" aria-label="${t.codesLabel}"><span class="intro-codes-label">${t.codesLabel}</span>${t.codes.map(([code, label]) =>
          `<span role="listitem"><b>${code}</b> ${label}</span>`).join('')}</div>
      </section>
      <section class="intro-case" aria-labelledby="intro-case-title">
        <div class="intro-case-copy">
          <span class="intro-case-eyebrow">${t.caseEyebrow}</span>
          <h2 id="intro-case-title">${t.caseTitle}</h2>
          <p>${t.caseText}</p>
          <ul class="intro-case-facts">${t.caseFacts.map(([state, text], index) =>
            `<li class="${index ? 'is-blocked' : 'is-supported'}"><b>${state}</b>${text}</li>`).join('')}</ul>
        </div>
        <a class="intro-case-link" href="#conform?case=RL-1055">${t.open}${svg('arrow')}</a>
      </section>
      <section class="intro-team" aria-labelledby="intro-team-title">
        <h2 id="intro-team-title">${t.team}</h2>
        <dl class="intro-team-grid">${t.roles.map(([title, text]) => `<div><dt>${title}</dt><dd>${text}</dd></div>`).join('')}</dl>
      </section>
    </article>`;
  };
})();
