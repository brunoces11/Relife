import {cases,records,sites,people,actions,links,getItem} from './scenario_v59.js';
export const icon = (name,size=20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="./icons.svg#${name}"></use></svg>`;
export const escape = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export const initials = name => name.split(' ').slice(0,2).map(word=>word[0]).join('');
export const nav = [
 ['overview','layout-dashboard','Overview'],['graph','network','Evidence graph'],['map','map','Operations map'],
 ['conform','scan-search','Match'],['audit','list-checks','Review history'],
];
export const tone = {Case:'#e96555',Record:'#008975',Evidence:'#8261ce',Place:'#4b78cb'};
export const kind = id => cases.some(x=>x.id===id)?'Case':records.some(x=>x.id===id)?'Record':sites.some(x=>x.id===id)?'Place':people.some(x=>x.id===id)?'Person':actions.some(x=>x.id===id)?'Action':'Evidence';

const evidenceLabels = {E02:'Age range',E03:'Transfer timeline',E04:'Wristband',E07:'Description',
  E09:'Manifest',E10:'Intake time',E12:'Employer report',E14:'Shelter transfer',E15:'Care route',
  E16:'Destination',E18:'Description',E19:'Prescription pouch',E20:'Forensic report',E21:'Manifest',E22:'Waterproof pouch',E24:'Sleeve repair',E26:'Serial number',E27:'Bus pass',
  E28:'Bus manifest',E30:'Forensic file',E31:'Age estimate',E33:'Shelter transfer',E34:'Family callback',
  E35:'Lunch bag',E36:'Market sighting',E37:'Work patch',E38:'Intake log'};
const placeLabels = {B1:'Floresta',S2:'Rescue',A3:'Navegantes',H4:'Care unit',
  B5:'Market',S6:'East rescue',A7:'Community',H8:'Mobile care'};

export function graphModel(caseId, candidates, width, height) {
  const selected = getItem(caseId);
  const visible = candidates.slice(0,2);
  const evidence = [...new Set(visible.flatMap(item=>item.evidence.map(e=>e.id)))];
  const places = [...new Set([selected.site,...visible.map(item=>getItem(item.id).site)])].filter(Boolean);
  const rows = [[caseId],evidence,visible.map(item=>item.id),places];
  const left = Math.max(49,width*0.105);
  const top = 44;
  const nodes = rows.flatMap((list,column)=>list.map((id,index)=>{
    const x = left + column*(width-2*left)/3;
    const y = list.length===1 ? height/2 : top+index*(height-2*top)/(list.length-1);
    const item = getItem(id);
    const label = item.id===caseId ? item.name.split(' ')[0]
      : kind(id)==='Evidence' ? evidenceLabels[id] ?? item.label
      : kind(id)==='Place' ? placeLabels[id] ?? item.name : id;
    return {id,data:{kind:kind(id)},style:{x,y,labelText:label}};
  }));
  const edges = links.filter(([a,b])=>nodes.some(n=>n.id===a)&&nodes.some(n=>n.id===b))
    .map(([source,target,type],i)=>({id:'edge-'+i,source,target,style:{lineDash:type==='TRANSFERRED_TO'?[4,4]:undefined}}));
  return {nodes,edges};
}
