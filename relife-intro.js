(() => {
  const content = {
    en: {
      title: 'How RELIFE works',
      summary: 'Follow a missing-person report from intake to a documented decision. Each team contributes a separate part of the picture.',
      workflow: 'From report to decision',
      steps: [
        ['Open the case', 'Intake records who is missing, who reported it, and when and where the person was last seen.'],
        ['Log observations', 'Field teams report sightings, rescue, shelter intake, or care. They record the time, place, source, and details they observed.'],
        ['Compare in Conform', 'The graph finds signals shared by a case and a field record. Conform brings the leads together with their supporting signals and conflicts.'],
        ['Review and follow up', 'The reviewer checks the original sources, records a reason, and chooses whether to keep the lead under review, dismiss it, or refer it to the appropriate team.'],
      ],
      team: 'Who does what',
      roles: [
        ['Intake', 'Receives reports from relatives and other sources and opens a missing-person case.'],
        ['Field teams', 'Rescue, shelter, and care teams log observations from their own sites.'],
        ['Reviewer', 'Compares leads, checks conflicting evidence, and records the review decision.'],
        ['Search or forensic team', 'Receives referrals for follow-up. Formal identification belongs to the responsible authority.'],
      ],
      example: 'Follow one case',
      exampleText: 'In RL-1055, a bus pass and an evacuation manifest support NI-056. Another record, NI-055, mentions the same tool pouch but has a conflicting serial number. Conform blocks its referral and suggests checking the original source.',
      open: 'Open case RL-1055',
      ontology: 'What the graph connects',
      ontologyText: 'The ontology describes what each piece of information represents and how it connects to the others.',
      pattern: ['Missing-person case', 'Shared signal', 'Field record'],
      relationship: ['reports', 'observes'],
      columns: ['In the graph', 'Meaning'],
      terms: [
        ['Case', 'The missing-person report that opens a search.'],
        ['Record', 'A separate observation from the field, such as an intake, a sighting, or a forensic referral.'],
        ['Evidence', 'A signal recorded by a source, such as an object, a route, or a discrepancy. Shared signals create leads for review.'],
        ['Place', 'A location linked to a last sighting or a field record. Reported transfers connect two places.'],
        ['REVIEWED', 'A link from the case to a candidate record that stores the decision, reason, and time.'],
      ],
      base: 'The operational database also tracks people, contributors, and their reports. The Conform exercise uses a separate analysis graph built from the same synthetic scenario.',
    },
    pt: {
      title: 'Como o RELIFE funciona',
      summary: 'Acompanhe um relato de desaparecimento da abertura do caso até a decisão registrada. Cada equipe contribui com uma parte das informações.',
      workflow: 'Do relato à decisão',
      steps: [
        ['Abrir o caso', 'A equipe de registro anota quem desapareceu, quem informou e quando e onde a pessoa foi vista pela última vez.'],
        ['Registrar observações', 'As equipes de campo registram avistamentos, resgates, acolhimentos e atendimentos, com horário, local, fonte e detalhes observados.'],
        ['Comparar no Conform', 'O grafo encontra pistas em comum entre um caso e um registro de campo. O Conform reúne as hipóteses e mostra os indícios a favor e as divergências.'],
        ['Revisar e dar seguimento', 'O revisor consulta as fontes originais, registra a justificativa e decide se mantém a hipótese em análise, se a descarta ou se encaminha à equipe responsável.'],
      ],
      team: 'Quem faz o quê',
      roles: [
        ['Equipe de registro', 'Recebe informações de familiares e outras fontes e abre o caso de desaparecimento.'],
        ['Equipes de campo', 'As equipes de resgate, abrigo e atendimento registram o que observam em seus próprios locais.'],
        ['Revisor', 'Compara hipóteses, confere divergências e registra a decisão.'],
        ['Equipe de busca ou perícia', 'Recebe os encaminhamentos para dar seguimento. A identificação formal cabe à autoridade responsável.'],
      ],
      example: 'Acompanhe um caso',
      exampleText: 'No RL-1055, um passe de ônibus e a lista de evacuação sustentam a hipótese NI-056. Outro registro, NI-055, menciona a mesma bolsa de ferramentas, mas o número de série diverge. O Conform bloqueia esse encaminhamento e sugere conferir a fonte original.',
      open: 'Abrir caso RL-1055',
      ontology: 'O que o grafo conecta',
      ontologyText: 'A ontologia define o que cada informação representa e como ela se relaciona com as demais.',
      pattern: ['Caso de desaparecimento', 'Pista compartilhada', 'Registro de campo'],
      relationship: ['relata', 'observa'],
      columns: ['No grafo', 'O que representa'],
      terms: [
        ['Case', 'O relato de desaparecimento que abre uma busca.'],
        ['Record', 'Uma observação de campo, como um acolhimento, avistamento ou encaminhamento pericial.'],
        ['Evidence', 'Uma pista registrada por uma fonte, como um objeto, um trajeto ou uma divergência. Pistas em comum geram hipóteses para revisão.'],
        ['Place', 'O local ligado ao último avistamento ou ao registro de campo. Uma transferência relatada conecta dois locais.'],
        ['REVIEWED', 'O vínculo do caso com um registro avaliado, com decisão, justificativa e horário.'],
      ],
      base: 'A base operacional também registra pessoas, colaboradores e seus relatos. O Conform usa um grafo de análise próprio, construído a partir do mesmo cenário fictício.',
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
        <a class="intro-example-link" href="#conform?case=RL-1055">${t.open}</a>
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
