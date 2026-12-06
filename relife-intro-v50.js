(() => {
  const content = {
    en: {
      title: 'How RELIFE works',
      summary: 'Connect person records, original reports, operational actions, sources, places, and review decisions without turning narrative into inferred facts.',
      workflow: 'From information to action',
      steps: [
        ['Register the person and report', 'A Record preserves the received account as evidence, with its source, reported time, and mentioned place.'],
        ['Record actions separately', 'Teams add explicit events such as a sighting, rescue, intake, care, transfer, discharge, or search closure, with source, participants, and place when known.'],
        ['Read derived situations', 'CARE, INTA, HOME, MISS, DISC, DECE, and UNID are projections of structured actions and identity fields. Narrative text is never used to infer a situation.'],
        ['Review without overwriting', 'A reviewer appends a sourced decision with a reason. The action and previous decisions remain available as history.'],
      ],
      team: 'Who does what',
      roles: [
        ['Registration team', 'Creates a person record and preserves reports with their provenance.'],
        ['Field teams', 'Record actions, participants, times, sources, and reusable locations.'],
        ['Reviewer', 'Confirms, contests, or retracts an action with a reason and a source.'],
        ['Search or care team', 'Records explicit starts, closures, transfers, and outcomes. Formal identification is a separate, sourced update.'],
      ],
      example: 'A traceable history',
      exampleText: 'A missing-person report remains a Record. A search team adds a MISSING_REPORTED Action; a reviewer confirms it with a reason and source; a later SEARCH_CLOSED Action links to the original action. Both events and the decision history remain queryable.',
      open: 'Open the dashboard',
      ontology: 'What the graph connects',
      ontologyText: 'The operational graph keeps reports, actions, and review decisions as distinct, linked facts.',
      pattern: ['Person', 'Action', 'Decision'],
      relationship: ['HAS_ACTION', 'HAS_DECISION'],
      columns: ['In the graph', 'Meaning'],
      terms: [
        ['Person', 'A persistent identity whose initial description and later identification history are preserved.'],
        ['Record', 'The original narrative report or evidence; it does not itself assert a structured action.'],
        ['Action', 'A sourced event with explicit time precision, recorder, performer, participants, and place links.'],
        ['Situation', 'A read-only projection of actions and identity fields; it is not guessed from free text.'],
        ['ActionDecision', 'An append-only review with status, reason, source, operator, and revision.'],
      ],
      base: 'New action and location nodes are additive. Existing Records are not converted into Actions, and no operational database is migrated without an isolated test.',
    },
    pt: {
      title: 'Como o RELIFE funciona',
      summary: 'Conecte cadastros, relatos originais, ações operacionais, fontes, locais e decisões sem transformar narrativa em fato inferido.',
      workflow: 'Da informação à ação',
      steps: [
        ['Cadastrar pessoa e relato', 'Um Record preserva o relato recebido como evidência, com fonte, horário informado e local mencionado.'],
        ['Registrar ações separadamente', 'As equipes incluem eventos explícitos, como avistamento, resgate, acolhimento, atendimento, transferência, alta ou encerramento da busca, com fonte, participantes e local quando conhecidos.'],
        ['Consultar situações derivadas', 'CARE, INTA, HOME, MISS, DISC, DECE e UNID são projeções de ações estruturadas e campos de identificação. O sistema nunca infere situação pelo texto do relato.'],
        ['Revisar sem sobrescrever', 'A pessoa revisora acrescenta uma decisão com justificativa e fonte. A ação e as decisões anteriores continuam no histórico.'],
      ],
      team: 'Quem faz o quê',
      roles: [
        ['Equipe de cadastro', 'Cria o cadastro da pessoa e preserva relatos com sua procedência.'],
        ['Equipes de campo', 'Registram ações, participantes, horários, fontes e locais reutilizáveis.'],
        ['Pessoa revisora', 'Confirma, contesta ou retrata uma ação, sempre com justificativa e fonte.'],
        ['Equipe de busca ou atendimento', 'Registra inícios, encerramentos, transferências e resultados explícitos. A identificação formal é uma atualização separada e documentada.'],
      ],
      example: 'Histórico rastreável',
      exampleText: 'O relato de desaparecimento continua sendo um Record. A equipe de busca cria uma ação MISSING_REPORTED; uma pessoa revisora a confirma com justificativa e fonte; depois, uma ação SEARCH_CLOSED aponta para a ação original. Eventos e decisões permanecem consultáveis.',
      open: 'Abrir o painel',
      ontology: 'O que o grafo conecta',
      ontologyText: 'O grafo operacional mantém relatos, ações e decisões como fatos distintos e relacionados.',
      pattern: ['Pessoa', 'Ação', 'Decisão'],
      relationship: ['HAS_ACTION', 'HAS_DECISION'],
      columns: ['No grafo', 'O que representa'],
      terms: [
        ['Person', 'Uma identidade persistente que preserva descrição inicial e histórico posterior de identificação.'],
        ['Record', 'O relato ou evidência original; por si só, não declara uma ação estruturada.'],
        ['Action', 'Um evento com fonte, precisão temporal, pessoa registradora, executora, participantes e vínculos de local explícitos.'],
        ['Situation', 'Uma projeção somente de leitura derivada de ações e campos de identidade; não é deduzida do texto livre.'],
        ['ActionDecision', 'Uma revisão append-only com estado, justificativa, fonte, operador e revisão.'],
      ],
      base: 'Novos nós de ação e local são aditivos. Relatos existentes não são convertidos em ações, e nenhuma base operacional é migrada sem teste isolado.',
    },
  };

  window.renderRelifeIntro = language => {
    const t = content[language];
    const languageLabel = language === 'pt' ? 'Idioma da introdução' : 'Introduction language';
    return `<article class="intro-page" lang="${language === 'pt' ? 'pt-BR' : 'en'}" aria-labelledby="intro-title">
      <header class="intro-banner">
        <div><h1 id="intro-title" tabindex="-1">${t.title}</h1><p>${t.summary}</p></div>
        <div class="intro-language" role="group" aria-label="${languageLabel}">
          <button type="button" data-intro-language="en" lang="en" aria-pressed="${language === 'en'}">English</button>
          <button type="button" data-intro-language="pt" lang="pt-BR" aria-pressed="${language === 'pt'}">Português</button>
        </div>
      </header>
      <div class="intro-grid">
        <section class="intro-panel">
          <h2>${t.workflow}</h2>
          <ol class="intro-flow">${t.steps.map(([title, description]) =>
            `<li><h3>${title}</h3><p>${description}</p></li>`).join('')}</ol>
        </section>
        <section class="intro-panel">
          <h2>${t.team}</h2>
          <dl class="intro-roles">${t.roles.map(([title, description]) =>
            `<div><dt>${title}</dt><dd>${description}</dd></div>`).join('')}</dl>
        </section>
      </div>
      <section class="intro-example">
        <div><h2>${t.example}</h2><p>${t.exampleText}</p></div>
        <a class="intro-example-link" href="#painel">${t.open}</a>
      </section>
      <section class="intro-panel intro-ontology">
        <h2>${t.ontology}</h2>
        <p>${t.ontologyText}</p>
        <div class="intro-pattern" role="group" aria-label="${t.ontology}">
          <span>${t.pattern[0]}</span><small>${t.relationship[0]} <span aria-hidden="true">→</span></small>
          <span>${t.pattern[1]}</span><small><span aria-hidden="true">←</span> ${t.relationship[1]}</small><span>${t.pattern[2]}</span>
        </div>
        <table>
          <thead><tr>${t.columns.map(column=>`<th scope="col">${column}</th>`).join('')}</tr></thead>
          <tbody>${t.terms.map(([title, description]) =>
            `<tr><th scope="row"><code>${title}</code></th><td>${description}</td></tr>`).join('')}</tbody>
        </table>
        <p class="intro-schema-note">${t.base}</p>
      </section>
    </article>`;
  };
})();
