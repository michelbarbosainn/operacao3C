import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<link\b[^>]*visual-v6[^>]*>/, '');
const css = readFileSync(new URL('../visual-v6.css', import.meta.url), 'utf8').replace(/^@import[^\n]*\n/, '');
const helperStart = source.indexOf('const coreBranchName=');
const helperEnd = source.indexOf('async function loadDriverCatalog()', helperStart);
const eventStart = source.indexOf("for(const p of ['route','sac'])$(p+'-branch').onchange=");
const eventEnd = source.indexOf('let sourceCatalog=', eventStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart && eventStart >= 0 && eventEnd > eventStart);
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox']});
try {
 const page = await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent(html);
 await page.addStyleTag({content:css});
 await page.evaluate(() => {
   document.querySelector('#login-panel').classList.add('hidden');
   document.querySelector('#main').classList.remove('hidden');
   for (const p of document.querySelectorAll('.data-panel')) p.classList.toggle('hidden',p.id !== 'panel-routes');
 });
 await page.addScriptTag({content:`
 const $=id=>document.getElementById(id), pages={routes:4,sac:3}, requests=[];
 let pending=null;
 function loadRoutes(t){requests.push({t,branch:$(t==='routes'?'route-branch':'sac-branch').value});return new Promise(r=>{pending=r;});}
 function message(s,e){throw Error(s);}
 ${source.slice(helperStart,helperEnd)}
 ${source.slice(eventStart,eventEnd)}
 window.fixture={pages,requests,finish:()=>pending(),setup(prefix,branches,canSelect=true){const s=$(prefix+'-branch');coreBranchOptions(s,branches,canSelect);$(prefix+'-branch-wrap').classList.toggle('hidden',!canSelect);renderBranchButtons(prefix);},identity:routeBranchIdentity};
 `});
 const branches=[{code:'SUMARE',name:'Sumaré',uf:'SP'},{code:'LONDRINA',name:'Londrina',uf:'PR'}];
 await page.evaluate(b=>{fixture.setup('route',b);fixture.setup('sac',b);},branches);
 const routeButtons=page.locator('#route-branch-wrap .branch-option');
 assert.equal(await routeButtons.count(),3);
 assert.equal(await routeButtons.first().getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#route-branch').isVisible(),false);
 assert.equal(await page.evaluate(()=>document.querySelector('#route-branch-wrap').nextElementSibling.classList.contains('route-compact-filters')),true);
 await routeButtons.filter({hasText:'Londrina'}).click();
 assert.equal(await page.locator('#route-branch').inputValue(),'LONDRINA');
 assert.equal(await routeButtons.filter({hasText:'Londrina'}).getAttribute('aria-pressed'),'true');
 assert.equal(await routeButtons.first().isDisabled(),true);
 assert.deepEqual(await page.evaluate(()=>fixture.requests),[{t:'routes',branch:'LONDRINA'}]);
 assert.equal(await page.evaluate(()=>fixture.pages.routes),0);
 assert.equal(await page.locator('#sac-branch').inputValue(),'');
 await page.evaluate(()=>fixture.finish());
 assert.equal(await routeButtons.first().isEnabled(),true);
 await page.evaluate(()=>fixture.setup('sac',[{code:'LONDRINA',name:'Londrina',uf:'PR'}],false));
 assert.equal(await page.locator('#sac-branch-wrap').isVisible(),false);
 await page.evaluate(b=>fixture.setup('sac',b),branches);
 await page.evaluate(()=>{
  for(const [id,cls,cardClass,headClass,nameClass,metaClass,footerClass,statusClass] of [
    ['route-table','program-mobile-row','program-mobile-card','program-mobile-head','program-mobile-driver','program-mobile-meta','program-mobile-footer','program-mobile-status'],
    ['sac-table','sac-native-row','sac-native-card','sac-native-head','sac-native-driver','sac-native-meta','sac-native-footer','sac-native-status']
  ]){
   const target=document.getElementById(id);
   target.innerHTML='<table><thead><tr><th>Plano</th><th>Motorista</th><th>Placa</th></tr></thead><tbody></tbody></table>';
   for (const [code,number,name,status] of [['SUMARE','6103000001','Motorista Exemplo Silva','PROGRAMADO'],['LONDRINA','6103000002','Motorista Exemplo da Costa','EM ROTA']]){
    const row=document.createElement('tr');row.className=cls;
    row.innerHTML='<td><div class="plan-whatsapp-wrap">'+number+'</div><div class="'+cardClass+'"><div class="'+headClass+'"><span>PLANO '+number+'</span><span>28/12/2026</span></div><div class="'+nameClass+'">'+name+'</div><div class="'+metaClass+'">Cidade de exemplo · 1.240 kg · 3 entregas · ABC1D23</div><div class="'+footerClass+'"><span class="'+statusClass+'" data-status="'+status+'">'+status+'</span><button type="button" class="'+(id==='route-table'?'program-action-primary':'sac-native-open')+'">'+(id==='route-table'?'Editar escala':'Abrir SAC')+'</button><button type="button">Detalhes ▾</button></div></div></td><td>Detalhes da rota</td><td>ABC1D23</td>';
    if(id==='sac-table')row.firstElementChild.classList.add('sac-mobile-plan');
    target.querySelector('tbody').append(row);
    fixture.identity(row,row.querySelector('.'+cardClass),code);
   }
  }
 });
 for(const width of [320,375,390,414,740,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  for(const panel of ['routes','sac']){
   await page.evaluate(panel=>{for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-'+panel);},panel);
   const prefix=panel==='routes'?'route':'sac';
   const measurement=await page.evaluate(({prefix,width})=>{
    const group=document.querySelector('#'+prefix+'-branch-wrap .branch-switch'),rect=group.getBoundingClientRect();
    const rows=[...document.querySelectorAll('#'+prefix+'-table tbody tr')];
    return {groupFits:rect.right<=width+1 && rect.left>=0, buttonsFit:[...group.querySelectorAll('button')].every(btn=>btn.getBoundingClientRect().right<=rect.right+1),rowsFit:width>740||rows.every(row=>row.getBoundingClientRect().right<=width+1&&row.getBoundingClientRect().left>=0),stripes:rows.map(r=>getComputedStyle(width<=740?r:r.firstElementChild).borderInlineStartColor),labels:rows.map(r=>getComputedStyle(r.querySelector(width<=740?'.branch-label-mobile':'.branch-label-desktop')).display)};
   },{prefix,width});
   assert.equal(measurement.groupFits,true,panel+' group at '+width);
   assert.equal(measurement.buttonsFit,true,panel+' buttons at '+width);
   assert.equal(measurement.rowsFit,true,panel+' rows at '+width);
   assert.notEqual(measurement.stripes[0],measurement.stripes[1],panel+' branch colors at '+width);
   assert.ok(measurement.labels.every(v=>v!=='none'),panel+' labels at '+width);
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-routes');});
 assert.equal(await page.locator('#route-search').isVisible(),true);
 assert.equal(await page.locator('#route-date').isVisible(),true);
 assert.equal(await page.locator('#route-driver').isVisible(),false);
 await page.locator('#panel-routes .route-compact-filters').evaluate(e=>e.classList.add('program-filters-expanded'));
 assert.equal(await page.locator('#route-driver').isVisible(),true);
 assert.equal(await page.locator('#route-status-menu').isVisible(),true);
 assert.deepEqual(errors,[]);
 if(process.env.SCREENSHOT_PATH)await page.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});
 console.log('Multifilial design regression OK: branch selection, permissions, reload lock, color labels, filter access and 8 viewport widths (320–1440px).');
} finally { await browser.close(); }
