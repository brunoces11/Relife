import {build} from 'esbuild';
import {cp, mkdir, readFile, readdir, writeFile} from 'node:fs/promises';

await mkdir('dist/engine',{recursive:true});
await cp('public','dist',{recursive:true});
for (const file of ['relate.js','relate_bg.wasm','trap.js','snippets']) {
  await cp('node_modules/@relate/relate-wasm/'+file,'dist/engine/'+file,{recursive:true});
}
const fontDirectory='node_modules/@fontsource-variable/plus-jakarta-sans/files';
for (const file of await readdir(fontDirectory)) {
  if (file.includes('-latin-') && file.endsWith('-normal.woff2')) await cp(fontDirectory+'/'+file,'dist/'+file);
}
await cp('node_modules/leaflet/dist/leaflet.css','dist/leaflet.css');
await cp('node_modules/leaflet/dist/images','dist/images',{recursive:true});
await build({entryPoints:{app:'src/app.js','app-v58':'src/app_v58.js','engine-core':'src/engine.js','app-v59':'src/app_v59.js','app-v60':'src/app_v60.js','app-v61':'src/app_v61.js','app-v63':'src/app_v63.js','app-v64':'src/app_v64.js','app-v65':'src/app_v65.js','app-v67':'src/app_v67.js','app-v71':'src/app_v71.js','app-v72':'src/app_v72.js','app-v76':'src/app_v76.js','app-v85':'src/app_v85.js','app-v87':'src/app_v87.js','engine-core-v59':'src/engine_v59.js'},bundle:true,format:'esm',minify:true,target:'es2022',
  outdir:'dist', legalComments:'linked'});
for (const version of [59,60,61,63,64,65,67,71,72,76,85,87]) {
  const licensePath=`dist/app-v${version}.js.LEGAL.txt`;
  await writeFile(licensePath,(await readFile(licensePath,'utf8')).split(/\r?\n/).map(line=>line.trimEnd()).join('\n'));
}
const icons = ['activity','layout-dashboard','network','map','scan-search','list-checks','circle-help','chevron-down','chevron-right','arrow-up-right','map-pin','users','user-round-check','scan-line','shield-check','clock-3','plus','minus','locate-fixed','layers','expand','database','radio','x','check','triangle-alert','file-image','external-link','menu','search','crosshair','route','clipboard-list','code-xml'];
const symbols = await Promise.all(icons.map(async name=>{
  const svg=await readFile('node_modules/lucide-static/icons/'+name+'.svg','utf8');
  return '<symbol id="'+name+'" viewBox="0 0 24 24">'+svg.slice(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.lastIndexOf('</svg>'))+'</symbol>';
}));
await writeFile('dist/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+symbols.join('')+'</svg>');
