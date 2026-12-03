import L from 'leaflet';
import {sites} from './scenario.js';
import {escape} from './views.js';

const polygon = coordinates => ({type:'Polygon',coordinates:[coordinates]});
const water = polygon([[-51.260,-29.996],[-51.228,-29.996],[-51.226,-30.005],[-51.230,-30.013],[-51.226,-30.020],[-51.223,-30.026],[-51.230,-30.034],[-51.228,-30.043],[-51.234,-30.056],[-51.260,-30.056],[-51.260,-29.996]]);
const influence = polygon([[-51.223,-30.030],[-51.222,-30.024],[-51.214,-30.017],[-51.205,-30.014],[-51.201,-30.019],[-51.206,-30.025],[-51.213,-30.027],[-51.216,-30.034],[-51.223,-30.030]]);
const parks = [
  polygon([[-51.217,-30.033],[-51.211,-30.0315],[-51.207,-30.036],[-51.214,-30.037],[-51.217,-30.033]]),
  polygon([[-51.202,-30.021],[-51.194,-30.0215],[-51.195,-30.0255],[-51.200,-30.026],[-51.202,-30.021]]),
  polygon([[-51.224,-30.021],[-51.221,-30.022],[-51.219,-30.027],[-51.223,-30.026],[-51.224,-30.021]]),
];
const streetLines = [];
// A generalized street texture for the synthetic exercise. Incident points remain WGS84.
for(let i=0;i<28;i++) {
  const y=-30.051+i*.00185;
  streetLines.push([[-51.233,y-.004],[-51.220,y-.0018],[-51.209,y+.0005],[-51.190,y+.006]]);
}
for(let i=0;i<27;i++) {
  const x=-51.240+i*.00212;
  streetLines.push([[x-.008,-30.052],[x,-30.032],[x+.008,-30.010],[x+.011,-29.995]]);
}
const avenues = [
  [[-51.229,-30.040],[-51.218,-30.031],[-51.216,-30.023],[-51.206,-30.016],[-51.195,-30.008]],
  [[-51.226,-30.013],[-51.219,-30.014],[-51.210,-30.018],[-51.199,-30.024],[-51.190,-30.025]],
  [[-51.231,-30.045],[-51.219,-30.037],[-51.207,-30.030],[-51.196,-30.026]],
];

export function drawMap(container, selected, routes, onSelect) {
  const map = L.map(container,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,zoomSnap:.25,minZoom:12,maxZoom:16});
  const base = L.layerGroup().addTo(map);
  L.geoJSON({type:'MultiLineString',coordinates:streetLines},{interactive:false,style:{color:'#ffffff',weight:1.2,opacity:.95}}).addTo(base);
  for(const park of parks) L.geoJSON(park,{interactive:false,style:{stroke:false,fillColor:'#b8d3ad',fillOpacity:.57}}).addTo(base);
  L.geoJSON({type:'MultiLineString',coordinates:avenues},{interactive:false,style:{color:'#fffaf0',weight:3.5,opacity:1}}).addTo(base);
  L.geoJSON(water,{interactive:false,style:{color:'#cae4e8',fillColor:'#cae4e8',fillOpacity:1,weight:1}}).addTo(base);
  for (const [lat,lng,label] of [[-30.020,-51.233,'GUAÍBA'],[-30.009,-51.205,'NAVEGANTES'],[-30.034,-51.222,'CENTRO HISTÓRICO'],[-30.031,-51.199,'BOM FIM']]) {
    L.marker([lat,lng],{interactive:false,keyboard:false,icon:L.divIcon({className:'map-label',html:label,iconSize:[145,16],iconAnchor:[72,8]})}).addTo(base);
  }
  const zone = L.geoJSON(influence,{interactive:false,style:{color:'#dc766b',weight:1.6,dashArray:'5 5',fillColor:'#ef9988',fillOpacity:.19}}).addTo(map);
  const routeLayer=L.layerGroup().addTo(map);
  const knownWaypoints={'S2:A3':[[-30.025,-51.216],[-30.0219,-51.2112]]};
  for (const {origin,destination} of routes) {
    const start=sites.find(site=>site.id===origin);
    const end=sites.find(site=>site.id===destination);
    L.polyline([[start.lat,start.lng],...(knownWaypoints[origin+':'+destination] ?? []),[end.lat,end.lng]],{color:'#168a79',weight:2,dashArray:'5 6',interactive:false}).addTo(routeLayer);
  }
  for(const site of sites) {
    const item = L.marker([site.lat,site.lng],{title:site.name,alt:site.name,icon:L.divIcon({
      className:'marker',html:`<span style="--pin:${site.color}" class="${site.id===selected?'current':''}"><i></i></span>`,iconSize:[24,24],iconAnchor:[12,12],
    })}).addTo(map);
    item.bindTooltip(escape(site.name),{direction:'top',offset:[0,-12]});
    item.on('click',()=>onSelect(site.id));
  }
  const reset=()=>map.fitBounds(sites.map(site=>[site.lat,site.lng]),{padding:[26,23],maxZoom:14.25});
  reset();
  const resize=new ResizeObserver(()=>map.invalidateSize());
  resize.observe(container);
  return {
    zoom: amount=>map.setZoom(map.getZoom()+amount),
    reset,
    toggle:()=>{const visible=map.hasLayer(zone); [zone,routeLayer].forEach(layer=>visible?map.removeLayer(layer):map.addLayer(layer)); return !visible;},
    destroy:()=>{resize.disconnect();map.remove();},
  };
}
