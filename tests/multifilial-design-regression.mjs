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
 await page.addStyleTag({content:readFileSync(new URL('../route360-v74.css',import.meta.url),'utf8')});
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
    row.innerHTML='<td><div class="plan-whatsapp-wrap">'+number+'</div><div class="'+cardClass+'"><div class="'+headClass+'"><span>PLANO '+number+'</span><span>28/12/2026</span></div><div class="'+nameClass+'">'+name+'</div><div class="'+metaClass+'">Cidade de exemplo · 1.240 kg · 3 entregas · ABC1D23</div><div class="'+footerClass+'"><span class="'+statusClass+'" data-status="'+status+'">'+status+'</span><div class="route-card-actions"><button type="button" class="'+(id==='route-table'?'program-action-primary':'sac-native-open')+'">'+(id==='route-table'?'Escala':'Abrir SAC')+'</button><button type="button" class="'+(id==='route-table'?'program-action-details secondary':'sac-native-details')+'">Detalhes'+(id==='route-table'?'':' ▾')+'</button>'+(id==='route-table'&&code==='LONDRINA'?'<button type="button" class="program-action-more secondary">Mais</button>':'')+'<button type="button" class="route360-link" aria-label="Visão 360° do plano '+number+'">360°</button></div></div></div></td><td>Detalhes da rota</td><td>ABC1D23</td>';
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
   if(width<=740){
    for(const actions of await page.locator('#'+prefix+'-table .route-card-actions').all()){
     const geometry=await actions.evaluate(group=>{
      const rect=group.getBoundingClientRect(),card=group.parentElement.getBoundingClientRect();
      const buttons=[...group.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
      const view=buttons.at(-1);
      return {fits:rect.right<=card.right+1&&rect.left>=card.left-1, inline:buttons.every(b=>Math.abs(b.top-view.top)<2),touch:view.width>=44&&view.height>=44};
     });
     assert.equal(geometry.fits,true,panel+' action group fits at '+width);
     assert.equal(geometry.inline,true,panel+' 360 alongside actions at '+width);
     assert.equal(geometry.touch,true,panel+' 360 touch target at '+width);
    }
   }
   assert.notEqual(measurement.stripes[0],measurement.stripes[1],panel+' branch colors at '+width);
   assert.ok(measurement.labels.every(v=>v!=='none'),panel+' labels at '+width);
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-routes');});
 assert.equal(await page.locator('#route-search').isVisible(),true);
 assert.equal(await page.locator('#route-date').isVisible(),true);
 assert.equal(await page.locator('#route-driver').isVisible(),false);
 // Replicate the visible production toolbar and sync status; no network or real data.
 await page.evaluate(()=>{
   document.querySelector('#londrina-sync-btn').classList.remove('hidden');
   const toggle=document.createElement('button');toggle.className='secondary program-mobile-toggle';toggle.textContent='Filtros';
   document.querySelector('#panel-routes>.head>.row').append(toggle);
   const sync=document.querySelector('#londrina-sync-info');sync.classList.remove('hidden');sync.textContent='Automática a cada 6h · Última: 25/12/2026, 18:00:11 · OK · 0 plano(s) aguardando aprovação';
 });
 for(const width of [320,375,390,414,440,740]){
   await page.setViewportSize({width,height:844});
   const measure=await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const head=rect('#panel-routes>.head'),title=rect('#panel-routes>.head h1'),actions=rect('#panel-routes>.head>.row'),sync=rect('#londrina-sync-info'),date=rect('#route-date'),search=rect('#route-search');
    return {titleGap:actions.top-title.bottom,statusGap:sync.top-actions.bottom,headerHeight:head.height,dateWidth:date.width,searchWidth:search.width,dateRight:date.right,searchLeft:search.left,searchTop:search.top,dateTop:date.top};
   });
   assert.ok(measure.titleGap<=14&&measure.titleGap>=0,'title/action spacing at '+width);
   assert.ok(measure.statusGap<=16&&measure.statusGap>=0,'action/status spacing at '+width);
   assert.ok(measure.headerHeight<=105,'compact header at '+width);
   assert.ok(measure.dateWidth>=110&&measure.dateWidth<=134,'date width at '+width);
   assert.ok(measure.searchWidth>measure.dateWidth,'search wider than date at '+width);
   assert.ok(Math.abs(measure.searchTop-measure.dateTop)<4,'search/date aligned at '+width);
   assert.ok(measure.dateRight<=width&&measure.searchLeft>=0,'filter bounds at '+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('#panel-routes .route-compact-filters').evaluate(e=>e.classList.add('program-filters-expanded'));
 assert.equal(await page.locator('#route-driver').isVisible(),true);
 assert.ok(await page.locator('#route-driver').evaluate((e)=>e.getBoundingClientRect().width>document.querySelector('#route-request-date').getBoundingClientRect().width),'driver wider than requested date');
 assert.equal(await page.locator('#route-status-menu').isVisible(),true);
 // SAC mobile always keeps the route and NF searches accessible.
 await page.evaluate(()=>{
  for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-sac');
  const toggle=document.createElement('button');toggle.className='secondary sac-filter-toggle';toggle.textContent='Filtros';
  document.querySelector('#panel-sac>.head>.row').append(toggle);
 });
 for(const width of [320,375,390,414,440,740]){
  await page.setViewportSize({width,height:844});
  for(const id of ['sac-search','sac-invoice','sac-date','sac-filter'])assert.equal(await page.locator('#'+id).isVisible(),true,id+' @ '+width);
  assert.equal(await page.locator('#sac-driver').isVisible(),false);
  const measure=await page.evaluate(()=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect();
   const title=rect('#panel-sac>.head h1'),actions=rect('#panel-sac>.head>.row'),head=rect('#panel-sac>.head'),search=rect('#sac-search'),date=rect('#sac-date'),invoice=rect('#sac-invoice'),apply=rect('#sac-filter');
   return {gap:actions.top-title.bottom,height:head.height,dateWidth:date.width,searchWidth:search.width,dateRight:date.right,invoiceRight:invoice.right,applyRight:apply.right,invoiceTop:invoice.top,applyTop:apply.top};
  });
  assert.ok(measure.gap>=0&&measure.gap<=14&&measure.height<=105,'SAC toolbar compact @ '+width);
  assert.ok(measure.dateWidth>=110&&measure.dateWidth<=134&&measure.searchWidth>measure.dateWidth,'SAC proportional filters @ '+width);
  assert.ok(measure.dateRight<=width&&measure.invoiceRight<=width&&measure.applyRight<=width,'SAC no overflow @ '+width);
  assert.ok(Math.abs(measure.invoiceTop-measure.applyTop)<4,'SAC NF and apply alignment @ '+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('#panel-sac .route-compact-filters').evaluate(e=>e.classList.add('sac-filters-expanded'));
 for(const id of ['sac-driver','sac-request-date','sac-profile','sac-status-menu','sac-invoice'])assert.equal(await page.locator('#'+id).isVisible(),true);
 assert.ok(await page.locator('#sac-driver').evaluate(e=>e.getBoundingClientRect().width>document.querySelector('#sac-request-date').getBoundingClientRect().width));
 // Test the production stylesheet cascade, including Enterprise 8.0.
 for(const sheet of ['design-v7.css','premium-v71.css','enterprise-v80.css']) {
   await page.addStyleTag({content:readFileSync(new URL('../'+sheet,import.meta.url),'utf8')});
 }
 for(const width of [320,390,440,740,1024,1440]){
   await page.setViewportSize({width,height:900});
   for(const panel of ['routes','sac']){
    await page.evaluate(panel=>{for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-'+panel);},panel);
    const visual=await page.evaluate(({panel,width})=>{
      const prefix=panel==='routes'?'route':'sac';
      const root=document.body,style=getComputedStyle(root);
      const kpis=[...document.querySelectorAll('#innova-top-kpis>.stat')];
      const rows=[...document.querySelectorAll('#'+prefix+'-table tbody tr')];
      return {navy:style.getPropertyValue('--v8-navy').trim(),kpis:kpis.map(k=>getComputedStyle(k).borderTopColor),
       bounds:width>740||rows.every(r=>r.getBoundingClientRect().right<=width+1),
       actions:width>740||rows.every(r=>{const b=r.querySelector('.route360-link'),g=b.parentElement.getBoundingClientRect(),v=b.getBoundingClientRect();return v.width>=44&&v.height>=44&&v.left>=g.left-1&&v.right<=g.right+1;}),
       hidden:[...document.querySelectorAll('.data-panel.hidden')].every(p=>getComputedStyle(p).display==='none')};
    },{panel,width});
    assert.equal(visual.navy,'#0b2745');
    assert.equal(visual.kpis[0],'rgb(41, 92, 137)');
    assert.equal(visual.kpis[1],'rgb(34, 121, 101)');
    assert.equal(visual.kpis[3],'rgb(152, 96, 27)');
    assert.ok(visual.bounds&&visual.actions&&visual.hidden,panel+' V8.0 layout '+width);
   }
 }
 // Actual Home render logic, with isolated fixtures (never production data).
 await page.addStyleTag({content:readFileSync(new URL('../home-v81.css',import.meta.url),'utf8')});
 await page.addStyleTag({content:readFileSync(new URL('../notifications-v82.css',import.meta.url),'utf8')});
 await page.evaluate(()=>{
  for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-home');
  document.querySelector('#who').textContent='michel.barbosa@innovasl.com.br';
  for(const sel of ['#people-nav','[data-tab="management"]','[data-tab="billing"]']){
   const el=document.querySelector(sel);el.classList.add('hidden');el.disabled=true;
  }
 });
 const homeStart=source.indexOf('// V8.5 — session'),homeEnd=source.indexOf('// V7.3 — separate');
 const pureHome=readFileSync(new URL('../lib/home-v81.mjs',import.meta.url),'utf8').replaceAll('export function','function');
 const pureTower=readFileSync(new URL('../lib/control-tower-v73.mjs',import.meta.url),'utf8').replace(/export (const|function)/g,'$1');
 const pureNotify=readFileSync(new URL('../lib/notifications-v82.mjs',import.meta.url),'utf8').replaceAll('export function','function');
 const purePrefs=readFileSync(new URL('../lib/preferences-v84.mjs',import.meta.url),'utf8').replace(/export (const|function)/g,'$1');
 const pureSecurity=readFileSync(new URL('../lib/security-v85.mjs',import.meta.url),'utf8').replaceAll('export function','function');
 const pureBranch=readFileSync(new URL('../lib/multifilial-v86.mjs',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'').replaceAll('export function','function');
 const pureInsights=readFileSync(new URL('../lib/intelligence-v87.mjs',import.meta.url),'utf8').replaceAll('export function','function');
 await page.addStyleTag({content:readFileSync(new URL('../intelligence-v87.css',import.meta.url),'utf8')});
 await page.addStyleTag({content:readFileSync(new URL('../multifilial-v86.css',import.meta.url),'utf8')});
 await page.addStyleTag({content:readFileSync(new URL('../security-v85.css',import.meta.url),'utf8')});
 await page.addStyleTag({content:readFileSync(new URL('../preferences-v84.css',import.meta.url),'utf8')});
 await page.addScriptTag({content:`(()=>{
  const $=id=>document.getElementById(id);
  const {homePeriod,homeMetrics,homeGreeting}=(()=>{${pureHome};return {homePeriod,homeMetrics,homeGreeting};})();
  const {towerScope,towerAnalyze,towerCategories}=(()=>{${pureTower};return {towerScope:scopedRoutes,towerAnalyze:analyzeRoutes,towerCategories:categories};})();
  ${pureNotify}
  ${purePrefs}
  ${pureSecurity}
  ${pureBranch}
  ${pureInsights}
  const sessionIdentity={id:"fixture",email:"michel.barbosa@innovasl.com.br"},financeOwner=false;
  const db={auth:{getUser:async()=>({data:{user:sessionIdentity}}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1"}})}}};
  function securitySessionChanged(){throw Error("Unexpected identity mismatch");}
  const coreBranchName=code=>code;
  const today=()=> '2026-12-26',routeDisplayStatus=r=>r.route_status,topNum=n=>String(n),opsDateLabel=(a,b)=>a+' — '+b,brDate=v=>v;
  const route360Button=()=>{const b=document.createElement('button');b.textContent='Visão 360°';return b;};
  async function rpc(){throw Error('Unexpected RPC for restricted branch');}
  const coreBranchOptions=(el,items,all)=>{let prev=el.value;el.replaceChildren();if(all)el.add(new Option('Todas',''));for(const b of items)el.add(new Option(b.name,b.code));if([...el.options].some(o=>o.value===prev))el.value=prev;};
  let coreContext={can_select_branch:false,branch_code:'SUMARE',branches:[{code:'SUMARE',name:'Sumaré'}]};
  let tab='home',fail=false,towerSnapshot=null,towerShown=0;
  const rows=[{id:1,branch_code:'SUMARE',route_status:'CONCLUÍDO'},{id:2,branch_code:'SUMARE',route_status:'EMPLACAR'},{id:3,branch_code:'LONDRINA',route_status:'EM ROTA'}].map(r=>({...r,is_active:true,route_date:today(),plan_number:String(r.id),city:'Cidade',delivery_count:3}));
  async function v13FetchAll(){if(fail)throw Error('fixture offline');return rows;}
  async function showTab(t){tab=t;}
  function towerRender(){}
  function message(){}
  ${source.slice(homeStart,homeEnd)}
  window.homeFixture={load:loadHome,fail:()=>{fail=true;},tab:()=>tab,notify:()=>{tab='notifications';fail=false;return loadNotifications();}};
 })();`});
 await page.evaluate(()=>homeFixture.load());
 assert.equal(await page.locator('#home-progress-value').textContent(),'50%');
 assert.equal(await page.locator('#home-kpis .home-kpi').first().locator('strong').textContent(),'2');
 assert.equal(await page.locator('#home-branch').isDisabled(),true);
 assert.equal(await page.locator('#home-branch-comparison .branch-v86-card').count(),1);
 assert.equal(await page.locator('#home-branch-comparison .branch-v86-card').getAttribute('data-branch'),'SUMARE');
 assert.equal(await page.locator('#home-shortcuts .home-shortcut').filter({hasText:'Faturamento'}).count(),0);
 await page.locator('.home-prefs summary').click();
 assert.equal(await page.locator('#home-pref-shortcuts .home-pref-row').filter({hasText:'Faturamento'}).count(),0);
 await page.locator('#home-pref-shortcuts .home-pref-row').filter({hasText:'Rotas'}).locator('input').uncheck();
 assert.equal(await page.locator('#home-shortcuts .home-shortcut').filter({hasText:'Rotas'}).count(),0);
 await page.locator('#home-pref-shortcuts .home-pref-row').filter({hasText:'Rotas'}).locator('input').check();
 assert.equal(await page.locator('#home-shortcuts .home-shortcut').filter({hasText:'Rotas'}).count(),1);
 await page.locator('.home-prefs summary').click();

 await page.locator('.home-security summary').click();
 await page.locator('#security-verify').click();
 await page.waitForFunction(()=>document.querySelector('#security-status').textContent.includes('Conta confirmada'));
 assert.match(await page.locator('#security-assurance').textContent(),/convencional/);
 await page.locator('.home-security summary').click();
 assert.equal(await page.locator('#home-alerts .home-alert').filter({hasText:'A emplacar'}).count(),1);
 assert.equal(await page.locator('#home-insights .insight-v87-card').filter({hasText:'Rotas a emplacar'}).count(),1);
 for(const width of [320,390,440,740,1024,1440]){
  await page.setViewportSize({width,height:900});
  const fits=await page.locator('#panel-home').evaluate(p=>{
    const rect=p.getBoundingClientRect();
    return [...p.querySelectorAll('.home-hero,.home-shortcut,.home-kpi,.home-alert,.home-scope select,.branch-v86-card,.insight-v87-card')].every(el=>{const g=el.getBoundingClientRect();return g.left>=rect.left-1&&g.right<=rect.right+1;});
  });
  assert.ok(fits,'Home element bounds '+width);
 }
 await page.evaluate(()=>{homeFixture.fail();return homeFixture.load();});
 assert.equal(await page.locator('#home-progress-value').textContent(),'—');
 assert.match(await page.locator('#home-status').textContent(),/indisponível/);
 await page.evaluate(()=>{for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-notifications');return homeFixture.notify();});
 assert.equal(await page.locator('#notify-list .notify-item').count(),1);
 assert.equal(await page.locator('#notify-sync').isVisible(),false);
 assert.equal(await page.locator('#notification-badge').textContent(),'1');
 for(const width of [320,390,440,740,1024,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.locator('#panel-notifications').evaluate(p=>{const rect=p.getBoundingClientRect();return [...p.querySelectorAll('.notify-item,.notify-filters select')].every(el=>el.getBoundingClientRect().right<=rect.right+1);}), 'Notifications bounds '+width);
 }

 // V8.3 uses the same existing finance aggregates, with fixtures only.
 await page.addStyleTag({content:readFileSync(new URL('../financial-premium-v83.css',import.meta.url),'utf8')});
 await page.evaluate(()=>{for(const p of document.querySelectorAll('.data-panel'))p.classList.toggle('hidden',p.id!=='panel-management');});
 const compareSource=source.slice(source.indexOf('// V8.3 — compare'),source.indexOf('function renderManagement(){'));
 const comparePure=readFileSync(new URL('../lib/financial-premium-v83.mjs',import.meta.url),'utf8').replaceAll('export function','function');
 await page.addScriptTag({content:`(()=>{
  const $=id=>document.getElementById(id);let financeOwner=true;
  ${comparePure}
  const managementKnown=(rows,key)=>rows.length?rows.reduce((n,r)=>n+Number(r[key]),0):null;
  const managementScope=rows=>{const complete=rows.filter(r=>[r.revenue,r.icms,r.total,r.margin].every(v=>v!=null));const revenue=managementKnown(complete,'revenue'),icms=managementKnown(complete,'icms');return {complete,net:revenue==null?null:revenue-icms,margin:managementKnown(complete,'margin')};};
  const managementMoney=v=>String(v),managementPct=v=>String(v)+'%',brDate=v=>v,topNum=n=>String(n);
  ${compareSource}
  const row={branch:'SUMARE',driver:'Exemplo',profile:'VAN',city:'Cidade',revenue:1000,icms:100,total:500,margin:200};
  const current={...row,date:'2026-12-26'},prior={...row,date:'2026-12-25',revenue:750,icms:50,margin:100};
  const wrong={...row,date:'2026-12-25',branch:'LONDRINA',revenue:99999};
  const filters={from:'2026-12-26',to:'2026-12-26',branch:'SUMARE',driver:'Exemplo',profile:'VAN',city:'Cidade'};
  window.fin83Fixture={render:()=>renderManagementComparison([current],[current,prior,wrong],filters),deny:()=>{financeOwner=false;$('management-period-comparison').replaceChildren();renderManagementComparison([current],[current,prior,wrong],filters);}};
 })();`});
 await page.evaluate(()=>fin83Fixture.render());
 assert.equal(await page.locator('.fin83-metric').count(),4);
 assert.match(await page.locator('.fin83-metric').first().textContent(),/Anterior: 700/);
 for(const width of [320,390,440,740,1024,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.locator('#management-period-comparison').evaluate(p=>{const rect=p.getBoundingClientRect();return [...p.querySelectorAll('.fin83-period,.fin83-metric')].every(el=>el.getBoundingClientRect().right<=rect.right+1);}), 'Finance comparison bounds '+width);
 }
 await page.evaluate(()=>fin83Fixture.deny());
 assert.equal(await page.locator('.fin83-metric').count(),0);
 assert.deepEqual(errors,[]);
 if(process.env.SCREENSHOT_PATH)await page.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});
 console.log('Multifilial design regression OK: branch selection, permissions, reload lock, color labels, filter access and 8 viewport widths (320–1440px).');
} finally { await browser.close(); }
