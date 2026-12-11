import {Graph,NodeEvent} from '@antv/g6';
import {cases,records,sites,signals,links,getItem,visuals,candidateQuery,nextCheck,demoRequest,schoolCaseId,loadError} from './scenario_v87.js';
import {drawMap} from './map.js';
import {icon,escape as esc,initials,nav,tone,graphModel} from './views_v76.js';

const root=document.querySelector('#app');
const params=new URLSearchParams(location.search);
const embedded=params.get('embed')==='1';
if (loadError) {
  root.textContent = loadError.message;
  throw loadError;
}
const initialCase=cases.find(item=>item.id===params.get('case')) ?? cases.find(item=>item.id===schoolCaseId)
  ?? cases.find(item=>item.id==='RL-1062') ?? cases[0];
document.body.classList.toggle('embedded',embedded);
const dialog=document.querySelector('#dialog');
const dialogContent=document.querySelector('#dialog-content');
const toast=document.querySelector('#toast');
const storageKey='relife-conform-v22-reviews';

async function restoreHistory() {
  const original = localStorage.getItem(storageKey);
  let saved;
  try { saved = JSON.parse(original ?? '[]'); }
  catch { return demoRequest('/reviews'); }
  if (!Array.isArray(saved) || !saved.length) return demoRequest('/reviews');

  const pending = [];
  let audit;
  for (let offset = 0; offset < saved.length; offset += 100) {
    const batch = saved.slice(offset, offset + 100);
    const result = await demoRequest('/reviews', batch);
    audit = result.audit;
    for (const index of result.pending) pending.push(batch[index]);
  }
  if (localStorage.getItem(storageKey) === original) {
    try {
      if (pending.length) localStorage.setItem(storageKey, JSON.stringify(pending));
      else localStorage.removeItem(storageKey);
    } catch { /* A later load can safely retry the import. */ }
  }
  if (pending.length) notify('Some browser reviews are pending because they could not be matched to the current exercise.');
  return audit;
}
const state={view:embedded?'conform':'overview',caseId:initialCase.id,candidateId:null,candidates:[],audit:[],routes:[],site:initialCase.site,filter:'all',autoMode:true,matchFilters:{status:'all',characteristics:'all',age:'all'},ready:false,error:'',loading:true,mobile:false};
let graph,graphResize,map,sequence=0,toastTimer;
const badge=(label,style='neutral')=>`<span class="badge ${style}">${esc(label)}</span>`;
const button=(label,action,glyph,style='')=>`<button class="button ${style}" data-action="${action}">${glyph?icon(glyph,17):''}${label}</button>`;
const dot=(color,label)=>`<span class="legend-item"><i style="--dot:${color}"></i>${label}</span>`;
const selected=()=>getItem(state.caseId);
const lastDecision=(caseId,recordId)=>state.audit.find(r=>r.caseId===caseId&&r.recordId===recordId);
const visibleCases=()=>cases.filter(c=>state.filter==='all'||(state.filter==='reviewed')===state.audit.some(a=>a.caseId===c.id));
const currentCandidate=()=>state.candidates.find(c=>c.id===state.candidateId);
const ageRange=value=>{
  const ages=String(value??'').match(/\d+/g)?.map(Number);
  return ages?.length?{min:ages[0],max:ages[1]??ages[0]}:null;
};
function visibleCandidates() {
  const caseAge=ageRange(selected().age);
  return state.candidates.filter(candidate=>{
    const record=getItem(candidate.id);
    const status=state.matchFilters.status;
    if(status==='conflict'&&!candidate.blocked) return false;
    if(status==='forensic'&&candidate.kind!=='Forensic') return false;
    if(status==='search'&&(candidate.blocked||candidate.kind==='Forensic')) return false;
    if(state.matchFilters.characteristics!=='all'&&!candidate.evidence.some(e=>e.type===state.matchFilters.characteristics)) return false;
    const ageFilter=state.matchFilters.age;
    if(ageFilter!=='all') {
      const recordAge=ageRange(record.age);
      if(ageFilter==='unknown') {if(recordAge) return false;}
      else if(!caseAge||!recordAge) return false;
      else {
        const overlaps=recordAge.min<=caseAge.max&&caseAge.min<=recordAge.max;
        if(ageFilter==='compatible'&&!overlaps||ageFilter==='different'&&overlaps) return false;
      }
    }
    return true;
  });
}
function askAI() {
  if (!embedded || window.parent===window || !state.ready || state.loading || state.error) return;
  const matches=visibleCandidates();
  const recordDetails=candidate=>({ ...candidate, record:getItem(candidate.id),
    site:getItem(getItem(candidate.id)?.site) ?? null,
    reviews:state.audit.filter(entry=>entry.caseId===state.caseId&&entry.recordId===candidate.id),
    nextCheck:nextCheck(candidate) });
  const active=currentCandidate();
  const snapshot={type:'matchSearch',source:'Synthetic Match exercise / local Relate',synthetic:true,
    capturedAt:new Date().toISOString(),case:selected(),caseSite:getItem(selected().site) ?? null,
    reportedEvidence:links.filter(([id,,relation])=>id===state.caseId&&relation==='REPORTS').map(([,id])=>getItem(id)),
    filters:{...state.matchFilters},autoModePreview:state.autoMode,
    query:{cypher:candidateQuery,parameters:{case_id:state.caseId,dataset:'conform-v59'}},
    counts:{shown:matches.length,total:state.candidates.length},
    candidates:matches.map(recordDetails),selectedCandidate:active?recordDetails(active):null,
    limitations:['Synthetic records; images are not sent or interpreted. Auto Mode is a preview.']};
  if (JSON.stringify(snapshot).length>150000) {notify('Match search is too large to attach completely.');return;}
  window.parent.postMessage({type:'relife.match.askAI',payload:snapshot},window.location.origin);
}
const dateTime=time=>new Intl.DateTimeFormat((globalThis.RelifeI18n?.locale||'pt-BR'),{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(time));

function sidebar() {
  return `<aside class="sidebar ${state.mobile?'show':''}">
  <a href="#overview" class="brand" aria-label="RELIFE, return to dashboard"><span class="brand-mark" aria-hidden="true"></span><span>RELIFE<small>connect to find</small></span></a>
  <div class="nav-label">OPERATIONS CENTER</div>
  <nav aria-label="Main navigation">${nav.map(([id,glyph,label])=>`<a href="#${id}" ${state.view===id?'aria-current="page"':''}>${icon(glyph,19)}<span>${label}</span>${id==='conform'?'<span class="nav-tag">DEMO</span>':''}</a>`).join('')}</nav>
  <div class="sidebar-bottom"><button class="help" data-action="help">${icon('circle-help',19)} About Relife</button>
  <div class="runtime"><span class="runtime-icon">${icon('database',17)}</span><div><strong>Relate by Neo4j</strong><small><i class="${state.ready?'online':''}"></i>${state.error?'Engine unavailable':state.ready?'Local engine online':'Starting engine'}</small></div></div>
  </div></aside>`;
}
function header() {
  return `<header class="topbar">
  <div class="breadcrumbs"><button class="icon-button mobile-toggle" data-action="menu" aria-label="Open menu">${icon('menu')}</button><span>Operations center</span>${icon('chevron-right',14)}<strong>${nav.find(n=>n[0]===state.view)[2]}</strong></div>
  <div class="top-controls"><button data-action="help" class="demo-badge"><i></i> Simulated incident</button><span class="operator" title="Demo operator">OP</span></div></header>`;
}
function intro() {
  return `<div class="overview-intro"><div><div class="eyebrow"><i></i> DISASTER RESPONSE</div><h1>Operations Center</h1><p>Connect reports, people, and evidence to guide the search in the field.</p></div>
  ${button('Open Match','conform','scan-search','primary')}</div>
  <div class="incident"><span class="incident-icon">${icon('map-pin',21)}</span><div><strong>Urban flooding</strong><span class="incident-location">Porto Alegre, RS</span></div><span class="incident-meta">${icon('clock-3',15)} Training exercise</span></div>
  <section class="metrics" aria-label="Operations metrics">
  ${[
    ['users','coral',cases.length,'Missing persons','Reports filed'],
    ['user-round-check','mint',records.filter(r=>r.kind==='Living').length,'Located-person records','Rescue, shelter, or care'],
    ['scan-line','purple',state.candidates.length,'Case leads','Case '+state.caseId],
    ['shield-check','blue',state.audit.length,'Review decisions','Review history'],
  ].map(([glyph,color,value,label,detail])=>`<article class="metric"><div class="metric-top"><span>${label}</span><i class="tinted ${color}">${icon(glyph,19)}</i></div><strong>${String(value).padStart(2,'0')}</strong><small>${detail}</small></article>`).join('')}
  </section>`;
}
function caseSelect() {
  return `<label class="case-select find-people"><span>Find People</span><select id="case-selector">${cases.map(c=>`<option value="${esc(c.id)}" ${c.id===state.caseId?'selected':''}>${esc(c.id)} · ${esc(c.name)}${c.id===schoolCaseId?' (School exercise)':''}</option>`).join('')}</select>${icon('chevron-down',15)}</label>`;
}
function graphPanel(full=false) {
  return `<section class="panel graph-panel ${full?'full-panel':''}"><div class="panel-header"><span class="tinted purple">${icon('network',19)}</span><div><h2>Evidence graph</h2><p>Relationships behind each lead.</p></div><div class="panel-actions">${full?caseSelect():`<button class="icon-button outlined" data-action="graph" aria-label="Expand graph">${icon('expand',17)}</button>`}</div></div>
  <div class="graph-wrap"><div id="graph" class="graph-canvas" aria-label="Graph of cases, evidence, records, and sites"></div>${state.loading?'<p class="canvas-note">Querying Relate…</p>':state.error?'<p class="canvas-note" role="alert">Could not load the graph.</p>':state.candidates.length?'':'<p class="canvas-note">This case has no shared evidence yet.</p>'}</div>
  <div class="panel-footer graph-legend">${dot(tone.Case,'Missing person')}${dot(tone.Record,'Located / forensic')}${dot(tone.Evidence,'Evidence')}${dot(tone.Place,'Site')}</div></section>`;
}
function mapPanel(full=false) {
  return `<section class="panel map-panel ${full?'full-panel':''}"><div class="panel-header"><span class="tinted mint">${icon('map',19)}</span><div><h2>Operations map</h2><p>Reported sites and routes.</p></div><div class="panel-actions">${full?'':`<button class="icon-button outlined" data-action="map" aria-label="Expand map">${icon('expand',17)}</button>`}</div></div>
  <div class="map-wrap"><div id="map" class="map-canvas" aria-label="Interactive map of Porto Alegre"></div>
  <div class="map-tools"><button class="icon-button" data-action="zoom-in" aria-label="Zoom in">${icon('plus',16)}</button><button class="icon-button" data-action="zoom-out" aria-label="Zoom out">${icon('minus',16)}</button><button class="icon-button" data-action="map-reset" aria-label="Recenter map">${icon('locate-fixed',16)}</button><button class="icon-button" data-action="layers" aria-label="Show area and route" aria-pressed="true">${icon('layers',16)}</button></div>
  <span class="map-credit">Schematic basemap · WGS 84</span></div>
  <div class="panel-footer map-legend">${dot('#e36150','Sighting')}${dot('#bf771b','Rescue')}${dot('#008b76','Shelter')}${dot('#497ad1','Medical care')}</div></section>`;
}
function caseTable() {
  return `<section class="panel cases-panel"><div class="panel-header"><span class="tinted coral">${icon('clipboard-list',19)}</span><div><h2>Tracked cases</h2><p>Select a report to update the graph and Match.</p></div><div class="panel-actions"><label class="case-select filter"><span class="visually-hidden">Filter cases</span><select id="case-filter"><option value="all">All cases</option><option value="pending" ${state.filter==='pending'?'selected':''}>Unreviewed</option><option value="reviewed" ${state.filter==='reviewed'?'selected':''}>Reviewed</option></select>${icon('chevron-down',15)}</label></div></div>
  <div class="table-scroll"><table><thead><tr><th>Missing person</th><th>Last sighting</th><th>Record</th><th>Status</th><th><span class="visually-hidden">Action</span></th></tr></thead><tbody>
  ${visibleCases().map(c=>`<tr class="${c.id===state.caseId?'selected':''}"><td><button class="case-name" data-case="${c.id}" aria-pressed="${c.id===state.caseId}"><span class="avatar tinted ${c.color}">${initials(c.name)}</span><span><strong>${esc(c.name)}</strong><small>${c.id} · ${c.age}</small></span></button></td><td>${icon('map-pin',15)} ${esc(getItem(c.site)?.name ?? 'Not provided')}</td><td>${esc(c.time)}</td><td>${state.audit.some(a=>a.caseId===c.id)?badge('Reviewed','mint'):badge('Search ongoing','amber')}</td><td><button data-case="${c.id}" class="icon-button" aria-label="Select ${esc(c.name)}">${icon('chevron-right',17)}</button></td></tr>`).join('') || '<tr><td colspan="5">No cases match this filter.</td></tr>'}
  </tbody></table></div></section>`;
}
function pageTitle(title,description,action='') {
  return `<div class="page-intro"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}
function recordCard(item,label,color) {
  const visual=visuals[item.id];
  return `<article class="record-card"><div class="record-top">${badge(label,color)}<span>${esc(item.id)}</span></div><h3>${esc(item.name)}</h3><dl><div><dt>Age / range</dt><dd>${esc(item.age)}</dd></div><div><dt>Site</dt><dd>${esc(item.location ?? getItem(item.site)?.name ?? 'Not provided')}</dd></div><div><dt>Source</dt><dd>${esc(item.source)} · ${esc(item.time)}</dd></div></dl>
  ${item.description?`<p>${esc(item.description)}</p>`:''}
  ${item.photoPath?`<img class="school-review-portrait" src="${esc(item.photoPath)}" alt="Synthetic portrait of ${esc(item.name)}">`:visual?`<button class="evidence-preview ${visual[0]}" data-action="photo-${item.id}"><span>${icon('file-image',17)} ${visual[1]}</span></button>`:`<div class="photo-empty">${icon(item.kind==='Forensic'?'shield-check':'file-image',22)} ${item.kind==='Forensic'?'Image held by forensic team':'No image in this exercise'}</div>`}</article>`;
}
function candidateReview(candidate) {
  if(!candidate) return `<section class="panel empty large">${icon('search',28)}<h2>${state.loading?'Searching records':'No selected record'}</h2><p>${state.loading?'The local graph is finding records connected to this report.':'Select a candidate record above to inspect its evidence and decision history.'}</p></section>`;
  return `<section class="panel"><div class="panel-header"><span class="tinted purple">${icon('list-checks',19)}</span><div><h2>Selected record · ${candidate.id}</h2><p>${candidate.blocked?'A conflict prevents referral.':'Evidence collected for review.'}</p></div></div>
  <div class="compare">${recordCard(selected(),'Missing-person report','coral')}${recordCard(getItem(candidate.id),candidate.kind==='Forensic'?'Post-mortem record':'Located person',candidate.kind==='Forensic'?'purple':'mint')}</div></section>
  <section class="panel evidence-list"><div class="panel-header"><span class="tinted mint">${icon('network',19)}</span><div><h2>Connected evidence</h2><p>Points indicate triage priority.</p></div></div>
  <ul>${candidate.evidence.map(e=>`<li>${icon(e.weight<0?'triangle-alert':'check',18)}<span><strong>${esc(e.label)}</strong><small>${esc(e.type)} · ${e.id}</small></span>${badge((e.weight>0?'+':'')+e.weight+' point'+(Math.abs(e.weight)===1?'':'s'),e.weight<0?'coral':'mint')}</li>`).join('')}</ul><div class="next-check"><strong>Suggested next check</strong><p>${esc(nextCheck(candidate))}</p></div></section>
  <section class="panel decision"><div><h2>Review decision</h2><p>${candidate.kind==='Forensic'?'Formal identification is the responsibility of the forensic team.':'The search team verifies the lead with field sources.'}</p>${lastDecision(state.caseId,candidate.id)?badge(lastDecision(state.caseId,candidate.id).decision,'mint'):''}</div>${button('Record decision','review','shield-check','primary')}</section>`;
}
function conform() {
  const candidate=currentCandidate();
  const matches=visibleCandidates();
  const selectedCase=selected();
  const characteristics=[...new Set(state.candidates.flatMap(item=>item.evidence.map(e=>e.type)).filter(type=>type!=='Conflict'))].sort();
  const initials=selectedCase.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
  const statusOptions=[['all','Any status'],['search','Search lead'],['conflict','Conflict'],['forensic','Forensic record']];
  const situationOptions=[['CARE','Care'],['INTA','Intake'],['HOME','Homeless'],['UNID','Unidentified'],['MISS','Missing'],['DISC','Discharge'],['DECE','Deceased']];
  const statusSelect=statusOptions.map(([value,label])=>`<option value="${value}" ${state.matchFilters.status===value?'selected':''}>${label}</option>`).join('') + `<optgroup label="Person situations (data unavailable)" disabled>${situationOptions.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</optgroup>`;
  const characteristicSelect=characteristics.map(type=>`<option value="${esc(type)}" ${state.matchFilters.characteristics===type?'selected':''}>${esc(type)}</option>`).join('');
  const ageOptions=[['all','Any age'],['compatible','Overlaps report'],['different','No overlap'],['unknown','Not reported']];
  const ageSelect=ageOptions.map(([value,label])=>`<option value="${value}" ${state.matchFilters.age===value?'selected':''}>${label}</option>`).join('');
  const cards=matches.map(item=>{
    const record=getItem(item.id);
    const visual=visuals[item.id];
    const recordStatus=item.blocked?badge('Conflict','coral'):item.kind==='Forensic'?badge('Forensic track','purple'):badge('Search lead','mint');
    const photo=record.photoPath
      ? `<img class="school-match-portrait" src="${esc(record.photoPath)}" alt="Synthetic portrait of ${esc(record.name)}" loading="lazy">`
      : visual
      ? `<div class="match-candidate-photo evidence-preview ${visual[0]}" role="img" aria-label="Synthetic image of ${esc(visual[1])}, a personal item"><span>${icon('file-image',16)} ${esc(visual[1])}</span></div>`
      : `<div class="match-candidate-photo match-photo-empty" role="img" aria-label="No person portrait is included for this synthetic record">${icon(item.kind==='Forensic'?'shield-check':'file-image',24)}<span>No portrait in dataset</span></div>`;
    return `<button data-candidate="${item.id}" class="match-candidate ${item.id===state.candidateId?'selected':''}" aria-pressed="${item.id===state.candidateId}" aria-label="Select ${esc(record.name)}, record ${item.id}">
      ${photo}<span class="match-card-details"><span class="match-card-status">${recordStatus}<small>${item.score} triage point${Math.abs(item.score)===1?'':'s'}</small></span><strong>${esc(record.name)}</strong><small>${esc(item.id)}</small><span class="match-card-facts">${esc(record.age)}<span>${esc(record.location ?? getItem(record.site)?.name ?? 'Not provided')}</span></span></span>
    </button>`;
  }).join('');
  return `${pageTitle('Match','Compare records, check sources, and document your decision.',caseSelect())}
  <div class="match-layout">
    <aside class="panel match-profile" aria-label="Selected search profile">
      <div class="match-profile-portrait ${selectedCase.photoPath?'has-photo':''}">${selectedCase.photoPath?`<img src="./${esc(selectedCase.photoPath)}" alt="Synthetic reference photo of ${esc(selectedCase.name)}">`:`<span aria-hidden="true">${initials}</span><small>Synthetic case</small>`}</div>
      <div class="match-profile-heading"><span class="eyebrow">SEARCH PROFILE</span><h2>${esc(selectedCase.name)}</h2><p>${state.caseId} · Missing-person report</p></div>
      <dl class="match-profile-facts"><div><dt>Age</dt><dd>${esc(selectedCase.age)}</dd></div><div><dt>Height</dt><dd>${esc(selectedCase.height ?? 'Not provided')}</dd></div><div><dt>Weight</dt><dd>${esc(selectedCase.weight ?? 'Not provided')}</dd></div><div><dt>Hair</dt><dd>${esc(selectedCase.hair ?? 'Not provided')}</dd></div><div><dt>Eyes</dt><dd>${esc(selectedCase.eyes ?? 'Not provided')}</dd></div><div><dt>Glasses</dt><dd>${esc(selectedCase.glasses ?? 'Not provided')}</dd></div><div><dt>Clothing</dt><dd>${esc(selectedCase.clothing ?? 'Not provided')}</dd></div><div><dt>Last reported</dt><dd>${esc(selectedCase.location ?? getItem(selectedCase.site)?.name ?? 'Not provided')}</dd></div><div><dt>Time</dt><dd>${esc(selectedCase.time)}</dd></div><div><dt>Source</dt><dd>${esc(selectedCase.source)}</dd></div></dl>
      <p class="match-profile-note">Synthetic exercise data based on the supplied reference. Missing details are not inferred.</p>
    </aside>
    <section class="match-results" aria-label="Candidate records">
      <div class="panel match-filters">
        <div class="match-auto"><label for="match-auto-mode">Auto Mode ${state.autoMode?'ON':'OFF'}:</label><input id="match-auto-mode" type="checkbox" role="switch" aria-describedby="auto-mode-note" ${state.autoMode?'checked':''}></div>
        <label class="match-filter"><span>Status</span><select data-match-filter="status">${statusSelect}</select></label>
        <label class="match-filter"><span>Characteristics</span><select data-match-filter="characteristics"><option value="all">Any evidence type</option>${characteristicSelect}</select></label>
        <label class="match-filter"><span>Age</span><select data-match-filter="age">${ageSelect}</select></label>
        <span class="match-filter-hint">Characteristics filter linked evidence categories.</span>
        <div class="match-filter-actions"><button class="button outlined" data-action="clear-filters">Clear filters</button><button class="button outlined" data-action="query">${icon('code-xml',17)} Cypher</button><button class="button outlined" data-action="ask-ai" ${!embedded||!state.ready||state.loading||state.error?'disabled':''} title="Attach this Match search to the chat"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 13.8 8.2 19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/></svg> Ask AI</button></div>
      </div>
      ${state.error?`<p class="error" role="alert">${esc(state.error)}</p>`:''}
      <div class="match-results-heading"><div><h2>Results</h2><p id="auto-mode-note">Auto Mode preview: automatic filtering is not available yet. Results use demo data.</p></div><span class="match-result-count" aria-live="polite">${state.loading?'Searching…':`Showing ${matches.length} of ${state.candidates.length}`}</span></div>
      ${state.loading&&!state.candidates.length?`<div class="panel empty large">${icon('search',28)}<h2>Searching records</h2><p>Looking for connected evidence in the local graph.</p></div>`:matches.length?`<div class="match-candidate-grid">${cards}</div>`:`<div class="panel empty large">${icon('search',28)}<h2>${state.candidates.length?'No records fit these filters':'No linked records'}</h2><p>${state.candidates.length?'Clear the filters or choose a different option.':'No candidate records were returned for this case.'}</p></div>`}
      ${candidate&&!matches.some(item=>item.id===candidate.id)?'<p class="match-filter-notice">The selected record is outside the current filters; its review details remain available below.</p>':''}
      <div class="match-review">${candidateReview(candidate)}</div>
    </section>
  </div>`;
}
function auditPage() {
  return `${pageTitle('Review history','Track decisions and reasons recorded in this browser.')}
  <section class="panel"><div class="panel-header"><span class="tinted mint">${icon('list-checks',19)}</span><div><h2>Review decisions</h2><p>${state.audit.length} ${state.audit.length===1?'entry':'entries'}</p></div></div>
  ${state.audit.length?`<div class="table-scroll"><table><thead><tr><th>Records</th><th>Decision</th><th>Reason</th><th>Date and time</th></tr></thead><tbody>${state.audit.map(a=>`<tr><td><strong>${a.caseId}</strong><small>${a.recordId}</small></td><td>${badge(a.decision,a.decision==='Dismissed'?'coral':'mint')}</td><td>${esc(a.reason)}</td><td>${esc(dateTime(a.at))}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty large">${icon('list-checks',30)}<h3>Waiting for the first decision</h3>${button('Open Match','conform','scan-search','primary')}</div>`}</section>`;
}
function locations() {
  return `<section class="site-cards">${sites.map(s=>`<button class="panel location ${state.site===s.id?'active':''}" data-site="${s.id}"><i style="color:${s.color}">${icon('map-pin',20)}</i><span><strong>${s.name}</strong><small>${s.type} · ${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}</small></span></button>`).join('')}</section>`;
}
function render() {
  graphResize?.disconnect();graph?.destroy();graph=null;
  map?.destroy();map=null;
  const page={
    overview:()=>`${intro()}<div class="visuals">${graphPanel()}${mapPanel()}</div>${caseTable()}`,
    graph:()=>`${pageTitle('Evidence graph','Follow the links between the report, evidence, and field record.',button('View Cypher query','query','code-xml','outlined'))}${graphPanel(true)}`,
    map:()=>`${pageTitle('Operations map','Inspect incident sites, the search area, and the reported route.')}${mapPanel(true)}${locations()}`,
    conform,audit:auditPage,
  }[state.view]();
  root.innerHTML=`${embedded?'':sidebar()}<div class="workspace">${embedded?'':header()}<main id="main">${state.error?`<p class="error" role="alert">${esc(state.error)}</p>`:''}${page}<footer><span>Relife · Training exercise with synthetic data</span><span>Relate by Neo4j · AntV G6 · Leaflet</span></footer></main></div>`;
  if(document.querySelector('#graph') && state.candidates.length) mountGraph();
  const mapHost=document.querySelector('#map');
  if(mapHost) map=drawMap(mapHost,state.site,state.routes,showSite);
}

function mountGraph() {
  const container=document.querySelector('#graph');
  const {clientWidth:width,clientHeight:height}=container;
  if(!width||!height) return;
  const instance=new Graph({
    container,width,height,animation:false,data:graphModel(state.caseId,state.candidates,width,height),
    node:{type:'circle',style:{size:d=>d.data.kind==='Case'?42:29,fill:d=>tone[d.data.kind],stroke:'#fff',lineWidth:3,
      shadowColor:d=>tone[d.data.kind]+'60',shadowBlur:8,cursor:'pointer',labelPlacement:'bottom',labelOffsetY:5,labelFontSize:11,labelFontWeight:650,labelFill:'#344038',labelFontFamily:'Plus Jakarta Sans, sans-serif'}},
    edge:{type:'line',style:{stroke:'#b6c6bd',lineWidth:1.3,opacity:.88}},
    behaviors:['drag-canvas','zoom-canvas'],
  });
  graph=instance;
  instance.on(NodeEvent.CLICK,event=>showNode(event.target.id));
  instance.render().catch(error=>{if(graph===instance) console.error(error);});
  let lastWidth=width;
  graphResize=new ResizeObserver(()=>{
    if(graph!==instance || !container.clientWidth || Math.abs(container.clientWidth-lastWidth)<2) return;
    lastWidth=container.clientWidth;
    instance.resize(lastWidth,container.clientHeight);
    instance.setData(graphModel(state.caseId,state.candidates,lastWidth,container.clientHeight));
    instance.render().catch(error=>{if(graph===instance) console.error(error);});
  });
  graphResize.observe(container);
}

function notify(message) {toast.textContent=message;toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('visible'),3600);}
function modal(title,body) {
  dialogContent.innerHTML=`<div class="modal-header"><h2>${title}</h2><button class="icon-button" data-action="close" aria-label="Close">${icon('x')}</button></div>${body}`;
  if(!dialog.open) dialog.showModal();
}
function showSite(id) {
  state.site=id;
  const s=getItem(id);
  modal(s.name,`<p>${s.type} · Simulated coordinates (WGS 84)</p><p class="coordinates">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}</p>`);
}
function showNode(id) {
  const item=getItem(id);
  if(!item) return;
  const candidate=state.candidates.find(c=>c.id===id);
  if(candidate) {
    state.candidateId=id;
    navigate('conform');
    return;
  }
  if(sites.some(s=>s.id===id)) {showSite(id);return;}
  modal(esc(item.name ?? item.label),`<p>${item.id} · ${esc(item.source ?? item.type)}</p>`);
}
async function pickCase(id) {
  const token=++sequence;
  state.caseId=id; state.site=getItem(id).site; state.candidates=[]; state.candidateId=null; state.matchFilters={status:'all',characteristics:'all',age:'all'}; state.error=''; state.loading=true;
  render();
  try {
    const candidates=await demoRequest('/rank/' + encodeURIComponent(id));
    if(token!==sequence) return;
    state.candidates=candidates;
    state.candidateId=candidates[0]?.id ?? null;
  } catch(error) {
    if(token===sequence) state.error='The graph engine did not respond. '+error.message;
  }
  if(token===sequence) {state.loading=false;render();}
}
function navigate(page) {
  if(location.hash==='#'+page) {setView();return;}
  location.hash=page;
}
function setView() {
  const name=location.hash.slice(1);
  state.view=embedded?'conform':nav.some(n=>n[0]===name)?name:'overview';
  state.mobile=false;
  render();
  window.scrollTo(0,0);
}
function reviewModal() {
  const candidate=currentCandidate();
  if(!candidate) return;
  const next=candidate.kind==='Forensic'?'Referred to forensic team':'Referred to search team';
  modal('Record decision',`<p>${state.caseId} · ${candidate.id}</p><form id="review-form"><label for="decision">Decision</label><select id="decision" name="decision"><option>Under review</option><option>Dismissed</option><option ${candidate.blocked?'disabled':''}>${next}</option></select><label for="reason">Reason</label><textarea id="reason" name="reason" required maxlength="400" rows="4" placeholder="Example: I requested the original intake record."></textarea><p class="form-error" role="alert"></p><button type="submit" class="button primary">${icon('check',17)} Save decision</button></form>`);
}

window.addEventListener('hashchange',setView);
document.addEventListener('change',({target})=>{
  if(target.id==='case-selector') pickCase(target.value);
  if(target.id==='match-auto-mode') {state.autoMode=target.checked;render();document.querySelector('#match-auto-mode')?.focus();}
  if(target.id==='case-filter') {state.filter=target.value;render();document.querySelector('#case-filter')?.focus();}
  if(target.matches('[data-match-filter]')) {const filter=target.dataset.matchFilter;state.matchFilters[filter]=target.value;render();document.querySelector(`[data-match-filter="${filter}"]`)?.focus();}
});
document.addEventListener('click',event=>{
  const control=event.target.closest('button[data-action],button[data-case],button[data-candidate],button[data-site]');
  if(!control) return;
  const {action,case:caseId,candidate,site}=control.dataset;
  if(caseId) {pickCase(caseId);return;}
  if(candidate) {state.candidateId=candidate;render();return;}
  if(site) {showSite(site);return;}
  if(nav.some(n=>n[0]===action)) {navigate(action);return;}
  const actions={
    menu:()=>{state.mobile=!state.mobile;root.querySelector('.sidebar').classList.toggle('show',state.mobile);},
    'clear-filters':()=>{state.matchFilters={status:'all',characteristics:'all',age:'all'};render();},
    'ask-ai':askAI,
    close:()=>{dialog.close();},
    help:()=>modal('About Relife','<p>Relife connects missing-person reports to rescue, shelter, and forensic records. Match surfaces supporting signals and conflicts for review.</p><p>This exercise uses fictional people, images, and records. Photos of personal items support comparison. The responsible authority makes any formal identification.</p><p>The Relate engine runs locally in the browser, where this exercise stores decisions.</p>'),
    query:()=>modal('Lead discovery query',`<p>Relate finds evidence shared by the missing-person report and field records. Current parameter: <code>${state.caseId}</code>.</p><pre><code>${esc(candidateQuery)}</code></pre>`),
    review:reviewModal,
    'zoom-in':()=>map?.zoom(.5),'zoom-out':()=>map?.zoom(-.5),
    'map-reset':()=>map?.reset(),layers:()=>control.setAttribute('aria-pressed',String(map?.toggle())),
  };
  if(action?.startsWith('photo-')) {
    const visual=visuals[action.slice(6)];
    if(visual) modal(visual[1],`<div class="photo-large evidence-preview ${visual[0]}" role="img" aria-label="${visual[1]}"></div><p>Synthetic image of a personal item for evidence comparison.</p>`);
    return;
  }
  actions[action]?.();
});
dialog.addEventListener('click',event=>{if(event.target===dialog) dialog.close();});
document.addEventListener('submit',async event=>{
  if(event.target.id!=='review-form') return;
  event.preventDefault();
  const form=event.target;
  const data=new FormData(form);
  const button=form.querySelector('button[type=submit]');
  const problem=form.querySelector('.form-error');
  const reason=data.get('reason').trim();
  if(!reason) {problem.textContent='Enter a reason.';return;}
  const entry={caseId:state.caseId,recordId:state.candidateId,decision:data.get('decision'),reason,at:new Date().toISOString()};
  button.disabled=true;
  try {
    const result = await demoRequest('/reviews', [entry]);
    if (result.pending.length) throw new Error('This decision conflicts with the evidence on file.');
    state.audit = result.audit;
    dialog.close();render();notify('Decision added to the review history.');
  } catch(error) {problem.textContent=error.message;button.disabled=false;}
});

setView();
try {
  state.ready=true;
  try { state.audit=await restoreHistory(); }
  catch { notify('Review history could not be loaded. Browser reviews will be kept for a later retry.'); }
  state.routes=links.filter(([, , type]) => type === 'TRANSFERRED_TO').map(([origin, destination]) => ({origin, destination}));
  await pickCase(state.caseId);
} catch(error) {
  state.error='The Relate engine did not start. '+error.message;
  state.loading=false;
  render();
}
