import {branchBreakdown} from './lib/multifilial-v86.mjs?v=8.6.0';
import {sessionTransition,assuranceLabel} from './lib/security-v85.mjs?v=8.5.0';
import {sanitizePreferences,moveShortcut,visibleShortcuts} from './lib/preferences-v84.mjs?v=8.4.0';
import {previousPeriod,financialComparison} from './lib/financial-premium-v83.mjs?v=8.3.0';
import {notificationEntries,syncNotification} from './lib/notifications-v82.mjs?v=8.2.0';
import {homePeriod,homeMetrics,homeGreeting} from './lib/home-v81.mjs?v=8.1.0';
import {financialEvidence} from './lib/financial-intelligence-v76.mjs?v=7.6.0';
import {route360Evidence, uniqueEvidence as route360Unique} from './lib/route360-v74.mjs?v=7.4.0';
import {categories as towerCategories, scopedRoutes as towerScope, analyzeRoutes as towerAnalyze, searchEntries as towerSearch, routeTotals as towerTotals} from './lib/control-tower-v73.mjs?v=7.3.0';
import {buildPaymentPdf} from './lib/quitacao-pdf.mjs';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.8';
const $=id=>document.getElementById(id);let db,tab='import',drivers=[],rows=[],pages={routes:0,sac:0,occurrences:0},totals={routes:0,sac:0,occurrences:0},pending=[],checks=[],nfPending=[],modalSave=()=>{};
const cfg=window.INNOVA_PCD_CONFIG||{};
function message(s,err=false){$('message').textContent=s;$('message').className='msg'+(err?' error':'');}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function norm(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
function today(){return new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});}
function table(head,data){return '<table><thead><tr>'+head.map(x=>`<th>${esc(x)}</th>`).join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+r.map(v=>`<td>${esc(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table>';}
const perfSamples=[];
function perfRecord(name,start,ok){perfSamples.push({name,ms:Math.round(performance.now()-start),ok});if(perfSamples.length>200)perfSamples.shift();}
window.innovaPerformance=()=>perfSamples.map(x=>({...x}));
async function rpc(fn,args={}){const start=performance.now();let ok=false;try{const {data,error}=await db.rpc(fn,args);if(error)throw Error(error.message);ok=true;return data;}finally{perfRecord('rpc:'+fn,start,ok);}}
// V13.18: restaura a sessão antes de carregar dados operacionais.
// Uma falha temporária de RPC não deve devolver o usuário autenticado à tela de login.
let loginTransition=false;
const FINANCE_OWNER_EMAIL='michelbarbosa@innovasl.com.br';
let financeOwner=false;
let coreContext=null;
let sessionIdentity=null,sessionReloading=false;
function securitySessionChanged(){
 if(sessionReloading)return;
 sessionReloading=true;financeOwner=false;coreContext=null;sessionIdentity=null;
 document.body.style.visibility='hidden';
 location.reload();
}

function requireFinanceOwner(){if(!financeOwner)throw Error('Faturamento restrito ao usuário autorizado.');}

async function init(){
 try{
  if(!cfg.supabaseUrl?.startsWith('https://')||!cfg.supabasePublishableKey||cfg.supabasePublishableKey.includes('SUBSTITUIR'))throw Error('Mantenha o config.js já configurado na V4. A chave pública não está preenchida.');
  db=createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage}});
  db.auth.onAuthStateChange((event,session)=>{if(sessionTransition(sessionIdentity,event,session))securitySessionChanged();});
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  if(data?.session?.user){await enter(data.session.user);return;}
  message('Acesse com seu Google corporativo. O acesso por senha permanece temporariamente durante a migração.');
 }catch(e){message('Não foi possível restaurar a sessão: '+e.message,true);}
}
async function enter(user){
 if(loginTransition)return;
 loginTransition=true;
 try{
  if(!String(user?.email||'').toLowerCase().endsWith('@innovasl.com.br')){
   await db.auth.signOut();throw Error('Acesso restrito a contas corporativas @innovasl.com.br.');
  }
  sessionIdentity={id:user.id,email:user.email};
  $('who').textContent=user.email;
  const financeAdmin=String(user.email||'').trim().toLowerCase()===FINANCE_OWNER_EMAIL;
  financeOwner=financeAdmin;
  document.querySelectorAll('#people-nav, [data-tab="billing"], [data-tab="management"], [data-tab="accounts-payable"]').forEach(el=>{el.classList.toggle('hidden',!financeOwner);el.disabled=!financeOwner;});
  $('finance-params-nav').classList.toggle('hidden',!financeAdmin);
  $('login-panel').classList.add('hidden');
  $('main').classList.remove('hidden');
  $('logout').classList.remove('hidden');$('global-search-header').classList.remove('hidden');$('notification-bell').classList.remove('hidden');
  $('message').classList.add('hidden');
  try{await loadCoreContext();}catch(e){message('Não foi possível validar o vínculo da filial: '+e.message,true);}
  // As consultas são independentes da autenticação e não devem forçar novo login.
  try{await refreshMetrics();}catch(e){message('Sessão mantida. Falha ao atualizar indicadores: '+e.message,true);}
  try{homePreferencesLoad(user.id);await showTab(homeLanding());}catch(e){message('Sessão mantida. Falha ao carregar início: '+e.message,true);}
  try{await refreshHealth();}catch(e){console.warn('Saúde do sistema indisponível:',e);}
 }finally{loginTransition=false;}
}
$('login').onclick=async()=>{try{$('login').disabled=true;const {data,error}=await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await enter(data.user);}catch(e){message('Não foi possível entrar: '+e.message,true);}finally{$('login').disabled=false;}};
$('google-login').onclick=async()=>{try{if(!db)throw Error('Supabase não configurado.');const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname,queryParams:{hd:'innovasl.com.br',prompt:'select_account'}}});if(error)throw error;}catch(e){message('Falha ao iniciar Google: '+e.message,true);}};
$('logout').onclick=async()=>{await db.auth.signOut();location.reload();};


// V13.41: indicadores no topo; dados reais da consulta ativa, sem RPC adicional.
const topKpiCache=new Map();
const topKpiTemplates={
 'control-tower':['Rotas consultadas','A emplacar','Data anterior · em aberto','Sem GreenMile','Não embarcaram','Dados a conferir'],
 'import-sources':['Origens cadastradas','Autorizadas','Suspensas','Lotes de rotas','Lotes de notas','Filiais'],
 'driver-catalog':['Motoristas cadastrados','Sumaré','Londrina','Agregados','Spot','Inativos'],
 import:['Rotas cadastradas','Motoristas cadastrados','Disponíveis na data','Programados na data','Novas importações','Falhas de importação'],
 availability:['Motoristas cadastrados','Disponíveis','Indisponíveis','Programados','Inativos','Cadastros pendentes'],
 routes:['Rotas ofertadas','Programadas','A emplacar','Não embarcaram','Peso total','Entregas totais'],
 sac:['Rotas acompanhadas','Em rota','Concluídas','Não embarcaram','Entregas previstas','Ocorrências'],
 occurrences:['Ocorrências nos filtros','Abertas','Encerradas','E-mails com atenção','Em tratativa','Sem envio'],
 'operational-summary':['Rotas consultadas','Programadas','Em rota','Concluídas','Não embarcaram','Entregas previstas'],
 management:['Rotas analisadas','Receita bruta','Receita líquida ICMS','Custo agregado','Margem estimada','Rotas negativas'],
 billing:['Rotas nos filtros','Receita prevista','Custo previsto','Margem estimada','Fretes pendentes','Fretes quitados'],
 recipients:['Destinatários exibidos','Ativos','Inativos','E-mails válidos','Com nome','Sem nome'],
 reasons:['Motivos exibidos','Ativos','Inativos','Utilizações','Com grupo','Sem grupo'],
 'finance-params':['Parâmetros financeiros','Tarifas de cidades','Custos de frete','Pedágios','Parâmetros operacionais','Última atualização']
};
function topKpiRender(t){
 if(t!==tab)return;
 const top=$('innova-top-kpis'), billing=$('billing-stats'), home=$('billing-stats-home');
 top?.classList.toggle('hidden',t==='control-tower'||t==='home'||t==='notifications');
 if(t==='billing'){
  if(top&&billing){top.classList.add('billing-summary-top');top.replaceChildren(billing);}
  return;
 }
 if(home&&billing&&billing.parentElement!==home)home.appendChild(billing);
 top?.classList.remove('billing-summary-top');
 const names=topKpiTemplates[t]||topKpiTemplates.import;
 const vals=topKpiCache.get(t)||[];
 const el=$('innova-top-kpis');if(!el)return;
 const icons=['▤','◉','✓','▣','◷','≋'];
 el.innerHTML=names.map((name,i)=>`<div class="stat"><span class="kpi-icon" aria-hidden="true">${icons[i]}</span><span class="muted">${esc(name)}</span><strong>${esc(vals[i]??'—')}</strong></div>`).join('');
}
function topKpiUpdate(t,values){topKpiCache.set(t,values.map(v=>v==null?'—':String(v)));topKpiRender(t);}
const topNum=n=>Number(n||0).toLocaleString('pt-BR');

async function refreshMetrics(){const day=$('availability-date').value||today();const [a,driverData]=await Promise.all([rpc('pcd_dashboard'),rpc('pcd_v8_drivers',{p_date:day})]);drivers=driverData;if($('metric-routes'))$('metric-routes').textContent=a.total_routes;if($('metric-drivers'))$('metric-drivers').textContent=drivers.length;if($('metric-available'))$('metric-available').textContent=drivers.filter(d=>d.day_status==='DISPONIVEL').length;if($('metric-assigned'))$('metric-assigned').textContent=drivers.filter(d=>d.day_status==='PROGRAMADO').length;topKpiUpdate('import',[topNum(a.total_routes),topNum(drivers.length),topNum(drivers.filter(d=>d.day_status==='DISPONIVEL').length),topNum(drivers.filter(d=>d.day_status==='PROGRAMADO').length),'—','—']);}
async function showTab(t){const start=performance.now();try{return await showTabMeasured(t);}finally{perfRecord('tab:'+t,start,null);}}
async function showTabMeasured(t){if(t!=='accounts-payable'&&$('pay-queue-modal').classList.contains('cp-standalone'))$('pay-queue-modal').classList.add('hidden');if((t==='billing'||t==='management'||t==='accounts-payable')&&!financeOwner){message('Acesso financeiro e gerencial exclusivo do usuário autorizado.',true);return;}if(t==='import-sources'&&coreContext?.role!=='ADMIN'){message('Cadastro de origens restrito à administração.',true);return;}if(t==='finance-params'&&$('finance-params-nav').classList.contains('hidden')){message('Acesso restrito ao administrador.',true);return;}tab=t;topKpiRender(t);document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));document.querySelectorAll('[data-go]').forEach(b=>b.classList.toggle('active',b.dataset.go===t));for(const x of ['home','notifications','control-tower','import','routes','billing','finance-params','availability','driver-catalog','import-sources','sac','protocols','occurrences','recipients','reasons','operational-summary','management','calendar','accounts-payable'])$('panel-'+x).classList.toggle('hidden',x!==t);try{if(t==='home')await loadHome();if(t==='notifications')await loadNotifications();if(t==='control-tower')await loadControlTower();if(t==='operational-summary')await loadOperationalSummary();if(t==='billing')await loadBilling();if(t==='accounts-payable')await payQueueOpen();if(t==='management')await loadManagement();if(t==='finance-params')await loadFinanceParams();if(t==='availability')await loadAvailability();if(t==='driver-catalog')await loadDriverCatalog();if(t==='import-sources')await loadSourceCatalog();if(t==='routes'||t==='sac')await loadRoutes(t);if(t==='occurrences')await loadOccurrences();if(t==='protocols')window.dispatchEvent(new Event('innova-protocols-open'));if(t==='recipients')await loadRecipients();if(t==='reasons')await loadReasons();if(t==='calendar')await loadCalendar();}catch(e){message(e.message,true);}}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
// Compact mobile toolbar labels preserve the complete accessible action names.
function setProgramToolbarLabel(button,full,compact){
 const wide=document.createElement('span');wide.className='program-toolbar-wide';wide.textContent=full;
 const short=document.createElement('span');short.className='program-toolbar-compact';short.textContent=compact;short.setAttribute('aria-hidden','true');
 button.replaceChildren(wide,short);button.setAttribute('aria-label',full);button.title=full;
}
let lastAppliedProgramDates=null;
function programAppliedDateText(applied,routeDate,requestDate){
 if(!applied)return {text:'',pending:false};
 const dateLabel=v=>v?String(v).split('-').reverse().join('/'):'Todas as datas';
 const count=Number(applied.count).toLocaleString('pt-BR');
 const pending=routeDate!==applied.routeDate||requestDate!==applied.requestDate;
 const text=count+' '+(Number(applied.count)===1?'rota':'rotas')+' · '+dateLabel(applied.routeDate)+(applied.requestDate?' · solicitação '+dateLabel(applied.requestDate):'')+(pending?' · Data alterada. Pesquise para atualizar.':'');
 return {text,pending};
}
function renderProgramAppliedDateInfo(){
 const info=$('route-filter-info');if(!info||!lastAppliedProgramDates)return;
 const next=programAppliedDateText(lastAppliedProgramDates,$('route-date').value,$('route-request-date').value);
 info.textContent=next.text;info.classList.toggle('route-filter-pending',next.pending);
}
const programPanel=document.querySelector('#panel-routes');
if(programPanel){
 const filters=programPanel.querySelector('.route-compact-filters');
 setProgramToolbarLabel($('program-pdf'),'Baixar PDF da programação','PDF');
 setProgramToolbarLabel($('londrina-sync-btn'),'Sincronizar Londrina','Sincronizar');
 const toggle=document.createElement('button');toggle.type='button';toggle.className='program-mobile-toggle secondary';setProgramToolbarLabel(toggle,'Filtros adicionais','Filtros');toggle.setAttribute('aria-expanded','false');filters.id='program-route-filters';toggle.setAttribute('aria-controls','program-route-filters');
 programPanel.querySelector('.head .row').append(toggle);
 toggle.onclick=()=>{const expanded=filters.classList.toggle('program-filters-expanded');toggle.setAttribute('aria-expanded',String(expanded));setProgramToolbarLabel(toggle,expanded?'Recolher filtros':'Filtros adicionais',expanded?'Recolher':'Filtros');};
}
let lastAppliedSacQuery=null;
function sacAppliedQueryText(applied,routeDate,requestDate,invoice,search,driver,profile,statuses,branch){
 if(!applied)return {text:'',pending:false};
 const dateLabel=v=>v?String(v).split('-').reverse().join('/'):'Todas as datas';
 const count=Number(applied.count).toLocaleString('pt-BR');
 const pending=routeDate!==applied.routeDate||requestDate!==applied.requestDate||invoice!==applied.invoice||search!==applied.search||driver!==applied.driver||profile!==applied.profile||statuses!==applied.statuses||branch!==applied.branch;
 const carry=Number(applied.carryoverCount)||0;
 return {text:count+' '+(Number(applied.count)===1?'rota':'rotas')+' · '+dateLabel(applied.routeDate)+(applied.requestDate?' · solicitação '+dateLabel(applied.requestDate):'')+(applied.invoice?' · NF '+applied.invoice:'')+(carry?' · '+carry+' '+(carry===1?'remanescente':'remanescentes'):'')+(pending?' · Filtro alterado. Pesquise para atualizar.':''),pending};
}
function renderSacAppliedQueryInfo(){
 const info=$('sac-filter-info');if(!info||!lastAppliedSacQuery)return;
 const next=sacAppliedQueryText(lastAppliedSacQuery,$('sac-date').value,$('sac-request-date').value,$('sac-invoice').value.trim(),$('sac-search').value.trim(),norm($('sac-driver').value),$('sac-profile').value,selectedSACStatuses().slice().sort().join('|'),queryBranch('sac'));
 info.textContent=next.text;info.classList.toggle('route-filter-pending',next.pending);
}
const sacFilters=document.querySelector('#panel-sac .route-compact-filters');
if(sacFilters){
 const toggle=document.createElement('button');toggle.type='button';toggle.className='sac-filter-toggle secondary';setProgramToolbarLabel(toggle,'Filtros adicionais','Filtros');toggle.setAttribute('aria-expanded','false');sacFilters.id='sac-route-filters';toggle.setAttribute('aria-controls','sac-route-filters');document.querySelector('#panel-sac .gm-sac-actions').append(toggle);
 toggle.onclick=()=>{const open=sacFilters.classList.toggle('sac-filters-expanded');setProgramToolbarLabel(toggle,open?'Recolher filtros':'Filtros adicionais',open?'Recolher':'Filtros');toggle.setAttribute('aria-expanded',String(open));};
 sacFilters.addEventListener('input',renderSacAppliedQueryInfo);sacFilters.addEventListener('change',renderSacAppliedQueryInfo);
}


for(const id of ['route-date','route-request-date']){
 const input=$(id);if(!input)continue;
 const wrap=document.createElement('div');wrap.className='program-date-wrap';
 const display=document.createElement('span');display.className='program-date-display';display.setAttribute('aria-hidden','true');
 input.before(wrap);wrap.append(input,display);
 const sync=()=>{display.textContent=input.value?input.value.split('-').reverse().join('/'):'DD/MM/AAAA';};
 input.addEventListener('input',()=>{sync();renderProgramAppliedDateInfo();});input.addEventListener('change',()=>{sync();renderProgramAppliedDateInfo();});
 const descriptor=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
 Object.defineProperty(input,'value',{configurable:true,get(){return descriptor.get.call(this);},set(v){descriptor.set.call(this,v);sync();renderProgramAppliedDateInfo();}});
 sync();
}
for(const id of ['sac-date','sac-request-date']){
 const input=$(id);if(!input)continue;
 const wrap=document.createElement('div');wrap.className='sac-date-wrap';
 const display=document.createElement('span');display.className='sac-date-display';display.setAttribute('aria-hidden','true');
 input.before(wrap);wrap.append(input,display);
 const sync=()=>{display.textContent=input.value?input.value.split('-').reverse().join('/'):'DD/MM/AAAA';};
 input.addEventListener('input',sync);input.addEventListener('change',sync);
 const descriptor=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
 Object.defineProperty(input,'value',{configurable:true,get(){return descriptor.get.call(this);},set(v){descriptor.set.call(this,v);sync();renderSacAppliedQueryInfo();}});
 sync();
}
const sideToggle=$('sidebar-toggle'),cadToggle=$('cadastros-toggle'),cadMenu=$('cadastros-submenu');
sideToggle.onclick=()=>{const collapsed=document.body.classList.toggle('sidebar-collapsed');sideToggle.title=collapsed?'Expandir menu':'Recolher menu';sideToggle.querySelector('span').textContent=collapsed?'Expandir menu':'Recolher menu';};
$('tolls-nav').onclick=()=>message('Cadastro de pedágios: módulo ainda não disponível nesta versão.');
const mobileViewport=window.matchMedia('(max-width:740px)');
cadToggle.onclick=()=>{if(!mobileViewport.matches&&document.body.classList.contains('sidebar-collapsed'))document.body.classList.remove('sidebar-collapsed');const isHidden=cadMenu.classList.toggle('hidden');cadToggle.setAttribute('aria-expanded',String(!isHidden));};

// Mobile navigation uses the existing authorized navigation, not a duplicate menu.
const mobileMenuToggle=$('mobile-menu-toggle'),mobileMenuBackdrop=$('mobile-menu-backdrop'),mobileSidebar=$('main-sidebar'),mobileShell=document.querySelector('.shell');
function setMobileNavigation(open,restoreFocus=true){
 const active=Boolean(open&&mobileViewport.matches&&!$('main').classList.contains('hidden'));
 document.body.classList.toggle('mobile-nav-open',active);
 mobileMenuToggle.setAttribute('aria-expanded',String(active));
 mobileMenuToggle.setAttribute('aria-label',active?'Fechar menu de navegação':'Abrir menu de navegação');
 mobileMenuToggle.querySelector('.mobile-menu-glyph').textContent=active?'×':'☰';
 mobileShell.inert=active;
 if(active){
  const target=mobileSidebar.querySelector('.sidebar-nav button.active:not(.hidden):not(:disabled)')||mobileSidebar.querySelector('.sidebar-nav button:not(.hidden):not(:disabled)');
  target?.focus();
 }else if(restoreFocus&&mobileViewport.matches)mobileMenuToggle.focus();
}
mobileMenuToggle.onclick=()=>setMobileNavigation(!document.body.classList.contains('mobile-nav-open'));
mobileMenuBackdrop.onclick=()=>setMobileNavigation(false);
mobileSidebar.addEventListener('click',event=>{
 if(!document.body.classList.contains('mobile-nav-open'))return;
 const button=event.target.closest('button');if(button?.matches('[data-tab], #people-nav, #tolls-nav'))setMobileNavigation(false);
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.classList.contains('mobile-nav-open')){event.preventDefault();setMobileNavigation(false);}});
const resetMobileNavigation=()=>{if(!mobileViewport.matches)setMobileNavigation(false,false);};
if(mobileViewport.addEventListener)mobileViewport.addEventListener('change',resetMobileNavigation);else mobileViewport.addListener(resetMobileNavigation);

document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>showTab(b.dataset.go));
$('availability-date').value=today();


// Multi-Filial Core: scope is enforced by RPC. UI only reflects user's authorized scope.
async function loadCoreContext(){
 coreContext=null;
 $('core-source-nav').classList.add('hidden');$('core-source-nav').disabled=true;
 for(const id of ['route','sac','ops'])$(id+'-branch-wrap').classList.add('hidden');
 const c=await rpc('pcd_core_context');coreContext=c;
 $('londrina-sync-btn').classList.toggle('hidden',c.role!=='ADMIN');$('londrina-sync-info').classList.toggle('hidden',c.role!=='ADMIN');if(c.role==='ADMIN')void loadLondrinaSyncStatus();
 $('core-source-nav').classList.toggle('hidden',c.role!=='ADMIN');$('core-source-nav').disabled=c.role!=='ADMIN';
 for(const id of ['route','sac','ops']){
  coreBranchOptions($(id+'-branch'),c.branches||[],!!c.can_select_branch);
  if(!c.can_select_branch)$(id+'-branch').value=c.branch_code||'';
  $(id+'-branch-wrap').classList.toggle('hidden',!c.can_select_branch);
  renderBranchButtons(id);
 }
 const scope=c.can_select_branch?'Multifilial':c.branch_code?coreBranchName(c.branch_code):'';
 const operation=document.querySelector('.top-operation');
 operation.setAttribute('aria-label','Operação 3 Corações'+(scope?' · '+scope:''));
 operation.querySelector('.top-operation-place').textContent=scope?'· '+scope:'';
 document.querySelector('.health-location').textContent='3 Corações'+(scope?' · '+scope:'');
}
async function loadLondrinaSyncStatus(){
 if(coreContext?.role!=='ADMIN')return;
 try{const s=await rpc('pcd_core_londrina_sync_status');const last=s.last_run;const at=last?.finished_at?new Date(last.finished_at).toLocaleString('pt-BR'):null;const label=s.scheduled?'Automática a cada 6h':'Automação pausada';$('londrina-sync-info').textContent=label+' · '+(last&&!last.finished_at?'Sincronizando':at?'Última: '+at+(last?.ok?' · OK':' · revisar'):'Sem execução registrada')+' · '+Number(s.pending||0)+' plano(s) aguardando aprovação';}catch(e){$('londrina-sync-info').textContent='Status da sincronização indisponível';}
}
$('londrina-sync-btn').onclick=async()=>{if(coreContext?.role!=='ADMIN')return;const b=$('londrina-sync-btn');b.disabled=true;b.textContent='Sincronizando…';try{const {data,error}=await db.functions.invoke('innova-londrina-mail',{body:{}});if(error||!data)throw Error(error?.message||'Sincronização não confirmada');message('Londrina: '+Number(data.imported||0)+' lote(s) verificado(s), '+Number(data.divergences||0)+' divergência(s), '+Number(data.errors||0)+' erro(s).');await loadLondrinaSyncStatus();await loadRoutes('routes');}catch(e){message(e.message,true);await loadLondrinaSyncStatus();}finally{setProgramToolbarLabel(b,'Sincronizar Londrina','Sincronizar');b.disabled=false;}};
function queryBranch(prefix){return coreContext?.can_select_branch?($(prefix+'-branch').value||null):null;}
for(const p of ['route','sac'])$(p+'-branch').onchange=async()=>{
 const t=p==='route'?'routes':'sac', select=$(p+'-branch');
 if(select.disabled)return;
 select.disabled=true;syncBranchButtons(p);pages[t]=0;
 try{await loadRoutes(t);}catch(e){message(e.message,true);}
 finally{select.disabled=false;syncBranchButtons(p);}
};
let sourceCatalog=null;
async function loadSourceCatalog(){
 sourceCatalog=await rpc('pcd_core_sources_catalog');
 const c=sourceCatalog,rows=c.sources||[];
 coreBranchOptions($('core-source-branch'),c.branches||[]);
 topKpiUpdate('import-sources',[rows.length,rows.filter(x=>x.enabled).length,rows.filter(x=>!x.enabled).length,rows.reduce((n,x)=>n+Number(x.route_batches||0),0),rows.reduce((n,x)=>n+Number(x.invoice_batches||0),0),new Set(rows.map(x=>x.branch_code)).size].map(topNum));
 $('core-source-table').innerHTML=table(['Origem','Filial','Canal','Autorização','Lotes de rotas','Lotes de notas','Ações'],rows.map(x=>[x.sender_email||'Importação existente',coreBranchName(x.branch_code),x.channel==='GMAIL'?'Gmail':'Sumaré · existente',x.enabled?'Autorizada':'Suspensa',x.route_batches,x.invoice_batches,'']));
 $('core-source-table').querySelectorAll('tbody tr').forEach((tr,i)=>{
  const x=rows[i];if(x.channel!=='GMAIL')return;
  const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent=x.enabled?'Suspender':'Autorizar';
  b.onclick=async()=>{if(!confirm((x.enabled?'Suspender':'Autorizar')+' o remetente '+x.sender_email+'? O agendamento da filial não será alterado.'))return;b.disabled=true;try{await rpc('pcd_core_save_source',{p_sender:x.sender_email,p_branch:x.branch_code,p_enabled:!x.enabled});await loadSourceCatalog();message('Origem atualizada.');}catch(e){message(e.message,true);}finally{b.disabled=false;}};
  tr.lastElementChild.append(b);
 });
}
$('core-source-refresh').onclick=()=>loadSourceCatalog().catch(e=>message(e.message,true));
$('core-source-form').onsubmit=async e=>{e.preventDefault();if(coreContext?.role!=='ADMIN')return;const b=$('core-source-save');b.disabled=true;try{await rpc('pcd_core_save_source',{p_sender:$('core-source-email').value,p_branch:$('core-source-branch').value,p_enabled:true});$('core-source-email').value='';await loadSourceCatalog();message('Remetente vinculado à filial.');}catch(e){message(e.message,true);}finally{b.disabled=false;}};

// Shared driver catalog. Identity/name/plate of existing rows is not modified here.
let coreDriverCatalog=null;
const coreBranchName=code=>({SUMARE:'Sumaré / SP',LONDRINA:'Londrina / PR'}[code]||code||'—');
// Visual identity only: never infer or assign a branch to an operational record.
function routeBranchIdentity(row,card,code,desktopLabel=true){
 if(!code)return;
 row.dataset.branch=code;
 const makeLabel=cls=>{const label=document.createElement('span');label.className='branch-label '+cls;label.textContent=coreBranchName(code);return label;};
 const mobileLabel=makeLabel('branch-label-mobile');
 const head=card.querySelector('.program-mobile-head,.sac-native-head');
 if(head)head.prepend(mobileLabel);else card.prepend(mobileLabel);
 if(desktopLabel)row.firstElementChild.append(makeLabel('branch-label-desktop'));
}

// Keep the authorized native select as the single source of truth for each module.
function renderBranchButtons(prefix){
 const select=$(prefix+'-branch'),wrap=$(prefix+'-branch-wrap');
 const old=wrap.querySelector('.branch-switch');if(old)old.remove();
 if(wrap.classList.contains('hidden'))return;
 const group=document.createElement('div');group.className='branch-switch';group.setAttribute('role','group');group.setAttribute('aria-label',select.getAttribute('aria-label')||'Filial');
 const branchOrder=value=>({'':0,SUMARE:1,LONDRINA:2}[value]??3);
 for(const option of Array.from(select.options).sort((a,b)=>branchOrder(a.value)-branchOrder(b.value))){
  const button=document.createElement('button');button.type='button';button.className='branch-option';button.dataset.value=option.value;
  button.textContent=option.value?coreBranchName(option.value):'Todas';
  if(option.value&&!['SUMARE','LONDRINA'].includes(option.value))button.textContent=option.textContent;
  button.onclick=()=>{if(select.disabled||select.value===option.value||option.disabled)return;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));};
  group.append(button);
 }
 select.classList.add('branch-select-native');
 select.parentElement.append(group);
 wrap.classList.add('branch-filter-wrap');
 const filters=wrap.closest('.data-panel')?.querySelector('.route-compact-filters');
 if(filters)filters.before(wrap);
 syncBranchButtons(prefix);
}
function syncBranchButtons(prefix){
 const select=$(prefix+'-branch'),group=$(prefix+'-branch-wrap').querySelector('.branch-switch');
 if(!group)return;
 group.setAttribute('aria-busy',String(select.disabled));
 for(const button of group.querySelectorAll('button')){
  button.setAttribute('aria-pressed',String(button.dataset.value===select.value));
  button.disabled=select.disabled||Array.from(select.options).find(option=>option.value===button.dataset.value)?.disabled===true;
 }
}

function coreBranchOptions(sel,items,all=false){const prev=sel.value;sel.replaceChildren();if(all)sel.add(new Option('Todas',''));for(const b of items)sel.add(new Option(b.name+' / '+b.uf,b.code));if([...sel.options].some(o=>o.value===prev))sel.value=prev;else if(!all&&[...sel.options].some(o=>o.value==='SUMARE'))sel.value='SUMARE';}
async function loadDriverCatalog(){
 const c=await rpc('pcd_core_driver_catalog');coreDriverCatalog=c;
 coreBranchOptions($('core-driver-filter'),c.branches||[],true);coreBranchOptions($('core-driver-branch'),c.branches||[]);
 $('core-driver-form').classList.toggle('hidden',!c.can_edit);renderDriverCatalog();
}
function renderDriverCatalog(){
 const c=coreDriverCatalog;if(!c)return;
 const search=norm($('core-driver-search').value),branch=$('core-driver-filter').value;
 const all=c.drivers||[],shown=all.filter(d=>(!branch||d.home_branch_code===branch)&&(!search||norm(d.name+' '+d.plate).includes(search)));
 topKpiUpdate('driver-catalog',[all.length,all.filter(d=>d.home_branch_code==='SUMARE').length,all.filter(d=>d.home_branch_code==='LONDRINA').length,all.filter(d=>d.category==='AGREGADO').length,all.filter(d=>d.category==='SPOT').length,all.filter(d=>d.base_status==='INATIVO').length].map(topNum));
 $('core-driver-table').innerHTML=table(['Motorista','Placa','Perfil','Categoria','Filial de vínculo','Situação','Ações'],shown.map(d=>[d.name,d.plate,d.profile,d.category,coreBranchName(d.home_branch_code),d.base_status,'']));
 $('core-driver-table').querySelectorAll('tbody tr').forEach((tr,i)=>{
  const d=shown[i];if(!d||!c.can_edit)return;
  const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent='Alterar filial';
  b.onclick=()=>{modal('Alterar filial de vínculo',d.name+' · '+d.plate,'<label for="core-change-branch">Nova filial</label><select id="core-change-branch"></select><p class="note">O histórico das rotas e pagamentos não será alterado.</p>',async()=>{const branch=$('core-change-branch').value;if(!branch)throw Error('Selecione a filial');await rpc('pcd_core_save_driver',{p_branch:branch,p_driver_id:d.id});await loadDriverCatalog();});coreBranchOptions($('core-change-branch'),c.branches||[]);$('core-change-branch').value=d.home_branch_code;};
  tr.lastElementChild.append(b);
 });
}
$('core-driver-refresh').onclick=()=>loadDriverCatalog().catch(e=>message(e.message,true));
$('core-driver-search').oninput=renderDriverCatalog;$('core-driver-filter').onchange=renderDriverCatalog;
$('core-driver-form').onsubmit=async e=>{e.preventDefault();if(!coreDriverCatalog?.can_edit)return;const b=$('core-driver-save');b.disabled=true;try{await rpc('pcd_core_save_driver',{p_branch:$('core-driver-branch').value,p_name:$('core-driver-name').value,p_plate:$('core-driver-plate').value,p_profile:$('core-driver-profile').value,p_category:$('core-driver-category').value});$('core-driver-form').reset();await loadDriverCatalog();await refreshMetrics();message('Motorista cadastrado na base única.');}catch(e){message(e.message,true);}finally{b.disabled=false;}};

async function loadAvailability(){
 drivers=await rpc('pcd_v8_drivers',{p_date:$('availability-date').value});
 const cat=avSelected('availability-category'),profile=avSelected('availability-profile'),status=avSelected('availability-status'),query=norm($('availability-search').value);
 const shown=drivers.filter(d=>(!cat.length||cat.includes(d.category))&&(!profile.length||profile.some(x=>norm(x)===norm(d.profile)))&&(!status.length||status.includes(d.day_status))&&(!query||norm(d.name).includes(query)||norm(d.plate).includes(query)));
 topKpiUpdate('availability',[topNum(shown.length),topNum(shown.filter(d=>d.day_status==='DISPONIVEL').length),topNum(shown.filter(d=>d.day_status==='INDISPONIVEL').length),topNum(shown.filter(d=>d.day_status==='PROGRAMADO').length),topNum(shown.filter(d=>d.base_status==='INATIVO').length),topNum(shown.filter(d=>d.registration_pending).length)]);
 const previous=await loadPreviousRoutes($('availability-date').value);
 const key=availabilitySort.key,dir=availabilitySort.dir;
 shown.sort((a,b)=>{const av=key==='routes_count'?Number(a.routes_count):String(a[key]??'').toLocaleUpperCase('pt-BR');const bv=key==='routes_count'?Number(b.routes_count):String(b[key]??'').toLocaleUpperCase('pt-BR');const v=typeof av==='number'?av-bv:String(av).localeCompare(String(bv),'pt-BR',{numeric:true});return (v||a.name.localeCompare(b.name,'pt-BR'))*dir;});
 $('availability-table').innerHTML=table(['Motorista','Placa','Perfil','Categoria','Status','Status rota anterior','Disponibilidade'],shown.map(d=>[d.registration_pending?d.name+' · PENDENTE':d.name,d.plate,d.profile,d.category,'','','']));
 const columns=['name','plate','profile','category','day_status',null];
 $('availability-table').querySelectorAll('thead th').forEach((th,i)=>{if(i>=columns.length||!columns[i])return;th.style.cursor='pointer';th.title='Clique para ordenar';th.textContent+=(availabilitySort.key===columns[i]?(availabilitySort.dir===1?' ▲':' ▼'):' ↕');th.onclick=()=>{availabilitySort.dir=availabilitySort.key===columns[i]?-availabilitySort.dir:(columns[i]==='routes_count'?-1:1);availabilitySort.key=columns[i];loadAvailability().catch(e=>message(e.message,true));};});
 $('availability-table').querySelectorAll('tbody tr').forEach((tr,i)=>{
  const d=shown[i],statusCell=tr.children[4],cell=tr.lastElementChild;
  if(d.registration_pending){
   const edit=document.createElement('button');edit.type='button';edit.className='av-action';edit.textContent='Completar cadastro';
   edit.style.marginLeft='6px';
   edit.onclick=()=>{
     modal('Completar cadastro do motorista',esc(d.name)+' · cadastro provisório',
       '<label>Nome</label><input id="v1323-name" value="'+esc(d.name)+'">'+
       '<label>Placa</label><input id="v1323-plate" value="'+esc(d.plate)+'">'+
       '<label>Perfil</label><input id="v1323-profile" value="'+esc(d.profile)+'">'+
       '<label>Categoria</label><select id="v1323-category"><option value="SPOT">SPOT</option><option value="AGREGADO">AGREGADO</option></select>',
       async()=>{await rpc('pcd_v1323_complete_driver',{p_driver_id:d.id,p_name:$('v1323-name').value,p_plate:$('v1323-plate').value,p_profile:$('v1323-profile').value,p_category:$('v1323-category').value});await loadAvailability();message('Cadastro complementado.');});
     $('v1323-category').value=d.category;
   };
   tr.children[0].append(edit);
  }

  const old=previous.get(String(d.id))||[];const prevCell=tr.children[5];
  if(old.length){
   const statuses=[...new Set(old.map(r=>routeDisplayStatus(r)))];
   const priority=['EM ROTA','NÃO EMBARCOU','PROGRAMADO','EMPLACAR','CONCLUÍDO'];
   const chosen=priority.find(x=>statuses.includes(x))||statuses[0];
   const btn=document.createElement('button');btn.type='button';btn.className='av-previous-status av-sac-badge '+(chosen==='PROGRAMADO'?'av-sac-programmed':chosen==='EMPLACAR'?'av-sac-toassign':chosen==='NÃO EMBARCOU'?'av-sac-notboarded':chosen==='EM ROTA'?'av-sac-inroute':chosen==='CONCLUÍDO'?'av-sac-completed':'av-sac-other');
   btn.textContent=chosen+(old.length>1?' · '+old.length+' rotas':'');btn.title='Status da rota anterior (SAC). Clique para consultar as rotas.';
   btn.onclick=()=>{modal('Status da rota anterior',d.name+' · '+brDate(old[0].route_date),'<div class="av-prev-details">'+old.map(r=>'<p><b>Plano:</b> '+esc(r.plan_number)+' · <b>Cidade:</b> '+esc(r.city||r.destination||'—')+' · <b>Carregamento:</b> '+esc(brDate(r.loading_on))+' '+esc(r.loading_time||'')+' · <b>Status SAC:</b> '+esc(routeDisplayStatus(r))+'</p>').join('')+'</div>',async()=>{});$('modal-save').classList.add('hidden');};prevCell.append(btn);
  }else prevCell.textContent='—';
  const styles={DISPONIVEL:'available',INDISPONIVEL:'unavailable',PROGRAMADO:'assigned',INATIVO:'inactive'};
  const pill=document.createElement('span');pill.className='av-status '+(styles[d.day_status]||'inactive');pill.textContent=d.day_status;statusCell.append(pill);
  const wrap=document.createElement('div');wrap.className='av-actions';
  for(const [label,next,klass] of [['Disponibilizar','DISPONIVEL','available-action'],['Não disponibilizar','INDISPONIVEL','unavailable-action']]){
   const b=document.createElement('button');b.className='av-action '+klass;b.textContent=label;
   b.disabled=d.base_status==='INATIVO'||Number(d.routes_count)>0||d.day_status===next;
   b.title=Number(d.routes_count)>0?'Motorista já escalado: alteração exige revisão da programação.':d.base_status==='INATIVO'?'Motorista inativo.':'';
   b.onclick=async()=>{try{await rpc('pcd_v8_set_availability',{p_driver_id:d.id,p_date:$('availability-date').value,p_status:next});await loadAvailability();await refreshMetrics();message('Disponibilidade atualizada.');}catch(e){message(e.message,true);}};
   wrap.append(b);
  }
  cell.append(wrap);
 });
}
const availabilitySort={key:'name',dir:1};
function avSelected(id){return [...$(id).querySelectorAll('input:checked')].map(x=>x.value);}
for(const id of ['availability-category','availability-profile','availability-status']){
 const el=$(id);const summary=el.querySelector('summary');
 const update=()=>{const selected=avSelected(id);summary.textContent=selected.length?selected.length===1?el.querySelector('input:checked').parentElement.textContent.trim():selected.length+' selecionados':'Todos';loadAvailability().catch(e=>message(e.message,true));};
 el.querySelectorAll('input').forEach(c=>c.addEventListener('change',update));
 el.querySelector('.av-multi-clear').onclick=()=>{el.querySelectorAll('input').forEach(c=>c.checked=false);update();};
}
async function loadPreviousRoutes(date){
 const result=new Map();if(!date)return result;
 const dt=new Date(date+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()-1);const prev=dt.toISOString().slice(0,10);
 try{
  const first=await rpc('pcd_v8_routes',{p_search:'',p_date:prev,p_limit:100,p_offset:0});
  const total=Number(first.total)||0;const all=[...(first.rows||[])];
  for(let offset=100;offset<total;offset+=100){const next=await rpc('pcd_v8_routes',{p_search:'',p_date:prev,p_limit:100,p_offset:offset});all.push(...(next.rows||[]));}
  for(const r of all){if(String(r.route_date||'').slice(0,10)!==prev||!r.driver_id||norm(r.route_status)==='NAOEMBARCOU')continue;const k=String(r.driver_id);if(!result.has(k))result.set(k,[]);result.get(k).push(r);}
 }catch(e){console.warn('Consulta de rota anterior indisponível:',e);message('Não foi possível consultar as rotas anteriores: '+e.message,true);}
 return result;
}
$('availability-search').addEventListener('input',()=>loadAvailability().catch(e=>message(e.message,true)));$('refresh-availability').onclick=loadAvailability;$('availability-date').onchange=async()=>{await loadAvailability();await refreshMetrics();};

// V13: percorre TODAS as páginas do RPC existente antes de filtrar e totalizar.
// Não soma somente os 50 registros visíveis; não altera o banco.
let v13Filtered=[],v13Loaded=new Set(),routeSort={index:null,dir:-1};
// Performance V1: bounded parallel reads, preserving page order and completeness.
async function perfMap(items, worker, concurrency=4){
 const result=new Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{
  while(next<items.length){const i=next++;result[i]=await worker(items[i]);}
 }));return result;
}
async function v13FetchAll(search,branch=null,routeDate=null){
 const args={p_search:search,p_date:routeDate||null,p_limit:100,p_branch:branch};
 const first=await rpc('pcd_core_routes',{...args,p_offset:0});
 const total=Number(first.total)||0;
 const offsets=Array.from({length:Math.max(0,Math.ceil(total/100)-1)},(_,i)=>(i+1)*100);
 const parts=await perfMap(offsets,async offset=>{
  const part=await rpc('pcd_core_routes',{...args,p_offset:offset});
  if(!Array.isArray(part?.rows)||Number(part.total)!==total)throw Error('Consulta alterada durante a leitura. Atualize e tente novamente.');
  return part.rows;
 });
 const all=[...(first.rows||[]),...parts.flat()];
 if(all.length!==total||new Set(all.map(r=>String(r.id))).size!==total)throw Error('Consulta incompleta ou alterada. Atualize e tente novamente.');
 return all;
}
function v13RenderSummary(data){
 const active=data.filter(r=>routeDisplayStatus(r)!=='NÃO EMBARCOU');
 const sum=(arr,key)=>arr.reduce((n,r)=>n+(Number(r[key])||0),0);
 const opp=active.filter(r=>{const offered=PROFILE_ORDER.indexOf(norm(r.vehicle_profile));const actual=PROFILE_ORDER.indexOf(norm(r.driver_profile||r.assigned_profile||''));return offered>=0&&actual>=0&&actual<offered&&!!r.driver_name;}).length;
 const cards=[['Rotas ofertadas',data.length.toLocaleString('pt-BR')],['Peso total',sum(active,'gross_weight').toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg'],['Entregas totais',sum(active,'delivery_count').toLocaleString('pt-BR')],['Valor mercadoria',sum(active,'merchandise_value').toLocaleString('pt-BR',{style:'currency',currency:'BRL'})],['Oportunidades',opp+' confirmadas'],['Não embarcaram',data.length-active.length]];
 topKpiUpdate('routes',[topNum(data.length),topNum(data.filter(r=>routeDisplayStatus(r)==='PROGRAMADO').length),topNum(data.filter(r=>routeDisplayStatus(r)==='EMPLACAR').length),topNum(data.length-active.length),topNum(sum(active,'gross_weight'))+' kg',topNum(sum(active,'delivery_count'))]);
 $('route-summary').innerHTML=cards.map(([label,value])=>`<div class="v13-card"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('');
 // Sem perfil do motorista retornado pela consulta, a oportunidade permanece conservadora (não presumida).
}
function selectedRouteStatuses(){return [...document.querySelectorAll('#route-status-menu input[type="checkbox"]:checked')].map(x=>x.value);}
function updateRouteStatusLabel(){const a=selectedRouteStatuses();$('route-status-label').textContent=a.length?a.join(', '):'Todos os status';}
document.querySelectorAll('#route-status-menu input[type="checkbox"]').forEach(x=>x.addEventListener('change',()=>{updateRouteStatusLabel();pages.routes=0;loadRoutes('routes').catch(e=>message(e.message,true));}));
$('route-status-clear').onclick=()=>{document.querySelectorAll('#route-status-menu input[type="checkbox"]').forEach(x=>x.checked=false);updateRouteStatusLabel();pages.routes=0;loadRoutes('routes').catch(e=>message(e.message,true));};
function selectedSACStatuses(){return [...document.querySelectorAll('#sac-status-menu input[type="checkbox"]:checked')].map(x=>x.value);}
function updateSACStatusLabel(){const a=selectedSACStatuses();$('sac-status-label').textContent=a.length?a.join(', '):'Todos os status';}
document.querySelectorAll('#sac-status-menu input[type="checkbox"]').forEach(x=>x.addEventListener('change',()=>{updateSACStatusLabel();pages.sac=0;loadRoutes('sac').catch(e=>message(e.message,true));}));
$('sac-status-clear').onclick=()=>{document.querySelectorAll('#sac-status-menu input[type="checkbox"]').forEach(x=>x.checked=false);updateSACStatusLabel();pages.sac=0;loadRoutes('sac').catch(e=>message(e.message,true));};
// Remover apenas a data ISO indevidamente concatenada ao complemento pelo backend.
// Não inferir complemento a partir da data da solicitação.
function routeComplement(r){const raw=String(r.complement??'').trim();return raw.replace(/(?:\s*[·|;,]\s*|\s+)\d{4}-\d{2}-\d{2}\s*$/,'').replace(/^\d{4}-\d{2}-\d{2}$/,'').trim()||'—';}
// V13.8: complemento completo em janela flutuante, sem ampliar a tabela.
let complementPopup=null;
function closeComplementPopup(){if(complementPopup){complementPopup.remove();complementPopup=null;}}
function openComplementPopup(anchor,plan,value,routeId,section){
 closeComplementPopup();
 const pop=document.createElement('div');pop.className='v138-complement-popup';pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Complemento completo do plano '+plan);
 pop.dataset.routeId=String(routeId);pop.dataset.section=section;pop.dataset.rawValue=value==='—'?'':value;
 const heading=document.createElement('div');heading.className='v138-complement-heading';heading.textContent='Complemento · Plano '+(plan||'—');
 const body=document.createElement('div');body.className='v138-complement-body';body.textContent=value;
 const actions=document.createElement('div');actions.className='v138-complement-actions';
 const copy=document.createElement('button');copy.type='button';copy.textContent='Copiar';copy.onclick=async()=>{try{await navigator.clipboard.writeText(value);message('Complemento copiado.');}catch(e){const ta=document.createElement('textarea');ta.value=value;document.body.append(ta);ta.select();const ok=document.execCommand('copy');ta.remove();message(ok?'Complemento copiado.':'Não foi possível copiar.',!ok);}closeComplementPopup();};
 const edit=document.createElement('button');edit.type='button';edit.textContent='Editar / apagar';edit.onclick=()=>{
  const routeId=Number(pop.dataset.routeId);
  const current=pop.dataset.rawValue||'';
  const textArea=document.createElement('textarea');textArea.className='v1352-complement-editor';textArea.rows=4;textArea.maxLength=2000;textArea.value=current;
  body.replaceChildren(textArea);textArea.focus();
  edit.remove();copy.remove();
  const save=document.createElement('button');save.type='button';save.textContent='Salvar';
  save.onclick=async()=>{save.disabled=true;try{
    await rpc('pcd_v1352_set_complement',{p_route_id:routeId,p_complement:textArea.value});
    closeComplementPopup();await loadRoutes(pop.dataset.section||'routes');message('Complemento atualizado.');
  }catch(e){message('Não foi possível salvar complemento: '+e.message,true);save.disabled=false;}};
  actions.prepend(save);
 };
 const close=document.createElement('button');close.type='button';close.textContent='Fechar';close.onclick=closeComplementPopup;
 actions.append(copy,edit,close);pop.append(heading,body,actions);document.body.append(pop);complementPopup=pop;
 const rect=anchor.getBoundingClientRect();const w=pop.offsetWidth,h=pop.offsetHeight;
 pop.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-w-8))+'px';
 pop.style.top=(rect.bottom+8+h<=window.innerHeight?rect.bottom+8:Math.max(8,rect.top-h-8))+'px';
 close.focus();
}
document.addEventListener('pointerdown',e=>{if(complementPopup&&!complementPopup.contains(e.target)&&!e.target.closest('.v138-complement-open'))closeComplementPopup();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeComplementPopup();});
window.addEventListener('scroll',closeComplementPopup,true);
window.addEventListener('resize',closeComplementPopup);
const routeSortFields=[r=>r.plan_number,r=>routeComplement(r),r=>r.route_date,r=>r.loading_on,r=>r.loading_time,r=>r.city,r=>r.gross_weight,r=>r.merchandise_value,r=>r.delivery_count,r=>r.vehicle_profile,r=>r.driver_name,r=>r.plate,r=>routeDisplayStatus(r),r=>v13Loaded.has(Number(r.id))?1:0,r=>r.gm_status];
function sortRouteRows(rows){if(routeSort.index===null)return rows;const key=routeSortFields[routeSort.index];return rows.sort((a,b)=>{const x=key(a),y=key(b);const numeric=[6,7,8,13].includes(routeSort.index);const cmp=numeric?(Number(x||0)-Number(y||0)):String(x??'').localeCompare(String(y??''),'pt-BR',{numeric:true,sensitivity:'base'});return (cmp||String(a.plan_number).localeCompare(String(b.plan_number),'pt-BR',{numeric:true}))*routeSort.dir;});}
// V18: painel analítico exploratório. Consultas somente leitura; não é avaliação disciplinar.
let opsSort={key:'rate',dir:-1},opsRows=[],opsDetailRows=[],opsBusy=false,opsLastApplied=null,opsPeriodInitialized=false,opsSelectedPeriod=null;
const opsColumns=[['name','Motorista'],['routes','Rotas'],['deliveries','Entregas únicas'],['completed','Concluídas*'],['rate','Conclusão'],['weight','Peso base (kg)'],['occurrences','Insucessos SAC'],['km','KM estimados']];
const opsFmt=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:1});
const opsBranchCode=r=>String(r.branch_code||'');
const opsBranchName=code=>code?coreBranchName(code):'Sem filial informada';
function opsPeriodBounds(key,now){
 if(key==='today')return [now,now];
 if(key==='month')return [now.slice(0,7)+'-01',now];
 if(key==='all')return ['',''];
 if(key==='week'){const d=new Date(now+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-6);return [d.toISOString().slice(0,10),now];}
 return null;
}
function opsCurrentFilters(){
 return {start:$('ops-date-start').value,end:$('ops-date-end').value,profile:norm($('ops-profile').value),driver:norm($('ops-driver').value),branch:queryBranch('ops')||(!coreContext?.can_select_branch?coreContext?.branch_code||null:null)};
}
function opsDateLabel(start,end){
 return start&&end?brDate(start)+' a '+brDate(end):start?'Desde '+brDate(start):end?'Até '+brDate(end):'Todas as datas';
}
function opsSyncFilterUI(){
 const current=opsCurrentFilters(),now=today();
 const buttons=[...document.querySelectorAll('#panel-operational-summary [data-ops-period]')];
 const matches=buttons.filter(b=>{const p=opsPeriodBounds(b.dataset.opsPeriod,now);return !!p&&current.start===p[0]&&current.end===p[1];}).map(b=>b.dataset.opsPeriod);
 opsSelectedPeriod=matches.includes(opsSelectedPeriod)?opsSelectedPeriod:matches.includes('month')?'month':matches[0]||null;
 for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.opsPeriod===opsSelectedPeriod));
 for(const id of ['ops-date-start','ops-date-end']){
  const input=$(id),display=input.parentElement.querySelector('.ops-date-display');
  if(display)display.textContent=input.value?brDate(input.value):'DD/MM/AAAA';
 }
 const pending=opsLastApplied&&Object.keys(current).some(k=>current[k]!==opsLastApplied[k]);
 $('ops-draft-info').textContent=pending?'Filtros alterados. Aplique para atualizar os indicadores.':'';
 syncBranchButtons('ops');
}
function opsSetBusy(busy){
 opsBusy=busy;
 for(const id of ['ops-branch','ops-date-start','ops-date-end','ops-profile','ops-driver','ops-filter','ops-refresh'])$(id).disabled=busy;
 for(const b of document.querySelectorAll('#panel-operational-summary [data-ops-period]'))b.disabled=busy;
 $('ops-results').setAttribute('aria-busy',String(busy));syncBranchButtons('ops');
}
function opsSortDrivers(rows,key,dir){
 return [...rows].sort((a,b)=>{
  const x=key==='perTrip'?opsDriverPerTrip(a):key==='km'&&!a.kmCovered?null:a[key],y=key==='perTrip'?opsDriverPerTrip(b):key==='km'&&!b.kmCovered?null:b[key];
  if(x==null||y==null)return x==null&&y==null?a.name.localeCompare(b.name,'pt-BR'):x==null?1:-1;
  const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'pt-BR',{numeric:true,sensitivity:'base'});
  return c*dir||(key==='rate'?((b.deliveries||0)-(a.deliveries||0)):0)||a.name.localeCompare(b.name,'pt-BR');
 });
}
function opsRate(completed,deliveries){
 return completed==null||!deliveries?null:100*completed/deliveries;
}
function opsEstimatedKm(route,cities,distByCity){
 // The legacy distance table belongs to Sumaré; never reuse it across origins.
 if(opsBranchCode(route)!=='SUMARE')return null;
 const valid=cities.map(c=>distByCity.get(c)).filter(v=>Number.isFinite(v)&&v>0);
 return valid.length?2*Math.max(...valid):null;
}
function opsBranchStat(map,code){
 if(!map.has(code))map.set(code,{code,routes:0,executed:0,deliveries:0,completed:0,occurrences:0,km:0,kmCovered:0});
 return map.get(code);
}
function opsBranchSummary(data){
 const map=new Map();for(const r of data)opsBranchStat(map,opsBranchCode(r)).routes++;return map;
}
function opsRenderBranchComparison(map,selected,warning){
 const host=$('ops-branch-comparison');
 const cards=[...map.values()].sort((a,b)=>({'SUMARE':0,'LONDRINA':1}[a.code]??2)-({'SUMARE':0,'LONDRINA':1}[b.code]??2));
 if(selected||cards.length<2){host.innerHTML='';return;}
 const metric=(label,value,tone='')=>`<div class="ops-branch-metric" data-tone="${tone}"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
 host.innerHTML=`<section class="ops-comparison" aria-label="Comparativo por filial"><h2>Produtividade por filial</h2><div class="ops-branch-cards">${cards.map(g=>{
  const rate=warning?null:opsRate(g.completed,g.deliveries);
  return `<article class="ops-branch-card" data-branch="${esc(g.code)}"><div class="ops-branch-head"><h3>${esc(opsBranchName(g.code))}</h3><span>${opsFmt(g.routes)} rotas</span></div><div class="ops-branch-grid">${metric('Viagens executadas',opsFmt(g.executed))}${metric('Entregas únicas',opsFmt(g.deliveries))}${metric('Concluídas*',warning?'—':opsFmt(g.completed),!warning&&g.completed>0?'positive':'')}${metric('Taxa de conclusão',rate==null?'—':opsFmt(rate)+'%',rate===100?'positive':'')}${metric('Insucessos SAC',warning?'—':opsFmt(g.occurrences),!warning&&g.occurrences?'warning':'')}${metric('KM estimados',g.kmCovered?opsFmt(g.km):'—')}</div><div class="ops-branch-coverage">KM: ${opsFmt(g.kmCovered)} / ${opsFmt(g.executed)} viagens com distância</div></article>`;
 }).join('')}</div></section>`;
}
function opsDriverBranches(r){
 return [...(r.branches||[])].map(code=>`<span class="ops-branch-badge" data-branch="${esc(code)}">${esc(opsBranchName(code))}</span>`).join('');
}
function opsDriverDetailRows(key){
 return opsDetailRows.filter(x=>x.driverKey===key).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
}
function opsDriverTripsTable(rows){
 const fields=['Data','Filial','Plano','Status','Entregas da rota','Peso (kg)','Destino','KM ida e volta'];
 if(!rows.length)return '<p class="ops-empty">Nenhuma viagem neste recorte.</p>';
 return `<div class="scroll"><table class="ops-detail-table"><thead><tr>${fields.map(l=>`<th>${l}</th>`).join('')}</tr></thead><tbody>${rows.map(x=>`<tr data-branch="${esc(x.branch)}">${[brDate(x.date),opsBranchName(x.branch),x.plan,x.status,opsFmt(x.deliveries),opsFmt(x.weight),x.city,x.km==null?'—':opsFmt(x.km)].map((v,i)=>`<td data-ops-label="${fields[i]}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
// V7.5 — context for the existing gerencial rate; no ranking score adjustment.
function opsDriverPerTrip(r){return Number.isFinite(r.deliveries)&&Number.isFinite(r.routes)&&r.routes>0?r.deliveries/r.routes:null;}
function opsDriverWeekly(rows){
 const weeks=new Map();
 for(const r of rows){
  const day=String(r.date||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
  const dt=new Date(day+'T00:00:00Z');if(!Number.isFinite(dt.getTime())||dt.toISOString().slice(0,10)!==day)continue;
  dt.setUTCDate(dt.getUTCDate()-((dt.getUTCDay()+6)%7));
  const monday=dt.toISOString().slice(0,10);weeks.set(monday,(weeks.get(monday)||0)+1);
 }
 return [...weeks].sort((a,b)=>b[0].localeCompare(a[0]));
}
function opsDriverInsight(r,rows){
 const ratio=opsDriverPerTrip(r),weeks=opsDriverWeekly(rows),max=Math.max(1,...weeks.map(x=>x[1]));
 const profiles=[...new Set(rows.map(x=>String(x.profile||'').trim()).filter(Boolean))].sort();
 return `<section class="ops-v75-insight"><h3>Produtividade no recorte</h3><div class="ops-v75-metrics"><div><small>Entregas atribuídas por viagem</small><strong>${ratio==null?'—':opsFmt(ratio)}</strong></div><div><small>Base da taxa gerencial</small><strong>${opsFmt(r.deliveries)} entregas</strong></div><div><small>Perfil ofertado</small><strong>${esc(profiles.join(' · ')||'Não informado')}</strong></div></div><p class="muted">Entregas únicas são atribuídas ao motorista da primeira execução da família; viagens de continuidade são contadas para quem as executou. Compare motoristas no mesmo período, filial e perfil. A taxa não mede pontualidade.</p><h3>Viagens por semana</h3>${weeks.length?'<div class="ops-v75-weeks">'+weeks.map(([day,count])=>`<div><span>${esc(brDate(day))}</span><span class="ops-v75-track" aria-hidden="true"><i style="width:${count/max*100}%"></i></span><strong>${count}</strong></div>`).join('')+'</div>':'<p class="muted">Nenhuma viagem com data válida.</p>'}</section>`;
}

function opsMobileDriverCard(r,i){
 const known=Number.isFinite(r.rate),value=known?opsFmt(r.rate)+'%':'—';
 const bar=known?Math.max(0,Math.min(100,r.rate)):0;
 const tone=!known?'unknown':r.rate===100?'positive':'neutral';
 const metric=(label,v,tone='')=>`<div class="ops-v72-extra-metric" data-tone="${tone}"><span>${esc(label)}</span><strong>${esc(v)}</strong></div>`;
 const fmt=v=>v==null?'—':opsFmt(v);
 return `<details class="ops-v72-driver" data-ops-driver-key="${esc(r.key)}" data-tone="${tone}">
 <summary class="ops-v72-driver-summary"><span class="ops-v72-summary-head"><span class="ops-v72-rank">#${i+1}</span><span class="ops-v72-driver-identity"><span class="ops-v72-name">${esc(r.name)}</span><span class="ops-v72-branches">${opsDriverBranches(r)}</span></span><span class="ops-v72-score"><strong>${esc(value)}</strong><span>${known?'Conclusão*':'Sem apuração'}</span>${known&&r.deliveries<10?'<span class="ops-v75-small-base">Base reduzida</span>':''}</span><span class="ops-v72-chevron" aria-hidden="true">⌄</span></span>
 <span class="ops-v72-summary-foot"><span class="ops-v72-counts"><span><strong>${fmt(r.routes)}</strong> rotas</span><span><strong>${fmt(r.deliveries)}</strong> entregas</span></span><span class="ops-v72-progress" aria-hidden="true"><span style="width:${bar}%"></span></span></span></summary>
 <div class="ops-v72-expanded"><div class="ops-v72-extra-grid">${metric('Entregas concluídas*',fmt(r.completed),r.completed>0?'positive':'')}${metric('Insucessos SAC',fmt(r.occurrences),r.occurrences>0?'warning':'')}${metric('Peso base (kg)',fmt(r.weight))}${metric('KM estimados',r.kmCovered?fmt(r.km):'—')}</div><p class="ops-v72-coverage">Distância disponível: ${fmt(r.kmCovered)} / ${fmt(r.routes)} viagens.</p><h3>Viagens no período</h3><div class="ops-v72-trips"></div></div></details>`;
}
function opsRenderDrivers(){
 const volume=$('ops-volume-filter'),min=Number(volume?.value||0);
 const sorted=opsSortDrivers(opsRows.filter(r=>(r.deliveries||0)>=min),opsSort.key,opsSort.dir);
 if(volume)volume.onchange=()=>{opsRenderDrivers();$('ops-detail').classList.add('hidden');};
 const display=(r,k)=>k==='name'?esc(r.name):r[k]===null?'—':k==='rate'?`<span class="ops-rate"><i style="width:${Math.max(0,Math.min(100,r.rate||0))}%"></i></span>${opsFmt(r.rate)}%`:k==='km'?r.kmCovered?`${opsFmt(r.km)} <small class="ops-secondary">${r.kmCovered}/${r.routes} viagens</small>`:'—':opsFmt(r[k]);
 const host=$('ops-drivers');
 if(!sorted.length)host.innerHTML='<p class="ops-empty">Nenhuma viagem executada neste recorte.</p>';
 else host.innerHTML='<div class="ops-v72-mobile-list">'+sorted.map(opsMobileDriverCard).join('')+'</div><table class="ops-ranking"><thead><tr><th class="ops-rank-number">#</th>'+opsColumns.map(([k,l])=>`<th aria-sort="${opsSort.key===k?(opsSort.dir===-1?'descending':'ascending'):'none'}"><button type="button" class="ops-sort" data-ops-sort="${k}">${esc(l)} <span>${opsSort.key===k?(opsSort.dir===-1?'↓':'↑'):'↕'}</span></button></th>`).join('')+'</tr></thead><tbody>'+sorted.map((r,i)=>`<tr class="ops-driver-row"><td class="ops-rank-number">${i+1}</td>`+opsColumns.map(([k,l])=>`<td data-ops-label="${esc(l)}">${k==='name'?`<div class="ops-driver-name"><button type="button" class="ops-driver-link" data-ops-detail="${esc(r.key)}">${display(r,k)}</button><div class="ops-driver-branches">${opsDriverBranches(r)}</div></div>`:display(r,k)}</td>`).join('')+'</tr>').join('')+'</tbody></table>';
 const select=$('ops-sort-select');if(!select.options.length)for(const [k,label] of [['rate','Performance (%)'],['routes','Quantidade de rotas'],['deliveries','Entregas únicas'],['perTrip','Entregas atribuídas por viagem'],...opsColumns.filter(([k])=>!['rate','routes','deliveries'].includes(k))])select.add(new Option(label,k));
 select.value=opsSort.key;
 const dir=$('ops-sort-dir');dir.textContent=opsSort.dir===-1?'↓ Decrescente':'↑ Crescente';dir.setAttribute('aria-label',opsSort.dir===-1?'Ordem decrescente; alterar para crescente':'Ordem crescente; alterar para decrescente');
 select.onchange=()=>{opsSort={key:select.value,dir:select.value==='name'?1:-1};opsRenderDrivers();};
 dir.onclick=()=>{opsSort.dir*=-1;opsRenderDrivers();};
 host.querySelectorAll('[data-ops-sort]').forEach(b=>b.onclick=()=>{const k=b.dataset.opsSort;opsSort={key:k,dir:opsSort.key===k?-opsSort.dir:(k==='name'?1:-1)};opsRenderDrivers();});
 host.querySelectorAll('[data-ops-detail]').forEach(b=>b.onclick=()=>opsRenderDetail(b.dataset.opsDetail));
 const cards=[...host.querySelectorAll('.ops-v72-driver')];
 for(const card of cards)card.addEventListener('toggle',()=>{
  if(!card.open)return;
  for(const peer of cards)if(peer!==card&&peer.open)peer.open=false;
  const detail=card.querySelector('.ops-v72-trips');
  if(!detail.dataset.loaded){const driver=opsRows.find(r=>r.key===card.dataset.opsDriverKey),trips=opsDriverDetailRows(card.dataset.opsDriverKey);detail.innerHTML=(driver?opsDriverInsight(driver,trips):'')+opsDriverTripsTable(trips);detail.dataset.loaded='true';}
 });
}
function opsRenderDetail(key){
 const r=opsRows.find(x=>x.key===key),box=$('ops-detail');if(!r)return;
 box.classList.remove('hidden');
 box.innerHTML=`<div class="ops-detail-head"><div><h3>${esc(r.name)} · rotas do período</h3><p>Entregas únicas e insucessos consolidados por família de rotas.</p></div><button type="button" class="secondary" id="ops-detail-close">Fechar</button></div>${opsDriverInsight(r,opsDriverDetailRows(key))}${opsDriverTripsTable(opsDriverDetailRows(key))}`;
 $('ops-detail-close').onclick=()=>box.classList.add('hidden');box.scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function opsFetchPages(tableName,columns,filter=null){
 const out=[];for(let from=0;from<100000;from+=1000){let q=db.from(tableName).select(columns).range(from,from+999);if(filter)q=filter(q);const {data,error}=await q;if(error)throw Error(tableName+': '+error.message);out.push(...(data||[]));if(!data||data.length<1000)break;}return out;
}
async function loadOperationalSummary(){
 if(opsBusy)return;
 if(!opsPeriodInitialized){
  opsPeriodInitialized=true;const p=opsPeriodBounds('month',today());[$('ops-date-start').value,$('ops-date-end').value]=p;
 }
 const applied=opsCurrentFilters(),{start,end,profile,driver,branch}=applied,info=$('ops-info'),results=$('ops-results'),context=coreContext;
 const scope=branch?opsBranchName(branch):context?.can_select_branch?'Todas as filiais':'Filiais autorizadas';
 opsSyncFilterUI();
 if(start&&end&&start>end){results.classList.add('hidden');info.textContent='A data inicial não pode ser posterior à final.';throw Error(info.textContent);}
 $('ops-detail').classList.add('hidden');opsSetBusy(true);
 info.textContent='Consultando '+scope+' · '+opsDateLabel(start,end)+'…';
 try{
  // Keep the full authorized route set for continuity ancestry; filter only the analysis population.
  const all=await v13FetchAll('');
  if(coreContext!==context)return;
  const data=all.filter(r=>(!branch||opsBranchCode(r)===branch)&&(!start||String(r.route_date||'').slice(0,10)>=start)&&(!end||String(r.route_date||'').slice(0,10)<=end)&&(!profile||norm(r.vehicle_profile)===profile)&&(!driver||norm(r.driver_name).includes(driver)));
  const branchStats=opsBranchSummary(data),profileStats=new Map();
  for(const r of data)opsBranchStat(profileStats,r.vehicle_profile||'Sem perfil').routes++;
  const executed=data.filter(r=>r.driver_name&&['CONCLUIDO','CONTINUARROTA'].includes(norm(r.route_status))&&norm(routeDisplayStatus(r))!=='NAOEMBARCOU');
  // Show confirmed route metrics immediately; dependent metrics remain pending.
  $('ops-kpis').innerHTML=[['Rotas consultadas',opsFmt(data.length)],['Viagens executadas',opsFmt(executed.length)],['Entregas únicas','…'],['Taxa de conclusão','…'],['Entregas concluídas*','…'],['Insucessos SAC','…'],['Motoristas em execução',opsFmt(new Set(executed.map(r=>norm(r.driver_name))).size)],['KM estimados','…']].map(([label,value])=>'<div class="ops-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>Atualizando indicadores</small></div>').join('');
  for(const id of ['ops-route-state','ops-status','ops-profiles','ops-client-ranking','ops-drivers'])$(id).textContent='';
  $('ops-detail').classList.add('hidden');
  // Hide stale branch comparisons while the selected scope is being recalculated.
  opsRenderBranchComparison(new Map(),branch,'Consulta em andamento');
  results.classList.remove('hidden');
  info.textContent='Rotas carregadas · Calculando entregas e histórico SAC…';
  const allById=new Map(all.map(r=>[String(r.id),r]));
  function rootOf(r){let cur=r;const seen=new Set();while(cur.parent_route_id&&!seen.has(String(cur.id))){seen.add(String(cur.id));const parent=allById.get(String(cur.parent_route_id));if(!parent)break;cur=parent;}return cur;}
  const rootIds=new Set(executed.map(r=>String(rootOf(r).id)));
  const families=new Map();for(const r of executed){const root=rootOf(r),key=String(root.id);if(!families.has(key))families.set(key,{root,routes:[]});families.get(key).routes.push(r);}
  const plans=[...new Set([...families.values()].flatMap(f=>[f.root,...f.routes].map(r=>String(r.plan_number||'').trim()).filter(Boolean)))];
  const invoiceParts=[];for(let i=0;i<plans.length;i+=50)invoiceParts.push(plans.slice(i,i+50));const invoices=[];for(let i=0;i<invoiceParts.length;i+=4){const batches=await Promise.all(invoiceParts.slice(i,i+4).map(part=>opsFetchPages('pcd_v8_invoices','id,plan_number,invoice_number,customer_code,customer_name,city',q=>q.in('plan_number',part))));for(const batch of batches)invoices.push(...batch);}
  const invoiceByPlan=new Map();for(const inv of invoices){const key=String(inv.plan_number||'').trim();if(!invoiceByPlan.has(key))invoiceByPlan.set(key,[]);invoiceByPlan.get(key).push(inv);}
  // Ocorrências encerradas ou abertas podem indicar insucesso; penalizar apenas encerramento REENTREGA/DEVOLUÇÃO.
  // Ocorrências são opcionais para o resumo: falhas de permissão não podem ocultar os indicadores de rotas.
  // O SAC já utiliza a RPC autenticada pcd_v9_list_occurrences. A tabela física
  // pode não conceder SELECT ao usuário da interface; reutilizar a RPC em vez de
  // exigir privilégios adicionais no banco. Não ocultar erros nem fabricar zeros.
  const occ=[];let occurrenceWarning='',occurrenceSource='RPC SAC';
  const normalizedPlans=[...new Map(plans.map(p=>[norm(p),p])).values()];
  const failedPlans=[];let cursor=0;
  const opsReadRetry=async(name,args)=>{for(let attempt=0;;attempt++){try{return await rpc(name,args);}catch(e){if(attempt>=2||!/load failed|fetch|network|timeout|502|503|504/i.test(String(e.message||e)))throw e;await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));}}};
  const worker=async()=>{
   while(cursor<normalizedPlans.length){
    const plan=normalizedPlans[cursor++];
    try{
     const rows=await opsReadRetry('pcd_v9_list_occurrences',{p_plan:plan});
     if(!Array.isArray(rows))throw Error('Resposta SAC não é uma lista');
     for(const row of rows){
      occ.push({...row,plan_number:row.plan_number||plan,
       id:row.id??row.occurrence_id,
       customer_code:row.customer_code??row.recipient_code??'',
       customer_name:row.customer_name??row.recipient_name??'',
       status:row.status??row.occurrence_status??'',
       closing_result:row.closing_result??row.closure_result??''});
     }
    }catch(e){failedPlans.push(plan+': '+e.message);}
   }
  };
  await Promise.all(Array.from({length:Math.min(4,normalizedPlans.length)},()=>worker()));
  if(failedPlans.length){
   occurrenceWarning='Consulta SAC incompleta: '+failedPlans.length+' de '+normalizedPlans.length+' planos sem leitura. '+failedPlans[0];
  }
  // V18.4: a listagem SAC pode omitir o resultado de encerramento.
  // Consultar o histórico da própria ocorrência (RPC já utilizada na Gestão SAC)
  // para obter status e closing_result, sem acesso direto à tabela protegida.
  const needsHistory=occ.filter(o=>Number.isSafeInteger(Number(o.id))&&Number(o.id)>0&&(!o.status||(norm(o.status)==='ENCERRADA'&&!o.closing_result)));
  const historyFailures=[];let historyCursor=0;
  const historyWorker=async()=>{
   while(historyCursor<needsHistory.length){
    const o=needsHistory[historyCursor++];
    try{
     const h=await opsReadRetry('pcd_v92_history',{p_occurrence_id:Number(o.id)});
     if(!h||typeof h!=='object')throw Error('Histórico sem dados');
     o.status=h.status??h.occurrence?.status??o.status;
     o.closing_result=h.closing_result??h.occurrence?.closing_result??o.closing_result;
     if(norm(o.status)==='ENCERRADA'&&!o.closing_result)throw Error('Resultado de encerramento ausente');
    }catch(e){historyFailures.push('OC-'+String(o.id).padStart(6,'0')+': '+e.message);}
   }
  };
  await Promise.all(Array.from({length:Math.min(4,needsHistory.length)},()=>historyWorker()));
  if(historyFailures.length){
   occurrenceWarning=[occurrenceWarning,'Histórico SAC incompleto: '+historyFailures.length+' ocorrência(s). '+historyFailures[0]].filter(Boolean).join(' · ');
  }
  // Uma lista vazia pode ser legítima: não equivale a falha de permissão.
  // A conferência de OC-000025 usa a mesma RPC do SAC, sem consultas diretas à tabela.
  let oc25Diagnostic='';
  if(normalizedPlans.some(p=>norm(p)==='6103358037')){
   const item=occ.find(o=>Number(o.id)===25);
   oc25Diagnostic=item?'OC-000025 localizada no SAC ('+String(item.closing_result||item.status||'sem resultado')+')':'OC-000025 não retornou pela RPC do plano 6103358037';
  }
  const occByPlan=new Map();for(const o of occ){const key=norm(o.plan_number);if(!occByPlan.has(key))occByPlan.set(key,[]);occByPlan.get(key).push(o);}
  // Distâncias já cadastradas na tabela de faixas da operação. Selecionar por cidade, sem estimar geografia inexistente.
  let distances=[],distanceWarning='';if(executed.some(r=>opsBranchCode(r)==='SUMARE')){try{distances=await opsFetchPages('pcd_billing_city_rates','city,distance_km');}catch(e){distanceWarning='Distâncias não disponíveis: '+e.message;}}
  const distByCity=new Map();for(const d of distances){const key=norm(d.city),km=Number(d.distance_km);if(key&&Number.isFinite(km)&&km>0&&!distByCity.has(key))distByCity.set(key,km);}
  const groups=new Map(),clientStats=new Map(),detailRows=[];
  for(const [rootKey,f] of families){
   const root=f.root,rootPlan=String(root.plan_number||'').trim();const familyPlans=[...new Set([root,...f.routes].map(r=>String(r.plan_number||'').trim()).filter(Boolean))];
   const familyInvoices=[...new Map(familyPlans.flatMap(p=>invoiceByPlan.get(p)||[]).map(i=>[String(i.id),i])).values()];
   const customers=new Map();for(const i of familyInvoices){const code=String(i.customer_code||'').trim()||'SEM CÓDIGO';if(!customers.has(code))customers.set(code,{code,name:i.customer_name||'',cities:new Set(),invoices:new Set()});customers.get(code).invoices.add(String(i.invoice_number||i.id));if(i.city)customers.get(code).cities.add(norm(i.city));}
   const expected=Math.max(Number(root.delivery_count)||0,customers.size);
   const familyOcc=[...new Map(familyPlans.flatMap(p=>occByPlan.get(norm(p))||[]).map(o=>[String(o.id),o])).values()];
   const bad=familyOcc.filter(o=>norm(o.status)==='ENCERRADA'&&['REENTREGA','DEVOLUCAOTOTAL','DEVOLUCAOPARCIAL','DEVOLUCAO'].includes(norm(o.closing_result)));
   const badCodes=new Set(bad.map(o=>String(o.customer_code||'').trim()).filter(Boolean));
   // Cada cliente com insucesso conta uma entrega afetada; sem código, usar limite conservador por ocorrência.
   const affected=Math.min(expected,Math.max(badCodes.size,bad.filter(o=>!String(o.customer_code||'').trim()).length+badCodes.size));
   const completed=occurrenceWarning?null:Math.max(0,expected-affected);
   // A família é atribuída ao motorista da primeira execução; viagens posteriores contam ao respectivo condutor.
   const first=[...f.routes].sort((a,b)=>String(a.route_date).localeCompare(String(b.route_date)))[0];
   const firstKey=first.driver_id?'id:'+first.driver_id:'name:'+norm(first.driver_name);
   for(const r of f.routes){
    const key=r.driver_id?'id:'+r.driver_id:'name:'+norm(r.driver_name);let g=groups.get(key);if(!g){g={key,name:String(r.driver_name).trim(),routes:0,deliveries:0,completed:0,rate:0,weight:0,occurrences:0,km:0,kmCovered:0,branches:new Set()};groups.set(key,g);}g.routes++;const code=opsBranchCode(r);g.branches.add(code);const branchStat=opsBranchStat(branchStats,code);branchStat.executed++;opsBranchStat(profileStats,r.vehicle_profile||'Sem perfil').executed++;
    // Cada rota: distância do destino mais distante identificado, ida e volta.
    const routeInvoices=invoiceByPlan.get(String(r.plan_number||'').trim())||[];
    const cities=[...routeInvoices.map(i=>norm(i.city)),norm(r.city)].filter(Boolean);
    const km=opsEstimatedKm(r,cities,distByCity);
    if(km!=null){g.km+=km;g.kmCovered++;branchStat.km+=km;branchStat.kmCovered++;}
    detailRows.push({driverKey:key,branch:code,date:r.route_date,plan:r.plan_number,status:r.route_status,profile:r.vehicle_profile,deliveries:r.delivery_count,weight:r.gross_weight,city:r.city||routeInvoices.map(i=>i.city).filter(Boolean).join(', '),km});
   }
   let g=groups.get(firstKey);if(!g)continue;g.deliveries+=expected;if(completed!==null)g.completed+=completed;g.occurrences+=affected;g.weight+=Number(root.gross_weight)||0;
   const familyBranch=opsBranchStat(branchStats,opsBranchCode(first));familyBranch.deliveries+=expected;if(completed!==null)familyBranch.completed+=completed;familyBranch.occurrences+=affected;
   const familyProfile=opsBranchStat(profileStats,first.vehicle_profile||'Sem perfil');familyProfile.deliveries+=expected;if(completed!==null)familyProfile.completed+=completed;familyProfile.occurrences+=affected;
   for(const c of customers.values()){
    let stat=clientStats.get(c.code);if(!stat){stat={code:c.code,name:c.name,deliveries:0,occurrences:0};clientStats.set(c.code,stat);}stat.deliveries++;
    if(badCodes.has(c.code))stat.occurrences++;
   }
  }
  if(coreContext!==context)return;
  opsDetailRows=detailRows;
  opsRows=[...groups.values()].map(g=>({...g,completed:occurrenceWarning?null:g.completed,occurrences:occurrenceWarning?null:g.occurrences,rate:occurrenceWarning?null:opsRate(g.completed,g.deliveries)}));opsRenderDrivers();
  $('ops-detail').classList.add('hidden');
  const sums=(key)=>opsRows.reduce((n,r)=>n+(Number(r[key])||0),0);
  const totalDeliveries=sums('deliveries'),totalCompleted=occurrenceWarning?null:sums('completed'),rate=opsRate(totalCompleted,totalDeliveries),covered=sums('kmCovered');
  const cards=[
   ['Rotas consultadas',opsFmt(data.length),'No recorte selecionado',''],
   ['Viagens executadas',opsFmt(executed.length),'Concluídas e continuidades',''],
   ['Entregas únicas',opsFmt(totalDeliveries),'Sem duplicar continuidades',''],
   ['Taxa de conclusão',rate==null?'—':opsFmt(rate)+'%',occurrenceWarning?'Consulta SAC incompleta':rate==null?'Sem entregas no recorte':'Estimativa gerencial',rate===100?'positive':''],
   ['Entregas concluídas*',totalCompleted==null?'—':opsFmt(totalCompleted),'Critério gerencial SAC',totalCompleted>0?'positive':''],
   ['Insucessos SAC',occurrenceWarning?'—':opsFmt(sums('occurrences')),'Devoluções e reentregas encerradas',!occurrenceWarning&&sums('occurrences')?'warning':''],
   ['Motoristas em execução',opsFmt(opsRows.length),'Nas viagens executadas',''],
   ['KM estimados',covered?opsFmt(sums('km')):'—','Cobertura: '+opsFmt(covered)+'/'+opsFmt(executed.length)+' viagens','']
  ];
  $('ops-kpis').innerHTML=cards.map(([label,value,sub,tone])=>`<div class="ops-metric" data-tone="${tone}"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(sub)}</small></div>`).join('');
  opsRenderBranchComparison(branchStats,branch,occurrenceWarning);
  const statuses=new Map();for(const r of data){const st=routeDisplayStatus(r);statuses.set(st,(statuses.get(st)||0)+1);}
  const statusCards=[['PROGRAMADO','Programadas'],['EM ROTA','Em rota'],['EMPLACAR','A emplacar'],['NÃO EMBARCOU','Não embarcaram']];
  $('ops-route-state').innerHTML=statusCards.map(([status,label])=>`<div data-status="${status}"><span>${label}</span><strong>${opsFmt(statuses.get(status)||0)}</strong></div>`).join('');
  $('ops-status').innerHTML=table(['Status','Rotas'],[...statuses].sort((a,b)=>b[1]-a[1]));const profileLabels=['Perfil ofertado','Rotas consultadas','Viagens executadas','Entregas únicas','Concluídas*','Conclusão'];
  const profileRows=[...profileStats.values()].sort((a,b)=>b.executed-a.executed||b.routes-a.routes||a.code.localeCompare(b.code,'pt-BR'));
  $('ops-profiles').innerHTML=profileRows.length?`<table class="ops-profile-table"><thead><tr>${profileLabels.map(v=>`<th>${v}</th>`).join('')}</tr></thead><tbody>${profileRows.map(g=>{const rate=occurrenceWarning?null:opsRate(g.completed,g.deliveries);return `<tr>${[g.code,opsFmt(g.routes),opsFmt(g.executed),opsFmt(g.deliveries),occurrenceWarning?'—':opsFmt(g.completed),rate==null?'—':opsFmt(rate)+'%'].map((v,i)=>`<td data-ops-label="${profileLabels[i]}">${esc(v)}</td>`).join('')}</tr>`;}).join('')}</tbody></table>`:'<p class="ops-empty">Nenhuma rota neste recorte.</p>';
  const ranked=[...clientStats.values()].filter(x=>x.occurrences).sort((a,b)=>b.occurrences-a.occurrences||a.code.localeCompare(b.code));
  $('ops-client-ranking').innerHTML=occurrenceWarning?'<p class="muted">Ranking de insucessos indisponível: consulta SAC incompleta. Atualize os dados para tentar novamente.</p>':ranked.length?`<div class="scroll"><table class="ops-client-table"><thead><tr><th>Código</th><th>Cliente</th><th>Entregas identificadas</th><th>Insucessos</th><th>Incidência</th></tr></thead><tbody>${ranked.map(x=>`<tr><td data-ops-label="Código">${esc(x.code)}</td><td data-ops-label="Cliente">${esc(x.name)}</td><td data-ops-label="Entregas identificadas">${opsFmt(x.deliveries)}</td><td data-ops-label="Insucessos">${opsFmt(x.occurrences)}</td><td data-ops-label="Incidência">${opsFmt(x.deliveries?100*x.occurrences/x.deliveries:0)}%</td></tr>`).join('')}</tbody></table></div>`:'Nenhum insucesso encerrado com código de cliente foi identificado nas rotas executadas do período.';
  topKpiUpdate('operational-summary',[topNum(data.length),topNum(data.filter(r=>norm(r.route_status)==='PROGRAMADO').length),topNum(data.filter(r=>norm(r.route_status)==='EMROTA').length),topNum(executed.length),topNum(data.filter(r=>norm(r.route_status)==='NAOEMBARCOU').length),topNum(sums('deliveries'))]);
  opsLastApplied=applied;
  info.textContent=`${scope} · ${opsDateLabel(start,end)} · ${opsFmt(data.length)} rotas consultadas${occurrenceWarning?' · '+occurrenceWarning:''}${distanceWarning?' · '+distanceWarning:''}`;
  // Keep the existing SAC diagnostic in the console rather than the operator's summary.
  if(oc25Diagnostic)console.info(oc25Diagnostic);
  results.classList.remove('hidden');opsSyncFilterUI();
 }catch(e){if(coreContext===context){info.textContent='Não foi possível atualizar o resumo: '+e.message;throw e;}}
 finally{opsSetBusy(false);}
}
for(const id of ['ops-date-start','ops-date-end']){
 const input=$(id),wrap=document.createElement('div'),display=document.createElement('span');wrap.className='ops-date-wrap';display.className='ops-date-display';display.setAttribute('aria-hidden','true');display.textContent='DD/MM/AAAA';input.before(wrap);wrap.append(input,display);
 input.addEventListener('input',opsSyncFilterUI);input.addEventListener('change',opsSyncFilterUI);
}
for(const b of document.querySelectorAll('#panel-operational-summary [data-ops-period]'))b.onclick=()=>{const p=opsPeriodBounds(b.dataset.opsPeriod,today());if(!p)return;opsSelectedPeriod=b.dataset.opsPeriod;[$('ops-date-start').value,$('ops-date-end').value]=p;opsSyncFilterUI();};
$('ops-profile').addEventListener('change',opsSyncFilterUI);$('ops-driver').addEventListener('input',opsSyncFilterUI);
$('ops-driver').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('ops-filter').click();}});
$('ops-branch').addEventListener('change',()=>{opsSyncFilterUI();loadOperationalSummary().catch(e=>message(e.message,true));});
$('ops-filter').onclick=()=>loadOperationalSummary().catch(e=>message(e.message,true));
$('ops-refresh').onclick=()=>loadOperationalSummary().catch(e=>message(e.message,true));

// V13.50: total de ocorrencias por plano unico nos filtros do SAC.
// Consultas limitadas a quatro concorrentes e protegidas contra respostas antigas.
let sacOccurrenceQueryVersion=0;
async function updateSACOccurrenceKpi(filtered){
 const version=++sacOccurrenceQueryVersion;
 const plans=[...new Set(filtered.map(r=>String(r.plan_number||'').trim()).filter(Boolean))];
 const unique=new Set();let fallback=0, cursor=0, failed=false;
 const worker=async()=>{
  while(cursor<plans.length){
   const plan=plans[cursor++];
   try{
    const result=await rpc('pcd_v9_list_occurrences',{p_plan:plan});
    if(!Array.isArray(result)){failed=true;continue;}
    for(const item of result){
     const id=item.id??item.occurrence_id;
     if(id!=null)unique.add(String(id));else fallback++;
    }
   }catch(e){failed=true;}
  }
 };
 await Promise.all(Array.from({length:Math.min(4,plans.length)},()=>worker()));
 if(version!==sacOccurrenceQueryVersion||tab!=='sac')return;
 const value=failed?'—':unique.size+fallback;
 const previous=topKpiCache.get('sac')||[];
 if(previous.length===6){previous[5]=value==='—'?'—':topNum(value);topKpiUpdate('sac',previous);}
}
// Filtro de NF do SAC: consulta apenas leitura e preserva todos os demais filtros.
async function sacFindInvoicePlans(value){
 const number=String(value||'').replace(/\D/g,'').replace(/^0+/,'')||'0';
 if(!String(value||'').trim())return null;
 if(!/^\d+$/.test(String(value).trim()))throw Error('Informe apenas o número da nota fiscal.');
 const variants=[...new Set([number,number.padStart(9,'0'),String(value).trim()])];
 const {data,error}=await db.from('pcd_v8_invoices').select('invoice_number,plan_number').in('invoice_number',variants).limit(1000);
 if(error)throw Error('Não foi possível consultar a NF: '+error.message);
 const found=(data||[]).filter(x=>(String(x.invoice_number||'').replace(/^0+/,'')||'0')===number);
 return {plans:new Set(found.map(x=>String(x.plan_number||'').trim()).filter(Boolean)),number};
}
function sacRouteMatchesInvoice(route,invoice){
 if(!invoice)return true;
 const plan=String(route.plan_number||'').trim();
 if(invoice.plans.has(plan))return true;
 // Rotas operacionais identificadas diretamente por uma lista de notas.
 if(typeof operationalInvoiceNumbers==='function'&&operationalInvoiceNumbers(plan).includes(invoice.number))return true;
 return false;
}

 // Rotas verificadas aguardando liberação: consulta gerencial, fora de totais e de quaisquer mutações.

 // Read-only decision support: exact plan + original loading date; never treat missing/zero tariff as revenue.
 let londrinaDecisionGeneration=0;
 const londrinaDecisionMoney=value=>value==null?'—':Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const londrinaDecisionDate=value=>String(value||'').slice(0,10);
 function londrinaPositiveTariff(value){const n=value==null||String(value).trim()===''?NaN:Number(value);return Number.isFinite(n)&&n>0?Math.round(n*100):null;}
 function buildLondrinaRevenueReview(members,preview,reportedRevenue){
  const valid=preview?.financial_posting===false&&Array.isArray(preview.rows);
  const rows=members.map(member=>{
   const plan=String(member.plan),date=londrinaDecisionDate(member.loading_on||member.loading_date);
   const matches=valid&&date?preview.rows.filter(t=>String(t.plan_number)===plan&&londrinaDecisionDate(t.loading_date)===date):[];
   const t=matches.length===1?matches[0]:null;
   const cents=t?.status==='PREVIA_CALCULADA'?londrinaPositiveTariff(t.tariff_reference):null;
   const issue=cents!==null?'':!valid?'Consulta indisponível':matches.length>1?'Referência duplicada':!t?'Referência não localizada':t.status==='REVISAR_FAIXA'?'Faixa divergente':'Tarifa ou município pendente';
   return {plan,date,city:member.city||t?.route_name||'',profile:t?.profile||null,mode:t?.mode||null,band:t?.band??null,deliveries:t?.deliveries??null,tariffSource:t?.tariff_source??null,cents,issue,owner:member.owner===true};
  });
  const known=rows.filter(row=>row.cents!==null);
  const subtotal=known.reduce((sum,row)=>sum+row.cents,0);
  const total=rows.length>0&&known.length===rows.length?subtotal:null;
  const reported=reportedRevenue===undefined?undefined:londrinaPositiveTariff(reportedRevenue);
  const consistent=reported===undefined||total===reported;
  return {rows,version:valid?preview.version:null,total,subtotal,pending:rows.length-known.length,consistent,revenue:total!==null&&consistent?total/100:null};
 }
 async function loadLondrinaRevenueReview(members,reportedRevenue){
  let preview=null;
  try{preview=await rpc('pcd_core_londrina_tariff_preview',members.length===1?{p_plan:String(members[0].plan)}:{});}catch(e){console.warn('Receita preliminar de Londrina indisponível:',e.message);}
  return buildLondrinaRevenueReview(members,preview,reportedRevenue);
 }
 function londrinaReviewMembers(route,group,data){
  const plan=String(route.plan_number),date=route.loading_date||route.loading_on;
  if(!data.group_id)return [{plan,loading_on:date,city:route.city||route.route_name,owner:true}];
  const expected=(data.group_plans||[]).map(String);
  const actual=(group?.members||[]).map(m=>({plan:String(m.plan),loading_on:m.loading_on||m.loading_date,city:m.city,owner:Number(m.route_id)===Number(group.owner_route_id)}));
  if(group?.group_id===data.group_id&&expected.length>0&&new Set(expected).size===expected.length&&actual.length===expected.length&&actual.every(m=>expected.includes(m.plan)&&m.loading_on)&&new Set(actual.map(m=>m.plan)).size===actual.length)return actual;
  // With an unverified group, show the requested members but do not guess original dates.
  return expected.map(p=>({plan:p,loading_on:null,owner:p===plan}));
 }
 function renderLondrinaRevenueReview(review){
  const money=londrinaDecisionMoney,single=review.rows.length===1;
  const rows=review.rows.map(row=>{
   const attributes=[row.city,row.mode,row.profile,row.band==null?'':'Faixa '+row.band,row.deliveries==null?'':row.deliveries+' '+(Number(row.deliveries)===1?'entrega':'entregas')].filter(Boolean).join(' · ');
   const plan='<strong class="londrina-revenue-plan">'+esc(row.plan)+'</strong>'+(row.owner&&!single?'<small class="londrina-revenue-owner">Principal</small>':'');
   const detail='<span class="londrina-revenue-meta">'+esc(attributes||'Detalhes tarifários indisponíveis')+'</span>'+(row.tariffSource==='FIORINO_FRACIONADO'?'<span class="londrina-revenue-source">Receita: tabela FIORINO fracionado</span>':'');
   const amount='<div class="londrina-revenue-value'+(row.cents===null?' is-pending':'')+'">'+(row.cents===null?'<strong>—</strong><small>'+esc(row.issue)+'</small>':'<strong>'+esc(money(row.cents/100))+'</strong>')+'</div>';
   return '<div class="londrina-revenue-row'+(single?' is-single':'')+'"><div>'+(single?'':plan)+detail+(single&&row.cents===null?'<span class="londrina-revenue-issue">'+esc(row.issue)+'</span>':'')+'</div>'+(single?'':amount)+'</div>';
  }).join('');
  const total=review.total===null?'—':money(review.total/100);
  let notice='';
  if(review.pending)notice='<p class="londrina-revenue-warning">Receita não confirmada em '+review.pending+' de '+review.rows.length+' plano(s). '+(review.subtotal>0?'Subtotal identificado: '+esc(money(review.subtotal/100))+'. ':'')+'A margem do conjunto permanece pendente.</p>';
  if(!review.consistent&&!review.pending)notice='<p class="londrina-revenue-warning">A soma tarifária não coincide com a receita da negociação. Revise a referência antes de utilizar a margem.</p>';
  if(!review.rows.length)notice='<p class="londrina-revenue-warning">Não foi possível identificar os planos do grupo. Receita e margem pendentes.</p>';
  return '<section class="londrina-revenue-review" aria-label="Receita pela tabela de fretes"><div class="londrina-revenue-heading"><div><h3>Receita preliminar '+(review.rows.length>1?'combinada':'do plano')+'</h3><small>Conforme tabela de fretes</small></div><strong class="londrina-revenue-hero-value">'+esc(total)+'</strong></div>'+rows+(review.version?'<details class="londrina-tariff-version"><summary>Versão da tabela</summary><small>'+esc(review.version)+'</small></details>':'')+notice+'</section>';
 }
 function londrinaDecisionMetrics(revenue,freight,extra,toll,target){
  const cents=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?Math.round(v*100):null;
  const r=cents(revenue),f=cents(freight),a=cents(extra),t=cents(toll);
  const cost=f!==null&&a!==null&&t!==null?f+a+t:null;
  const contribution=r!==null&&r>0&&cost!==null?r-cost:null;
  const margin=contribution===null?null:contribution/r*100;
  const goal=typeof target==='number'&&Number.isFinite(target)&&target>=0&&target<=100?target:null;
  const ceiling=r!==null&&r>0&&a!==null&&t!==null&&goal!==null?Math.floor(r*(1-goal/100)+1e-8)-a-t:null;
  const tone=margin===null?'pending':margin<0?'negative':margin===0||(goal!==null&&margin<goal)?'caution':'positive';
  return {cost:cost===null?null:cost/100,contribution:contribution===null?null:contribution/100,margin,ceiling:ceiling===null?null:ceiling/100,tone};
 }
 function renderLondrinaDecisionMetrics(metrics){
  const money=londrinaDecisionMoney,pct=metrics.margin===null?'—':metrics.margin.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
  const status=metrics.tone==='pending'?'Pendente':metrics.tone==='negative'?'Margem negativa':metrics.tone==='caution'?'Atenção à margem':'Margem positiva';
  return '<div class="londrina-decision-kpis"><div><span>Custo direto</span><strong>'+esc(money(metrics.cost))+'</strong></div><div><span>Contribuição direta</span><strong>'+esc(money(metrics.contribution))+'</strong></div><div class="londrina-margin is-'+metrics.tone+'"><span>Margem direta</span><strong>'+esc(pct)+'</strong><small>'+status+'</small></div></div>'+(metrics.ceiling===null?'':'<p class="londrina-decision-ceiling">'+(metrics.ceiling<0?'Meta inviável com os adicionais e o pedágio informados.':'Frete agregado máximo para a meta: <strong>'+esc(money(metrics.ceiling))+'</strong>')+'</p>');
 }
 async function openLondrinaGroup(route){
  if(!financeOwner||!route.id)throw Error('Selecione uma rota operacional de Londrina.');
  const ctx=coreContext,generation=++londrinaDecisionGeneration;
  const data=await rpc('pcd_core_londrina_group_context',{p_route_id:Number(route.id)});
  if(coreContext!==ctx||!financeOwner||generation!==londrinaDecisionGeneration)return;
  if(data.group_id){
   const owner=(data.members||[]).find(m=>Number(m.route_id)===Number(data.owner_route_id));
   const members=(data.members||[]).map(m=>({...m,owner:Number(m.route_id)===Number(data.owner_route_id)}));
   let saved=null;
   if(owner)try{const result=await rpc('pcd_core_londrina_negotiation',{p_plan:String(owner.plan),p_loading_date:londrinaDecisionDate(owner.loading_on)});if(result?.financial_posting===false&&result.group_id===data.group_id)saved=result;}catch(e){console.warn('Negociação do grupo indisponível:',e.message);}
   const review=await loadLondrinaRevenueReview(members,saved?saved.revenue:undefined);
   if(coreContext!==ctx||!financeOwner||generation!==londrinaDecisionGeneration)return;
   const amount=v=>v==null||String(v).trim()===''?null:Number(v);
   const metrics=londrinaDecisionMetrics(review.revenue,amount(saved?.freight),amount(saved?.complement),amount(saved?.toll),null);
   modal('Frete combinado · Londrina',String(data.driver||'')+' · '+brDate(data.date),'<div class="londrina-decision"><p class="londrina-decision-caption">Receita individual por plano; um único custo para o grupo.</p>'+renderLondrinaRevenueReview(review)+renderLondrinaDecisionMetrics(metrics)+(saved?.freight!=null?'<p class="londrina-decision-caption">Frete agregado '+esc(londrinaDecisionMoney(saved.freight))+' · Adicionais '+esc(londrinaDecisionMoney(saved.complement))+' · Pedágio '+esc(londrinaDecisionMoney(saved.toll))+'</p>':'<p class="londrina-decision-caption">Sem custo de negociação disponível para simular.</p>')+'<p class="londrina-decision-caption">Estimativa direta, antes de tributos e despesas administrativas.</p><div class="row"><button type="button" class="secondary" id="group-negotiate">Negociar frete do grupo</button></div></div>'+(data.locked?'<p class="note">Agrupamento bloqueado por pagamento ou solicitação.</p>':'<p class="note">Desfazer o grupo cancela sua negociação para novos pagamentos e preserva o histórico.</p>'),async()=>{
    if(!confirm('Desfazer o agrupamento? O frete combinado deixará de ser utilizado.'))throw Error('Operação cancelada.');
    await rpc('pcd_core_londrina_group_remove',{p_group_id:data.group_id});billingSnapshot=null;
   });
   if(owner)$('group-negotiate').onclick=()=>openLondrinaNegotiation({id:owner.route_id,plan_number:owner.plan,loading_on:owner.loading_on,route_date:owner.route_date,city:owner.city},true,data).catch(e=>message(e.message,true));else $('group-negotiate').disabled=true;
   $('modal-save').textContent='Desfazer agrupamento';if(data.locked)$('modal-save').classList.add('hidden');
   return;
  }
  const candidates=data.candidates||[];
  const eligible=!data.locked&&data.driver&&candidates.length>0;
  const body='<p class="note">O plano '+esc(route.plan_number)+' será o principal a pagar. Combine apenas planos originais do mesmo motorista e da mesma data, antes de negociar valores.</p>'+
   (data.locked?'<p>Já existe negociação individual. Não é possível agrupar automaticamente.</p>':!data.driver?'<p>Escale o motorista nos planos antes de combinar os fretes.</p>':candidates.length?'<p><b>'+esc(data.driver)+' — '+esc(brDate(data.date))+'</b></p><div style="display:grid;gap:8px">'+candidates.map(m=>'<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="londrina-group-choice" value="'+Number(m.route_id)+'"> '+esc(m.plan)+' · '+esc(m.city||'')+'</label>').join('')+'</div>':'<p>Não há outros planos elegíveis com o mesmo motorista e data.</p>');
  modal('Combinar planos · Londrina','Plano '+route.plan_number,body,async()=>{
   const ids=[...document.querySelectorAll('.londrina-group-choice:checked')].map(x=>Number(x.value));
   if(!ids.length)throw Error('Selecione pelo menos outro plano.');
   await rpc('pcd_core_londrina_group_create',{p_owner:Number(route.id),p_members:ids});billingSnapshot=null;
  });$('modal-save').textContent='Combinar fretes';if(!eligible)$('modal-save').classList.add('hidden');
 }
 async function openLondrinaNegotiation(route,ownerSelected=false,groupContext=null){
  if(!financeOwner||!['ADMIN','GESTAO'].includes(coreContext?.role))throw Error('Acesso financeiro restrito');
  const ctx=coreContext,generation=++londrinaDecisionGeneration;
  if(route.id&&!ownerSelected){groupContext=await rpc('pcd_core_londrina_group_context',{p_route_id:Number(route.id)});if(coreContext!==ctx||!financeOwner||generation!==londrinaDecisionGeneration)return;if(groupContext.group_id&&Number(groupContext.owner_route_id)!==Number(route.id))return openLondrinaGroup(route);}
  const args={p_plan:String(route.plan_number),p_loading_date:String(route.loading_date||route.loading_on).slice(0,10)};
  const data=await rpc('pcd_core_londrina_negotiation',args);
  if(coreContext!==ctx||!financeOwner||data?.financial_posting!==false||generation!==londrinaDecisionGeneration)return;
  const review=await loadLondrinaRevenueReview(londrinaReviewMembers(route,groupContext,data),data.revenue);
  if(coreContext!==ctx||!financeOwner||generation!==londrinaDecisionGeneration)return;
  const operational=data.operational===true;
  const fmt=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const value=v=>v==null?'':String(v);
  const cities=data.cities||[];
  const html='<div class="londrina-decision">'+(data.group_id?'<p class="londrina-decision-caption"><strong>Frete combinado:</strong> '+esc((data.group_plans||[]).join(' + '))+'</p>':'')+
   renderLondrinaRevenueReview(review)+
   '<div id="neg-result" role="status" aria-live="polite" aria-atomic="true"></div>'+
   '<div class="londrina-neg-inputs"><div><label for="neg-freight">Frete agregado (R$)</label><input id="neg-freight" type="number" min="0" max="1000000" step="0.01" inputmode="decimal" value="'+esc(value(data.freight))+'"></div><div><label for="neg-extra">Adicionais (R$)</label><input id="neg-extra" type="number" min="0" max="1000000" step="0.01" inputmode="decimal" value="'+esc(value(data.complement))+'"></div></div>'+
   '<div class="londrina-neg-field"><label for="neg-reason">Justificativa dos adicionais</label><textarea id="neg-reason" maxlength="500" rows="2">'+esc(data.reason||'')+'</textarea></div>'+
   '<div class="londrina-neg-field"><label for="neg-city">Município de pedágio <small>(destinos do plano)</small></label><select id="neg-city"><option value="">Selecionar município</option>'+cities.map(c=>'<option value="'+esc(c.ibge)+'"'+(c.ibge===data.toll_ibge?' selected':'')+'>'+esc(c.city)+'</option>').join('')+'</select>'+
   '<p id="neg-toll" role="status"></p><div id="neg-register" class="hidden"><label for="neg-toll-amount">Cadastrar pedágio no catálogo Londrina (R$)</label><div class="row"><input id="neg-toll-amount" type="number" min="0" max="100000" step="0.01" inputmode="decimal"><button class="secondary" type="button" id="neg-toll-save">Cadastrar</button></div></div></div>'+
   '<div class="londrina-neg-field londrina-neg-target"><label for="neg-target">Meta de margem (%) <small>Opcional</small></label><input id="neg-target" type="number" min="0" max="100" step="0.1" placeholder="Ex.: 20" inputmode="decimal"></div>'+
   '<p class="londrina-decision-caption">'+(operational?'Salvar registra o custo negociado; não realiza pagamento automático.':'Rascunho gerencial: não autoriza pagamentos nem contabilização.')+' Receita e margem diretas são preliminares, sem ICMS, demais tributos ou despesas administrativas.</p></div>';
  modal('Negociação de frete · Londrina','Plano '+route.plan_number+' · '+brDate(route.route_date||route.loading_date||route.loading_on),html,async()=>{
   if(coreContext!==ctx||!financeOwner)throw Error('Sessão alterada');
   const f=readMoney('neg-freight'),a=readMoney('neg-extra');
   if(f===null||a===null)throw Error('Informe o frete e os adicionais; informe zero quando não houver adicional.');
   if(a>0&&!$('neg-reason').value.trim())throw Error('Justifique os adicionais.');
   const saved=await rpc('pcd_core_londrina_negotiation',{...args,p_save:true,p_expected_revision:data.revision,p_freight:f,p_complement:a,p_reason:$('neg-reason').value,p_toll_ibge:$('neg-city').value||null});
   if(!saved||saved.financial_posting!==false)throw Error('Resposta inesperada ao salvar negociação');
   billingSnapshot=null;
  });
  $('modal-save').textContent=operational?'Salvar negociação':'Salvar rascunho';
  function readMoney(id){const el=$(id);if(!el||el.value.trim()==='')return null;const n=Number(el.value);return Number.isFinite(n)&&el.validity.valid&&n>=0?n:null;}
  function selectedCity(){return cities.find(c=>c.ibge===$('neg-city').value);}
  function redraw(){
   const c=selectedCity(),t=c?.toll==null?null:Number(c.toll);
   $('neg-toll').textContent=t===null?(c?'Pedágio ainda não cadastrado — custo total e margem pendentes.':'Selecione o município de referência do pedágio.'):'Pedágio cadastrado: '+fmt(t);
   $('neg-register').classList.toggle('hidden',!c||t!==null||coreContext?.role!=='ADMIN');
   const f=readMoney('neg-freight'),a=readMoney('neg-extra'),target=readMoney('neg-target');
   $('neg-result').innerHTML=renderLondrinaDecisionMetrics(londrinaDecisionMetrics(review.revenue,f,a,t,target));
  }
  for(const id of ['neg-freight','neg-extra','neg-target','neg-city'])$(id).addEventListener('input',redraw);
  $('neg-toll-save').onclick=async()=>{
   const c=selectedCity(),amount=readMoney('neg-toll-amount'),button=$('neg-toll-save');
   if(!c||c.toll!=null||amount===null||coreContext!==ctx||!financeOwner||coreContext?.role!=='ADMIN')return;
   if(!confirm('Cadastrar pedágio '+fmt(amount)+' para '+c.city+' na filial Londrina?'))return;
   button.disabled=true;
   try{
    await rpc('pcd_core_register_toll',{p_branch:'LONDRINA',p_city:c.city,p_ibge:c.ibge,p_amount:amount});
    c.toll=amount;redraw();message('Pedágio cadastrado em Londrina. A negociação ainda precisa ser salva.');
   }catch(e){message(e.message,true);}finally{button.disabled=false;}
  };
  redraw();
 }

 function openLondrinaPreparationDate(route){
  if(!['ADMIN','GESTAO'].includes(coreContext?.role)||!route.message_id||!Number.isInteger(Number(route.date_revision)))throw Error('Atualize a preparação para alterar a data.');
  const ctx=coreContext,loading=String(route.loading_date||'').slice(0,10),current=String(route.route_date||loading).slice(0,10);
  modal('Data da rota · Londrina','Plano '+route.plan_number+' · '+(route.route_name||''),
   '<p class="note">Data original do carregamento: <strong>'+esc(brDate(loading))+'</strong>. Esta alteração vale somente para a preparação; não escala o motorista nem lança receita ou despesa.</p>'+
   '<label for="prep-route-date">Data da rota</label><input id="prep-route-date" type="date" required min="'+esc(loading)+'" value="'+esc(current)+'">',
   async()=>{
    if(coreContext!==ctx||!['ADMIN','GESTAO'].includes(coreContext?.role))throw Error('Sessão alterada');
    const el=$('prep-route-date'),date=el.value;
    if(!date||!el.validity.valid||date<loading)throw Error('Informe uma data igual ou posterior ao carregamento.');
    const result=await rpc('pcd_core_set_londrina_preparation_date',{p_message_id:route.message_id,p_plan:String(route.plan_number),p_expected_revision:Number(route.date_revision),p_route_date:date});
    if(result?.operational_posting!==false||result.route_date!==date)throw Error('Resposta inesperada ao salvar data.');
   });
  $('modal-save').textContent='Salvar data';
 }
 let routePreviewGeneration=0;
 async function renderLondrinaPreparation(generation){
  const box=$('route-preview'), target=$('route-preview-table'), note=$('route-preview-note');
  if(generation!==routePreviewGeneration)return;
  box.classList.add('hidden');target.replaceChildren();
  const branch=queryBranch('route');
  if(!coreContext?.can_select_branch||!['ADMIN','GESTAO'].includes(coreContext.role)||(branch&&branch!=='LONDRINA')||$('route-driver').value.trim()||$('route-request-date').value||selectedRouteStatuses().length)return;
  const context=coreContext;
  const q=norm($('route-search').value),date=$('route-date').value,profile=norm($('route-profile').value);
  try{
   const review=await rpc('pcd_core_verified_import_review',{p_branch:'LONDRINA'});
   if(generation!==routePreviewGeneration||coreContext!==context||review?.review_only!==true)return;
   const plans=(review.rows||[]).filter(r=>!r.promoted&&r.source_kind==='PROGRAMMING'&&(!q||norm(r.plan_number+' '+r.route_name).includes(q))&&(!date||branch==='LONDRINA'||String(r.route_date||r.loading_date||'').slice(0,10)===date)&&(!profile||norm(r.source_profile)===profile||profile==='34'&&norm(r.source_profile).startsWith('34')));
   if(!plans.length)return;
   let tariffs=[];
   try{const result=await rpc('pcd_core_londrina_tariff_preview');if(result?.financial_posting===false)tariffs=result.rows||[];}catch(e){console.warn('Prévia tarifária indisponível:',e.message);}
   if(generation!==routePreviewGeneration||coreContext!==context)return;
   const fmt=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
   const weight=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg';
   const headers=['Plano','Filial','Data rota','Cidade / rota','Peso','Notas fiscais','Entregas','Perfil','Modalidade','Receita preliminar','Conciliação'];
   const prepared=plans.map(r=>{
    const matches=tariffs.filter(t=>String(t.plan_number)===String(r.plan_number)&&String(t.loading_date)===String(r.loading_date));
    const t=matches.length===1?matches[0]:null;
    return {r,t,values:[r.plan_number,'Londrina / PR',brDate(r.route_date||r.loading_date),r.route_name,weight(r.summary_weight),r.invoice_count,r.delivery_count,t?.profile||r.source_profile,t?.mode||'—',t?.status==='PREVIA_CALCULADA'?fmt(t.tariff_reference):'Tarifa pendente',r.financial_review==='CONCILIADO'?'Conciliado':'Revisar resumo comercial']};
   });
   target.innerHTML=table(headers,prepared.map(p=>p.values));
   target.querySelectorAll('tbody tr').forEach((tr,i)=>{
    const {r,t}=prepared[i];tr.classList.add('program-mobile-row');
    [...tr.children].forEach((td,j)=>td.dataset.programLabel=headers[j]);
    const make=(cls,value)=>{const el=document.createElement('div');el.className=cls;el.textContent=value;return el;};
    const card=make('program-mobile-card',''),head=make('program-mobile-head','');
    head.append(make('program-mobile-plan','PLANO '+r.plan_number),make('program-mobile-date','Rota '+brDate(r.route_date||r.loading_date)));
    const foot=make('program-mobile-footer','');const prepStatus=make('program-mobile-status','EM PREPARAÇÃO');prepStatus.dataset.status='EM PREPARAÇÃO';foot.append(prepStatus);
    const details=document.createElement('button');details.type='button';details.textContent='Detalhes ▾';details.setAttribute('aria-expanded','false');
    details.onclick=()=>{const open=tr.classList.toggle('program-expanded');details.textContent=open?'Recolher ▴':'Detalhes ▾';details.setAttribute('aria-expanded',String(open));};
    if(r.message_id&&r.date_revision!=null){
     const makeDateButton=()=>{const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent='Definir data';b.onclick=()=>{try{openLondrinaPreparationDate(r);}catch(e){message(e.message,true);}};return b;};
     const desktop=makeDateButton();desktop.classList.add('prep-date-desktop');tr.children[2].append(document.createElement('br'),desktop);foot.append(makeDateButton());
    }
    if(financeOwner){
     const createAction=()=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Negociar frete';b.onclick=async()=>{b.disabled=true;try{await openLondrinaNegotiation(r);}catch(e){message(e.message,true);}finally{b.disabled=false;}};return b;};
     foot.append(createAction());tr.children[10].append(document.createElement('br'),createAction());
    }
    if(review.operational_enabled&&coreContext?.role==='ADMIN'){
     const approve=()=>{const b=document.createElement('button');b.type='button';b.textContent='Liberar para programação';b.onclick=async()=>{if(!confirm('Liberar o plano '+r.plan_number+' para '+brDate(r.route_date||r.loading_date)+'? '+(r.financial_review==='CONCILIADO'?'Notas verificadas.':'A diferença comercial permanece para revisão.')))return;b.disabled=true;try{await rpc('pcd_core_promote_londrina_verified',{p_message_id:r.message_id,p_plan:String(r.plan_number),p_route_date:String(r.route_date||r.loading_date)});billingSnapshot=null;await loadRoutes('routes');message('Plano liberado para escala e SAC.');}catch(e){message(e.message,true);}finally{b.disabled=false;}};return b;};foot.append(approve());tr.children[10].append(document.createElement('br'),approve());
    }
    foot.append(details);card.append(head,make('program-mobile-driver',r.route_name||'Rota não informada'),make('program-mobile-meta',[weight(r.summary_weight),r.delivery_count+' entregas','Londrina / PR'].join(' · ')),foot);
    const planText=make('plan-whatsapp-wrap',r.plan_number);tr.children[0].replaceChildren(planText,card);routeBranchIdentity(tr,card,'LONDRINA',false);
   });
   note.textContent=plans.length+' rota(s) em preparação. Consulta gerencial e rascunho de negociação; sem escala, contabilização ou pagamento. Ao selecionar Londrina, todos os planos pendentes aparecem para aprovação mesmo com filtro de data; a data original de carregamento é preservada. Tarifas ausentes ou zeradas ficam pendentes; nenhum valor é lançado.';
   box.classList.remove('hidden');
  }catch(e){
   if(generation!==routePreviewGeneration||coreContext!==context)return;
   note.textContent='Não foi possível consultar a preparação de Londrina. Atualize para tentar novamente.';
   box.classList.remove('hidden');console.warn('Preparação Londrina:',e.message);
  }
 }

async function loadRoutes(which){
 const preparationGeneration=which==='routes'?++routePreviewGeneration:0;
 if(which==='routes'){$('route-preview').classList.add('hidden');$('route-preview-table').replaceChildren();}
 const prefix=which==='sac'?'sac':'route';
 const search=$(prefix+'-search').value.trim();
 const profileFilter=$(prefix+'-profile')?.value||'';
 let a,data,appliedProgramDates=null,appliedSacQuery=null;
 if(which==='routes'){
  const routeDate=$('route-date').value,requestDate=$('route-request-date').value,driver=norm($('route-driver').value);
  const all=await v13FetchAll(search,queryBranch('route'),routeDate);
  const selectedStatuses=selectedRouteStatuses();
  const filtered=all.filter(r=>(!routeDate||String(r.route_date||'').slice(0,10)===routeDate)&&(!requestDate||String(r.request_date||'').slice(0,10)===requestDate)&&(!profileFilter||norm(r.vehicle_profile)===norm(profileFilter))&&(!selectedStatuses.length||selectedStatuses.includes(routeDisplayStatus(r)))&&(!driver||norm(r.driver_name).includes(driver)));
  totals.routes=filtered.length;v13Filtered=sortRouteRows(filtered);v13RenderSummary(filtered);
  a={total:filtered.length};data=v13Filtered.slice(pages.routes*50,(pages.routes+1)*50);
  appliedProgramDates={routeDate,requestDate,count:filtered.length};
 }else{
  // V13.25: filtrar o conjunto inteiro ANTES da paginação (evita páginas vazias e totais incorretos).
  const routeDate=$('sac-date').value,requestDate=$('sac-request-date').value,driver=norm($('sac-driver').value);
  const selectedStatuses=selectedSACStatuses();
  const invoiceText=$('sac-invoice').value.trim();
  const invoice=await sacFindInvoicePlans(invoiceText);
  const branch=queryBranch('sac');
  const all=await v13FetchAll(search,branch,routeDate);
  if(routeDate&&(!branch||branch==='LONDRINA')){
   const previous=await v13FetchAll(search,'LONDRINA',null);
   const seen=new Set(all.map(r=>String(r.id)));
   for(const r of previous){const origin=String(r.route_date||'').slice(0,10);if(origin&&origin<routeDate&&r.is_active&&['PROGRAMADO','EM ROTA','EMPLACAR'].includes(routeDisplayStatus(r))&&!seen.has(String(r.id))){all.push({...r,sac_carryover:true});seen.add(String(r.id));}}
  }
  const filtered=all.filter(r=>sacRouteMatchesInvoice(r,invoice)&&(!routeDate||String(r.route_date||'').slice(0,10)===routeDate||r.sac_carryover===true)&&(!requestDate||String(r.request_date||'').slice(0,10)===requestDate)&&(!profileFilter||norm(r.vehicle_profile)===norm(profileFilter))&&(!selectedStatuses.length||selectedStatuses.includes(routeDisplayStatus(r)))&&(!driver||norm(r.driver_name).includes(driver)));
  totals.sac=filtered.length;
  const countStatus=name=>filtered.filter(r=>routeDisplayStatus(r)===name).length;
  const sacCards=[['Rotas acompanhadas',filtered.length],['Em rota',countStatus('EM ROTA')],['Concluídas',countStatus('CONCLUÍDO')],['Não embarcaram',countStatus('NÃO EMBARCOU')],['Entregas previstas',filtered.reduce((n,r)=>n+(Number(r.delivery_count)||0),0)],['Ocorrências','—']];
  topKpiUpdate('sac',sacCards.map(x=>x[0]==='Ocorrências'?'—':topNum(x[1])));
  void updateSACOccurrenceKpi(filtered);
  const sacSummary=$('sac-summary');
  if(sacSummary)sacSummary.innerHTML=sacCards.map(([label,value])=>`<div class="v13-card"><small>${esc(label)}</small><strong>${Number(value).toLocaleString('pt-BR')}</strong></div>`).join('');
  a={total:filtered.length};data=filtered.slice(pages.sac*50,(pages.sac+1)*50);
  appliedSacQuery={routeDate,requestDate,invoice:invoiceText,search,driver,profile:profileFilter,statuses:selectedStatuses.slice().sort().join('|'),branch,count:filtered.length,carryoverCount:filtered.filter(r=>r.sac_carryover===true).length};
 }
 const headers=which==='routes'?['Plano','Complemento Solicitação','Data rota','Data car.','Hora car.','Cidade','Peso','Valor NF','Entregas','Perfil','Motorista','Placa','Status rota','Carregado','GreenMile']:['Plano','Complemento','Solicitação','Data rota','Data car.','Hora car.','Cidade','Perfil','Peso','Entregas','Valor NF','Motorista','Placa','Status rota','GreenMile','Performance'];
 const target=$(which==='sac'?'sac-table':'route-table');
 const loadingStates=which==='routes'&&data.length?await rpc('pcd_v10_loading_states',{p_route_ids:data.map(r=>Number(r.id))}):[];
 // V13.28: consulta apenas a classificação operacional, sem valores ou autorização do cliente.
 let continuityColors=new Map();
 if(data.some(r=>routeDisplayStatus(r)==='CONTINUAR ROTA')){
  try{
   const flags=await rpc('pcd_v1328_continuity_colors',{p_route_ids:data.filter(r=>routeDisplayStatus(r)==='CONTINUAR ROTA').map(r=>Number(r.id))});
   continuityColors=new Map((flags||[]).map(x=>[Number(x.route_id),x.responsibility]));
  }catch(e){console.warn('Cores de continuidade indisponíveis:',e.message);}
 }
 const loadedIds=new Set((loadingStates||[]).filter(x=>x.is_loaded).map(x=>Number(x.route_id)));
 if(which==='routes')for(const id of loadedIds)v13Loaded.add(id);
 if(which==='routes')window.innovaVisibleLoadedIds=loadedIds;
 if(which==='routes')window.innovaVisibleProgramRows=data.map(r=>({...r}));
 target.innerHTML=table(headers,data.map(r=>which==='routes'?[r.plan_number,routeComplement(r),brDate(r.route_date),brDate(r.loading_on),r.loading_time||'—',r.city,r.gross_weight,r.merchandise_value,r.delivery_count,r.vehicle_profile,r.driver_name,r.plate,routeDisplayStatus(r),'',r.gm_status]:[r.plan_number,r.complement,brDate(r.request_date),brDate(r.route_date),brDate(r.loading_on),r.loading_time||'—',r.city,r.vehicle_profile,r.gross_weight,r.delivery_count,r.merchandise_value,r.driver_name,r.plate,routeDisplayStatus(r),r.gm_status,'—']));
 if(which==='routes'&&appliedProgramDates){lastAppliedProgramDates=appliedProgramDates;renderProgramAppliedDateInfo();}
 if(which==='sac'&&appliedSacQuery){lastAppliedSacQuery=appliedSacQuery;renderSacAppliedQueryInfo();}
 closeComplementPopup();
 if(which==='routes'){
  target.querySelectorAll('thead th').forEach((th,i)=>{th.classList.add('route-sortable');th.tabIndex=0;th.setAttribute('role','button');th.title='Ordenar por esta coluna';const arrow=document.createElement('span');arrow.className='route-sort-arrow';arrow.textContent=routeSort.index===i?(routeSort.dir===-1?' ▼':' ▲'):' ↕';th.append(arrow);const change=()=>{routeSort={index:i,dir:routeSort.index===i?-routeSort.dir:-1};pages.routes=0;loadRoutes('routes').catch(e=>message(e.message,true));};th.onclick=change;th.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();change();}};});
 }
 target.querySelectorAll('tbody tr').forEach((tr,i)=>{
  const r=data[i];
  const valueCell=tr.children[which==='routes'?7:10];
  valueCell.textContent=r.merchandise_value==null?'—':Number(r.merchandise_value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const count=Number(r.delivery_count)||0;
  const deliveriesCell=tr.children[which==='routes'?8:9];deliveriesCell.textContent='';
  const badge=document.createElement('span');badge.className='complexity '+(count===1?'low':count<=10?'mid':'high');badge.textContent=count+' '+(count===1?'●':count<=10?'◆':'▲');badge.title=count===1?'Entrega única':count<=10?'Complexidade intermediária':'Alta complexidade';deliveriesCell.append(badge);
  if(which==='routes'){
   const cell=tr.children[0],wrap=document.createElement('div');wrap.className='plan-whatsapp-wrap';
   const plan=document.createElement('span');plan.textContent=r.plan_number||'—';
   const wa=document.createElement('button');wa.type='button';wa.className='whatsapp-copy';wa.textContent='◉';wa.title='Copiar confirmação de carga para WhatsApp';wa.setAttribute('aria-label','Copiar mensagem WhatsApp do plano '+r.plan_number);
   wa.onclick=async()=>{
     if(!r.driver_name||routeDisplayStatus(r)==='NÃO EMBARCOU'){message('Selecione um motorista programado antes de confirmar a carga.',true);return;}
     const text=['CARGA CONFIRMADA ✅','',`Motorista: ${r.driver_name||'Não informado'}`,`Plano: ${r.plan_number||'—'}`,`Qt Entregas: ${r.delivery_count??'—'}`,`Peso: ${Number(r.gross_weight||0).toLocaleString('pt-BR',{maximumFractionDigits:2})} kg`,`Região: ${r.city||'—'}`,`Data Embarque: ${brDate(r.loading_on||r.route_date)}`,`Hora prevista: ${r.loading_time||'—'}`].join('\n');
     try{await navigator.clipboard.writeText(text);message('Mensagem do plano '+r.plan_number+' copiada para WhatsApp.');}catch(e){const ta=document.createElement('textarea');ta.value=text;document.body.append(ta);ta.select();const ok=document.execCommand('copy');ta.remove();message(ok?'Mensagem copiada.':'Não foi possível copiar automaticamente.',!ok);}
   };
   wrap.append(plan,wa);cell.textContent='';cell.append(wrap);
  }
  if(which==='routes'){
   const complementCell=tr.children[1],full=routeComplement(r);
   complementCell.textContent='';
   if(full!=='—'){
    const btn=document.createElement('button');btn.type='button';btn.className='v138-complement-open';btn.title='Clique para visualizar o complemento completo';btn.setAttribute('aria-label','Ver complemento completo do plano '+r.plan_number);
    const label=document.createElement('span');label.className='v138-complement-text';label.textContent=full;
    const expand=document.createElement('span');expand.className='v138-complement-expand';expand.textContent='↗';expand.setAttribute('aria-hidden','true');expand.hidden=true;
    btn.append(label,expand);btn.onclick=()=>openComplementPopup(btn,r.plan_number,full,r.id,which);complementCell.append(btn);
    requestAnimationFrame(()=>{if(!btn.isConnected)return;expand.hidden=label.scrollWidth<=label.clientWidth+1;});
   }else{const btn=document.createElement('button');btn.type='button';btn.className='v138-complement-open';btn.textContent='＋';btn.title='Adicionar complemento';btn.onclick=()=>openComplementPopup(btn,r.plan_number,'',r.id,which);complementCell.append(btn);}
  }
  if(which==='sac'){
   const complementCell=tr.children[1],full=routeComplement(r);
   complementCell.textContent='';
   const btn=document.createElement('button');btn.type='button';btn.className='v138-complement-open';btn.textContent=full==='—'?'＋':full;btn.title='Visualizar, editar ou apagar complemento';
   btn.onclick=()=>openComplementPopup(btn,r.plan_number,full==='—'?'':full,r.id,which);
   complementCell.append(btn);
  }
  if(which==='sac'){const plan=document.createElement('button');plan.className='plan-link';plan.textContent=r.plan_number;plan.onclick=()=>openPlanInvoices(r);tr.children[0].textContent='';tr.children[0].append(plan);if(r.sac_carryover){const carry=document.createElement('div');carry.textContent='Remanescente · '+brDate(r.route_date);carry.className='sac-carryover-desktop';tr.children[0].append(carry);}const action=document.createElement('button');action.type='button';action.className='sac-mobile-open';action.textContent='Abrir SAC / notas';action.onclick=()=>openPlanInvoices(r);tr.children[0].append(action);tr.children[0].classList.add('sac-mobile-plan');Array.from(tr.children).forEach((td,j)=>td.dataset.sacLabel=headers[j]);const toggle=document.createElement('button');toggle.type='button';toggle.className='sac-mobile-details';toggle.textContent='Detalhes ▾';toggle.setAttribute('aria-expanded','false');toggle.onclick=()=>{const open=tr.classList.toggle('sac-expanded');toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'Recolher ▴':'Detalhes ▾';};tr.children[0].append(toggle);
   const card=document.createElement('div');card.className='sac-native-card';
   const make=(cls,value)=>{const el=document.createElement('div');el.className=cls;el.textContent=value;return el;};
   const head=make('sac-native-head','');head.append(make('sac-native-plan','PLANO '+(r.plan_number||'—')),make('sac-native-date',brDate(r.route_date)));
   const driver=make('sac-native-driver',r.driver_name||'Motorista não informado');
   const meta=make('sac-native-meta','');meta.append(make('sac-native-city',r.city||'Cidade não informada'),make('sac-native-weight',r.gross_weight==null?'Peso não informado':Number(r.gross_weight).toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg'),make('route-card-deliveries',r.delivery_count==null?'Entregas não informadas':r.delivery_count+' '+(Number(r.delivery_count)===1?'entrega':'entregas')));if(r.plate)meta.append(make('sac-native-plate',r.plate));
   const footer=make('sac-native-footer','');const state=make('sac-native-status',routeDisplayStatus(r));state.dataset.status=routeDisplayStatus(r);
   const open=document.createElement('button');open.type='button';open.className='sac-native-open';open.textContent='Abrir SAC';open.onclick=()=>openPlanInvoices(r);
   const details=document.createElement('button');details.type='button';details.className='sac-native-details';details.textContent='Detalhes ▾';details.setAttribute('aria-expanded','false');details.onclick=()=>{const expanded=tr.classList.toggle('sac-expanded');details.setAttribute('aria-expanded',String(expanded));details.textContent=expanded?'Recolher ▴':'Detalhes ▾';};
   const actions=make('route-card-actions','');actions.append(open,details,route360Button(r,true));footer.append(state,actions);card.append(head,driver,meta);if(r.sac_carryover)card.append(make('sac-carryover-mobile','Remanescente · '+brDate(r.route_date)));card.append(footer);tr.children[0].append(card);tr.classList.add('sac-native-row');routeBranchIdentity(tr,card,r.branch_code);
  }
  const dateCell=tr.children[which==='routes'?2:3],dateButton=document.createElement('button');dateButton.className='driver-inline';dateButton.textContent=brDate(r.route_date);dateButton.title='Reprogramar com justificativa';dateButton.disabled=!r.is_active;dateButton.onclick=()=>openReschedule(r);dateCell.textContent='';dateCell.append(dateButton);
  const statusCell=tr.children[which==='routes'?12:13],pill=document.createElement('span'),status=routeDisplayStatus(r);pill.className='route-pill '+(status==='PROGRAMADO'?'programmed':status==='EMPLACAR'?'toassign':status==='NÃO EMBARCOU'?'notboarded':'other');pill.textContent=status;statusCell.textContent='';statusCell.append(pill);
  if(which==='routes'){
   // V13.24: a Programação utiliza o mesmo seletor, cores e validações do SAC.
   const statuses=['EMPLACAR','PROGRAMADO','EM ROTA','CONCLUÍDO','NÃO EMBARCOU','CONTINUAR ROTA','TRANSFERIR CARRO'];
   const select=document.createElement('select');
   select.className='sac-inline-select sac-status-select';
   for(const st of statuses){const o=document.createElement('option');o.value=st;o.textContent=st;select.append(o);}
   for(const [value,label] of [['ACTION_CONTINUAR','CONTINUAR ROTA'],['ACTION_TRANSFERIR','TRANSFERIR CARRO']]){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}
   select.value=statuses.includes(status)?status:'EMPLACAR';
   if(status==='CONTINUAR ROTA'||status==='TRANSFERIR CARRO'){select.disabled=true;select.title='Viagem original encerrada por continuidade/transferência';}
   select.disabled=!r.is_active;
   const styleStatus=()=>{
    select.dataset.status=select.value;
    const responsibility=continuityColors.get(Number(r.id));
    select.dataset.continuityResponsibility=select.value==='CONTINUAR ROTA'?(responsibility||'NAO_CLASSIFICADA'):'';
    if(select.value==='CONTINUAR ROTA')select.title=responsibility==='TRANSPORTADORA'?'Continuidade por custo INNOVA (sem receita adicional)':responsibility==='CLIENTE_AUTORIZADO'?'Continuidade autorizada pelo cliente (com receita adicional)':'Responsabilidade financeira não identificada';
   };
   styleStatus();select.addEventListener('input',styleStatus);
   select.onchange=async()=>{
    const next=select.value,previous=status;
    if(next==='CONTINUAR ROTA'||next==='TRANSFERIR CARRO'){select.value=previous;styleStatus();return;}
    if(next==='ACTION_CONTINUAR'||next==='ACTION_TRANSFERIR'){
     select.value=previous;styleStatus();
     if(!r.is_active||status==='NÃO EMBARCOU'||status==='CONTINUAR ROTA'||status==='TRANSFERIR CARRO'||r.parent_route_id!=null){
      message('Esta rota não permite criar uma nova viagem.',true);return;
     }
     openContinuity(r,next==='ACTION_TRANSFERIR'?'TRANSFERIR':'CONTINUAR');
     return;
    }
    select.disabled=true;
    try{
     if(next==='NÃO EMBARCOU'){
      const reason=prompt('Justificativa obrigatória para NÃO EMBARCOU (ex.: motorista não compareceu):');
      if(reason===null){select.value=previous;styleStatus();return;}
      if(!reason.trim())throw Error('Informe uma justificativa para NÃO EMBARCOU.');
      if(!confirm('Confirmar NÃO EMBARCOU? A rota será preservada no histórico, sem contabilizar frete.')){select.value=previous;styleStatus();return;}
      await rpc('pcd_v9_no_board',{p_route_id:r.id,p_reason:reason.trim()});
     }else{
      await rpc('pcd_v8_sac',{p_route_id:r.id,p_status:next,p_gm:r.gm_status||null,p_notes:r.sac_notes||'',p_route_date:r.route_date||r.loading_on});
     }
     await loadRoutes('routes');message('Status da rota atualizado.');
    }catch(e){select.value=previous;styleStatus();message(e.message,true);}
    finally{select.disabled=!r.is_active;}
   };
   statusCell.textContent='';statusCell.append(select);
  }
  if(which==='routes'||which==='sac'){
   const cityCell=tr.children[which==='routes'?5:6];
   const cityLink=document.createElement('button');
   cityLink.type='button';cityLink.className='billing-city-link route-city-link';
   cityLink.textContent=r.city||'Consultar cidades';
   cityLink.title='Consultar cidades do roteiro, distâncias e faixas contratuais';
   cityLink.onclick=()=>openProgrammingCities(r);
   cityCell.textContent='';cityCell.append(cityLink,route360Button(r));
  }
  if(which==='routes'){
   const loadedCell=tr.children[13];loadedCell.textContent='';
   const toggle=document.createElement('label');toggle.className='load-check';
   const check=document.createElement('input');check.type='checkbox';check.checked=loadedIds.has(Number(r.id));check.disabled=!r.is_active||status==='NÃO EMBARCOU';
   check.onchange=async()=>{const requested=check.checked;check.disabled=true;try{await rpc('pcd_v10_set_loaded',{p_route_id:Number(r.id),p_is_loaded:requested});if(requested)window.innovaVisibleLoadedIds.add(Number(r.id));else window.innovaVisibleLoadedIds.delete(Number(r.id));v13Loaded[requested?'add':'delete'](Number(r.id));v13RenderSummary(v13Filtered);message('Carregamento atualizado.');}catch(e){check.checked=!requested;message(e.message,true);}finally{check.disabled=!r.is_active||status==='NÃO EMBARCOU';}};
   toggle.append(check);loadedCell.append(toggle);
  }
  if(which==='routes'){
   const driverCell=tr.children[10],edit=document.createElement('button');edit.className='driver-picker-trigger';edit.textContent=(status==='NÃO EMBARCOU'?'Não embarcou':r.driver_name||'Selecionar motorista')+'  ▾';edit.disabled=!r.is_active;edit.title='Escolher motorista ou registrar não embarque';edit.onclick=()=>inlineAssign(r,driverCell);driverCell.textContent='';driverCell.append(edit);
   tr.classList.add('program-mobile-row');
   Array.from(tr.children).forEach((td,j)=>td.dataset.programLabel=headers[j]);
   const card=document.createElement('div');card.className='program-mobile-card';
   const make=(cls,value)=>{const el=document.createElement('div');el.className=cls;el.textContent=value;return el;};
   const head=make('program-mobile-head','');head.append(make('program-mobile-plan','PLANO '+(r.plan_number||'—')),make('program-mobile-date',brDate(r.route_date)));
   const name=make('program-mobile-driver',r.driver_name||'Motorista não informado');
   const meta=make('program-mobile-meta',[r.city||'—',r.gross_weight==null?'— kg':Number(r.gross_weight).toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg',r.delivery_count==null?'Entregas não informadas':r.delivery_count+' '+(Number(r.delivery_count)===1?'entrega':'entregas'),r.plate||'—'].join(' · '));
   const foot=make('program-mobile-footer',''),mobileStatus=make('program-mobile-status',status);mobileStatus.dataset.status=status;foot.append(mobileStatus);
   const action=document.createElement('button');action.type='button';action.className='program-action-primary';setProgramToolbarLabel(action,'Editar escala','Escala');action.disabled=edit.disabled;
   const details=document.createElement('button');details.type='button';details.className='program-action-details secondary';
   const setExpanded=expanded=>{tr.classList.toggle('program-expanded',expanded);details.textContent=expanded?'Recolher':'Detalhes';details.setAttribute('aria-expanded',String(expanded));};
   setExpanded(false);details.onclick=()=>setExpanded(!tr.classList.contains('program-expanded'));action.onclick=()=>{setExpanded(true);edit.click();};
   const actions=make('route-card-actions','');actions.append(action,details);foot.append(actions);card.append(head,name,meta,foot);
   if(r.branch_code==='LONDRINA'&&financeOwner&&r.parent_route_id==null){
    const negotiate=()=>{const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent='Negociar frete';b.onclick=()=>openLondrinaNegotiation(r).catch(e=>message(e.message,true));return b;};
    const combine=()=>{const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent='Combinar planos';b.onclick=()=>openLondrinaGroup(r).catch(e=>message(e.message,true));return b;};
    const more=document.createElement('button');more.type='button';more.className='program-action-more secondary';more.textContent='Mais';more.setAttribute('aria-label','Mais ações do plano '+(r.plan_number||''));
    const extras=make('program-mobile-extra-actions hidden','');extras.id='program-extra-actions-'+r.id;extras.append(negotiate(),combine());
    more.setAttribute('aria-controls',extras.id);more.setAttribute('aria-expanded','false');
    more.onclick=()=>{const open=extras.classList.toggle('hidden')===false;more.textContent=open?'Menos':'Mais';more.setAttribute('aria-expanded',String(open));};
    actions.append(more);card.append(extras);
    const br=document.createElement('br'),desktopNegotiate=negotiate(),desktopCombine=combine();
    for(const el of [br,desktopNegotiate,desktopCombine])el.classList.add('program-finance-desktop');
    driverCell.append(br,desktopNegotiate,desktopCombine);
   }
   actions.append(route360Button(r,true));tr.children[0].append(card);routeBranchIdentity(tr,card,r.branch_code);

  }else{
   const sacStatusCell=tr.children[13],gmCell=tr.children[14];
   const select=document.createElement('select');select.className='sac-inline-select sac-status-select';
   const statuses=['EMPLACAR','PROGRAMADO','EM ROTA','CONCLUÍDO','NÃO EMBARCOU','CONTINUAR ROTA','TRANSFERIR CARRO'];
   for(const st of statuses){const o=document.createElement('option');o.value=st;o.textContent=st;select.append(o);}
   select.value=statuses.includes(status)?status:'EMPLACAR';
   if(status==='CONTINUAR ROTA'||status==='TRANSFERIR CARRO'){select.disabled=true;select.title='Viagem original encerrada por continuidade/transferência';}select.disabled=!r.is_active;
   const styleStatus=()=>{
    select.dataset.status=select.value;
    const responsibility=continuityColors.get(Number(r.id));
    select.dataset.continuityResponsibility=select.value==='CONTINUAR ROTA'?(responsibility||'NAO_CLASSIFICADA'):'';
    if(select.value==='CONTINUAR ROTA')select.title=responsibility==='TRANSPORTADORA'?'Continuidade por custo INNOVA (sem receita adicional)':responsibility==='CLIENTE_AUTORIZADO'?'Continuidade autorizada pelo cliente (com receita adicional)':'Responsabilidade financeira não identificada';
   };styleStatus();select.addEventListener('input',styleStatus);
   select.onchange=async()=>{
    const next=select.value,previous=status;
    if(next==='CONTINUAR ROTA'||next==='TRANSFERIR CARRO'){select.value=previous;styleStatus();return;}
    select.disabled=true;
    try{
     if(next==='NÃO EMBARCOU'){
      const reason=prompt('Justificativa obrigatória para NÃO EMBARCOU (ex.: motorista não compareceu):');
      if(reason===null){select.value=previous;return;}
      if(!reason.trim())throw Error('Informe uma justificativa para NÃO EMBARCOU.');
      if(!confirm('Confirmar NÃO EMBARCOU? A rota será preservada no histórico, sem contabilizar frete.')){select.value=previous;return;}
      await rpc('pcd_v9_no_board',{p_route_id:r.id,p_reason:reason.trim()});
     }else{
      await rpc('pcd_v8_sac',{p_route_id:r.id,p_status:next,p_gm:r.gm_status||null,p_notes:r.sac_notes||'',p_route_date:r.route_date||r.loading_on});
     }
     await loadRoutes('sac');message('Status da rota atualizado.');
    }catch(e){select.value=previous;styleStatus();message(e.message,true);}
    finally{select.disabled=!r.is_active;}
   };
   sacStatusCell.textContent='';sacStatusCell.append(select);
   // Mobile SAC: expose the same validated status action directly in the card.
   const mobileState=tr.querySelector('.sac-native-status');
   if(mobileState){
    const mobileSelect=select.cloneNode(true);
    mobileSelect.classList.add('sac-native-status');
    mobileSelect.setAttribute('aria-label','Alterar status da rota '+r.plan_number);
    mobileSelect.title='Alterar status da rota';
    mobileSelect.style.cssText='width:auto;max-width:100%;min-width:0;min-height:36px;cursor:pointer;appearance:auto;';
    const syncMobileStatus=()=>{mobileSelect.value=select.value;mobileSelect.dataset.status=select.value;mobileSelect.dataset.continuityResponsibility=select.dataset.continuityResponsibility||'';mobileSelect.disabled=select.disabled||['CONTINUAR ROTA','TRANSFERIR CARRO'].includes(status);};
    syncMobileStatus();
    mobileSelect.onchange=async()=>{select.value=mobileSelect.value;styleStatus();mobileSelect.disabled=true;try{await select.onchange();}finally{styleStatus();syncMobileStatus();}};
    mobileState.replaceWith(mobileSelect);
   }
   const gm=document.createElement('select');gm.className='sac-inline-select sac-gm-select';
   for(const [value,label] of [['','—'],['GM OK','GM OK'],['ROTA ATRIBUIDA','ROTA ATRIBUÍDA'],['ENTREGANDO','ENTREGANDO'],['FINALIZAÇÃO','FINALIZAÇÃO'],['NÃO USOU GM','NÃO USOU GM']]){
    const o=document.createElement('option');o.value=value;o.textContent=label;gm.append(o);
   }
   // Existing legacy value stays visible until the operator chooses one of the four supported options.
   if(r.gm_status&&!Array.from(gm.options).some(o=>o.value===r.gm_status)){
    const legacy=document.createElement('option');legacy.value=r.gm_status;legacy.textContent=r.gm_status+' (anterior)';gm.append(legacy);
   }
   gm.value=r.gm_status||'';gm.disabled=!r.is_active||status==='NÃO EMBARCOU';
   const styleGm=()=>{gm.dataset.status=gm.value;};styleGm();gm.addEventListener('input',styleGm);
   gm.onchange=async()=>{
    const next=gm.value,previous=r.gm_status||'';gm.disabled=true;
    try{
     await rpc('pcd_v8_sac',{p_route_id:r.id,p_status:status==='EMPLACAR'?'EMPLACAR':status,p_gm:next||null,p_notes:r.sac_notes||'',p_route_date:r.route_date||r.loading_on});
     await loadRoutes('sac');message('GreenMile atualizado.');
    }catch(e){gm.value=previous;styleGm();message(e.message,true);}
    finally{gm.disabled=!r.is_active||status==='NÃO EMBARCOU';}
   };
   gmCell.textContent='';gmCell.append(gm);
  }
 });

 if(which==='sac'){
  // Consulta em lote, limitada aos IDs da pagina. A RPC nao retorna dados financeiros.
  try{
   const gmRows=await rpc('pcd_gm_v1344_get',{p_route_ids:data.map(r=>Number(r.id))});
   const gmById=new Map((gmRows||[]).map(x=>[Number(x.route_id),x]));
   target.querySelectorAll('tbody tr').forEach((tr,i)=>{
    const r=data[i], cell=tr.children[15], rec=gmById.get(Number(r.id));
    const auto=rec?.auto_completed,manual=rec?.manual_completed;
    const value=norm(r.route_status)==='NAOEMBARCOU'?0:(manual!==null&&manual!==undefined?manual:auto);
    const total=Number(r.delivery_count)||0;
    const btn=document.createElement('button');btn.type='button';btn.className='gm-performance-btn';
    const ratio=value===null||value===undefined||total<=0?null:Math.max(0,Math.min(1,Number(value)/total));
    btn.classList.add('gm-performance-indicator');
    btn.dataset.level=ratio===null?'none':ratio<0.4?'low':ratio<0.75?'mid':'high';
    btn.textContent=value===null||value===undefined?'—':String(value);
    btn.setAttribute('aria-label','Performance '+(value??'não informada')+' de '+total+' paradas. Clique para editar.');
    btn.title=(manual!==null&&manual!==undefined?'Ajuste manual':'Importação GreenMile')+' · '+(ratio===null?'Sem dados':Math.round(ratio*100)+'% das '+total+' entregas')+' · Clique para editar';
    btn.dataset.source=norm(r.route_status)==='NAOEMBARCOU'?'no-board':manual!==null&&manual!==undefined?'manual':rec?'csv':'none';
    if(norm(r.route_status)==='NAOEMBARCOU'){btn.disabled=true;btn.title='NÃO EMBARCOU · Performance 0';}
    btn.onclick=()=>{
     modal('Performance GreenMile','Plano '+r.plan_number+' · '+brDate(r.route_date),
      '<p>Paradas realizadas conforme Resumo da Rota: <b>'+esc(auto??'Nao importado')+'</b></p>'+ 
      '<label>Quantidade confirmada manualmente (deixe vazio para usar o CSV)</label><input id="gm-manual-count" type="number" min="0" max="'+total+'" step="1" value="'+esc(manual??'')+'">'+
      '<p class="muted">Indicador de paradas realizadas, nao comprovacao de entrega ou assinatura digital.</p>',
      async()=>{
       const raw=$('gm-manual-count').value.trim();const val=raw===''?null:Number(raw);
       if(val!==null&&(!Number.isInteger(val)||val<0||val>total))throw Error('Informe quantidade entre 0 e '+total);
       await rpc('pcd_gm_v1344_manual',{p_route_id:Number(r.id),p_completed:val});
      });
    };
    cell.textContent='';cell.append(btn);
   });
  }catch(e){console.warn('GreenMile nao disponivel:',e.message);}
 }
 // Atualizar apenas a coluna visivel; sem gravacao no Supabase.
 // No SAC, executar apos reordenar as colunas (abaixo).
 if(which==='routes')void fillOperationalValues(target,data,which);
 // V13.43: reorganizar apenas a apresentacao SAC DEPOIS de configurar
 // os controles, preservando os indices originais usados pelos eventos.
 if(which==='sac'){
  const order=[0,1,6,7,8,9,15,10,11,12,13,14,2,3,4,5];
  const reorder=tr=>{
   const cells=Array.from(tr.children);
   if(cells.length!==order.length)return;
   order.forEach(index=>tr.appendChild(cells[index]));
  };
  target.querySelectorAll('thead tr,tbody tr').forEach(reorder);
  void fillOperationalValues(target,data,which);
 }
 {
  // Indicadores carregados somente para os planos da pagina visivel; limite de concorrencia.
  const jobs=data.map((r,i)=>({r,tr:target.querySelectorAll('tbody tr')[i]}));
  let cursor=0;
  const worker=async()=>{
   while(cursor<jobs.length){
    const {r,tr}=jobs[cursor++];
    if(!tr||!r.plan_number)continue;
    try{
     const occurrences=await rpc('pcd_v9_list_occurrences',{p_plan:r.plan_number});
     if(!tr.isConnected||!Array.isArray(occurrences)||!occurrences.length)continue;
     const cell=tr.children[0],wrap=cell.querySelector('.plan-whatsapp-wrap')||cell;
     const indicator=document.createElement('button');indicator.type='button';
     const open=occurrences.filter(o=>o.status!=='ENCERRADA'&&o.status!=='CANCELADA').length;
     indicator.className='v1321-occ-chip '+(open?'v1321-occ-pending':'v1321-occ-closed');
     const icon=document.createElement('span');icon.className='v1321-occ-icon';icon.setAttribute('aria-hidden','true');
     icon.innerHTML=open
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m10.29 3.86-8.47 14.14A2 2 0 0 0 3.53 21h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>';
     const count=document.createElement('span');count.className='v1321-occ-count';count.textContent=String(occurrences.length);
     indicator.append(icon,count);
     indicator.title=occurrences.length+' ocorrência(s) neste plano ('+open+' pendente(s)). Clique para consultar.';
     indicator.setAttribute('aria-label','Abrir '+occurrences.length+' ocorrências do plano '+r.plan_number);
     indicator.onclick=()=>openPlanInvoices(r);
     wrap.append(indicator);
    }catch(e){/* Nao bloquear a Programacao se a consulta de ocorrencias falhar. */}
   }
  };
  void Promise.all(Array.from({length:Math.min(4,jobs.length)},()=>worker()));
 }
 $(prefix+'-page').textContent=`${a.total} rotas · página ${pages[which]+1}`;
 $(prefix+'-prev').disabled=pages[which]===0;$(prefix+'-next').disabled=(pages[which]+1)*50>=a.total;
 if(which==='routes'&&pages.routes===0)void renderLondrinaPreparation(preparationGeneration);
}
function routeDisplayStatus(r){const st=norm(r.route_status);if(st==='NAOEMBARCOU')return 'NÃO EMBARCOU';if(st==='CONTINUARROTA')return 'CONTINUAR ROTA';if(st==='TRANSFERIRCARRO')return 'TRANSFERIR CARRO';if(st==='PROGRAMAR'||st==='EMPLACAR')return (r.driver_name||r.driver_id)?'PROGRAMADO':'EMPLACAR';if(st==='PROGRAMADO')return (r.driver_name||r.driver_id)?'PROGRAMADO':'EMPLACAR';return r.route_status||((r.driver_name||r.driver_id)?'PROGRAMADO':'EMPLACAR');}


// V13.44: importacao CSV Resumo da Rota; nenhuma credencial GreenMile e utilizada.
$('gm-import-btn').onclick=()=>$('gm-import-file').click();
$('gm-import-file').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 const button=$('gm-import-btn');button.disabled=true;
 try{
  const text=await file.text();const first=text.replace(/^\uFEFF/,'').split(/\r?\n/,1)[0];
  const sep=first.includes('\t')?'\t':first.includes(';')?';':',';
  const grid=parseDelimited(text.replace(/^\uFEFF/,''),sep);
  if(grid.length<2)throw Error('CSV sem registros.');
  const headers=grid.shift().map(x=>norm(x));
  const idx=name=>headers.indexOf(norm(name));
  for(const key of ['Chave','Data da rota','Realizado Realizadas','Rota Finalizada Data'])if(idx(key)<0)throw Error('Coluna ausente: '+key);
  // V13.47: a data GreenMile e a data de faturamento/criacao, nao a data TMS.
  // Agrupar por plano + inicio REAL da execucao, nunca somar linhas repetidas.
  const parsed=grid.map((row,i)=>{
   const get=k=>String(row[idx(k)]??'').trim();const plan=get('Chave');if(!plan)return null;
   const raw=get('Realizado Realizadas');const count=Number(raw.replace(',','.'));
   if(!Number.isInteger(count)||count<0)throw Error('Linha '+(i+2)+': quantidade realizada invalida.');
   const date=get('Data da rota');const m=date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
   if(!m)throw Error('Linha '+(i+2)+': data invalida: '+date);
   const start=get('Início da Rota / Data');const sm=start.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
   const execDate=sm?`${sm[3]}-${sm[2]}-${sm[1]}`:null;
   const ended=get('Rota Finalizada Data');
   const started=!!sm;
   return {plan_number:plan,gm_route_date:`${m[3]}-${m[2]}-${m[1]}`,execution_date:execDate,auto_completed:count,gm_finished:!!ended&&ended!=='-',gm_started:started,source_line:i+2};
  }).filter(Boolean);
  if(!parsed.length)throw Error('Nenhuma rota encontrada no CSV.');
  let performance='Não informado';
  try{const gm=await rpc('pcd_gm_v1344_get',{p_route_ids:[Number(r.id)]});const rec=(gm||[])[0];const done=rec?.manual_completed??rec?.auto_completed;const total=Number(r.delivery_count)||0;if(done!=null&&total>0)performance=`${done}/${total} (${Math.round(100*Number(done)/total)}%)`;}catch(e){console.warn('Performance WhatsApp não disponível',e);}
  const groups=new Map();
  for(const rec of parsed){const key=rec.plan_number+'|'+(rec.execution_date||'SEM_EXECUCAO');
   if(!groups.has(key))groups.set(key,[]);groups.get(key).push(rec);
  }
  const records=[];let conflicted=0;
  for(const rows of groups.values()){
   // Mesmo plano e mesma execucao: contagens diferentes sao inconclusivas.
   const counts=new Set(rows.map(x=>x.auto_completed));
   if(counts.size>1){conflicted+=rows.length;continue;}
   records.push({...rows[0],gm_finished:rows.some(x=>x.gm_finished),gm_started:rows.some(x=>x.gm_started)});
  }
  const response=await rpc('pcd_gm_v1344_import',{p_rows:records});
  $('gm-import-feedback').textContent='Vinculados: '+response.updated+' | Ignorados: '+response.skipped+' | Ambíguos: '+response.ambiguous+' | Sem embarque: '+response.no_board+' | Repetidos: '+response.duplicates+' | Conflitos CSV: '+conflicted+' | GM atualizados: '+(response.gm_updated??0)+' | GM preservados: '+(response.gm_preserved??0);
  await loadRoutes('sac');message(response.updated>0?'GreenMile importado: '+response.updated+' rotas vinculadas. Confira as divergencias.':'Nenhuma rota vinculada. Confira o resumo de divergências da importação.',response.updated===0);
 }catch(err){message('Falha na importacao GreenMile: '+err.message,true);}finally{button.disabled=false;e.target.value='';}
};
$('sac-invoice')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('sac-filter').click();}});
for(const which of ['routes','sac']){const prefix=which==='sac'?'sac':'route';$(prefix+'-filter').onclick=()=>{pages[which]=0;loadRoutes(which).catch(e=>message(e.message,true));};$(prefix+'-prev').onclick=()=>{pages[which]--;loadRoutes(which).catch(e=>message(e.message,true));};$(prefix+'-next').onclick=()=>{pages[which]++;loadRoutes(which).catch(e=>message(e.message,true));};$('refresh-'+which).onclick=()=>loadRoutes(which).catch(e=>message(e.message,true));}
function modal(title,summary,body,fn){$('modal-save').classList.remove('hidden');$('modal-save').textContent='Salvar';$('modal-save').disabled=false;$('modal-title').textContent=title;$('modal-summary').textContent=summary;$('modal-body').innerHTML=body;modalSave=fn;$('modalbg').classList.remove('hidden');}
$('modal-close').onclick=()=>{$('modalbg').classList.add('hidden');};$('modal-save').onclick=async()=>{try{$('modal-save').disabled=true;await modalSave();$('modalbg').classList.add('hidden');await refreshMetrics();if(tab==='recipients')await loadRecipients();else if(tab==='billing')await loadBilling();else await loadRoutes(tab==='sac'?'sac':'routes');message('Alteração salva com sucesso.');}catch(e){message(e.message,true);}finally{$('modal-save').disabled=false;}};
const PROFILE_ORDER=['FIORINO','VAN','VUC','MEDIO'];
function brDate(s){if(!s)return '—';const m=String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]}`:String(s);}
function isoDateBR(s){const m=String(s||'').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)throw Error('Informe a data em DD/MM/AAAA');const iso=`${m[3]}-${m[2]}-${m[1]}`;const d=new Date(iso+'T12:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==iso)throw Error('Data inválida');return iso;}
function driverPriority(d,r){const want=PROFILE_ORDER.indexOf(norm(r.vehicle_profile)),got=PROFILE_ORDER.indexOf(norm(d.profile));const available=d.day_status==='DISPONIVEL';return (available?0:10)+(got===want?0:got>want?1:2);}
async function assignDriver(r,id){
 const d=(await rpc('pcd_v8_drivers',{p_date:r.route_date||r.loading_on})).find(x=>Number(x.id)===Number(id));if(!d)throw Error('Motorista não encontrado');
 const desired=PROFILE_ORDER.indexOf(norm(r.vehicle_profile)),actual=PROFILE_ORDER.indexOf(norm(d.profile));if(actual<desired&&!confirm('O perfil do motorista é inferior ao solicitado. Confirmar negociação excepcional?'))return false;
 let branchConfirmed=false,secondConfirmed=false,home=null,routeBranch=null;
 for(let attempt=0;attempt<4;attempt++){
  const result=await rpc('pcd_core_assign',{p_route_id:r.id,p_driver_id:Number(id),p_confirm_second:secondConfirmed,p_confirm_branch:branchConfirmed,p_expected_home:home,p_expected_branch:routeBranch});
  if(result.requires_branch_confirmation){home=result.home_branch;routeBranch=result.route_branch;if(!confirm('Motorista não está em sua base de operação. Filial de vínculo: '+coreBranchName(home)+'; filial da rota: '+coreBranchName(routeBranch)+'. Confirma a escala?'))return false;branchConfirmed=true;continue;}
  if(result.requires_confirmation){if(!confirm(result.message||'Motorista indisponível ou com outra rota. Confirma a escala negociada?'))return false;secondConfirmed=true;continue;}
  if(result.ok===true)return true;
  throw Error('Escala não confirmada pelo banco');
 }
 throw Error('Dados da escala alterados. Atualize a programação e tente novamente.');
}
async function openAssign(r){const all=await rpc('pcd_v8_drivers',{p_date:r.route_date||r.loading_on});const eligible=all.filter(d=>d.base_status!=='INATIVO').sort((a,b)=>driverPriority(a,r)-driverPriority(b,r)||a.name.localeCompare(b.name,'pt-BR'));const options=eligible.map(d=>`<option value="${d.id}">${esc(d.name)} · ${esc(d.profile)} · ${esc(d.plate)} · ${esc(coreBranchName(d.home_branch_code))} · ${esc(d.day_status)}${Number(d.routes_count)?' ('+d.routes_count+' rota(s))':''}</option>`).join('');modal('Escalar motorista',`Plano ${r.plan_number} · ${brDate(r.route_date||r.loading_on)} · ${r.city} · ${r.vehicle_profile}`,`<label>Motoristas (compatíveis disponíveis primeiro)</label><select id="pick-driver"><option value="">Selecione...</option>${options}</select><p class="muted" id="pick-plate">A placa será preenchida automaticamente.</p><p class="note">Motoristas de perfil inferior, já programados ou indisponíveis exigem confirmação. Hierarquia: FIORINO &lt; VAN &lt; VUC &lt; MEDIO.</p>`,async()=>{const id=Number($('pick-driver').value);if(!id)throw Error('Selecione o motorista');if(!await assignDriver(r,id))throw Error('Escala cancelada');});$('pick-driver').onchange=()=>{const d=eligible.find(x=>x.id===Number($('pick-driver').value));$('pick-plate').textContent=d?`Placa: ${d.plate} · ${d.profile}`:'Selecione um motorista';};}
function openContinuity(r,action="CONTINUAR"){
 const d=r.route_date||r.loading_on||'';
 modal(action==='TRANSFERIR'?'Transferir carro':'Continuar rota',`Plano ${r.plan_number} · ${brDate(d)} · ${r.city||''}`,
 `<p class="note">${action==='TRANSFERIR'?'Transferência do atendimento para outro veículo/motorista, mantendo vínculo com a viagem original.':'Segunda viagem para concluir entregas pendentes.'}</p><label>Data da segunda viagem</label><input type="date" id="continuity-date" value="${esc(d)}" required>
 <label>Motorista responsável</label><select id="continuity-driver"><option value="">Selecione...</option></select>
 <label>Quantidade de entregas pendentes</label><input type="number" id="continuity-deliveries" min="1" max="${Number(r.delivery_count)||9999}" step="1" placeholder="Entregas ainda pendentes">
 <label>Responsabilidade financeira</label><select id="continuity-responsibility"><option value="TRANSPORTADORA">Continuidade por responsabilidade da transportadora</option><option value="CLIENTE_AUTORIZADO">Frete adicional autorizado pelo cliente</option></select>
 <label>Justificativa</label><textarea id="continuity-reason" maxlength="2000" placeholder="Descreva o motivo da continuidade"></textarea>
 <label>Referência da autorização do cliente (se aplicável)</label><input id="continuity-authorization" maxlength="250" placeholder="E-mail, chamado ou responsável">
 <p class="note">Valores financeiros são calculados e consultados somente no Faturamento. Esta tela não apresenta tarifas ou custos.</p>`,
 async()=>{
  const date=$('continuity-date').value;
  const driverId=Number($('continuity-driver').value);
  const deliveries=Number($('continuity-deliveries').value);
  const responsibility=$('continuity-responsibility').value;
  const reason=$('continuity-reason').value.trim();
  const authorization=$('continuity-authorization').value.trim();
  if(!date||!driverId||!Number.isInteger(deliveries)||deliveries<1||deliveries>Number(r.delivery_count||9999))throw Error('Informe data, motorista e quantidade válida de entregas pendentes.');
  if(reason.length<10)throw Error('Informe justificativa com pelo menos 10 caracteres.');
  if(responsibility==='CLIENTE_AUTORIZADO'&&!authorization)throw Error('Informe a referência da autorização do cliente.');

  await rpc('pcd_v1326_create_continuity',{p_parent_route_id:Number(r.id),p_route_date:date,p_driver_id:driverId,p_delivery_count:deliveries,p_responsibility:responsibility,p_reason:reason,p_authorization:authorization||null,p_action:action});
 });

 rpc('pcd_v8_drivers',{p_date:d}).then(drivers=>{
  const sel=$('continuity-driver');if(!sel)return;
  for(const x of drivers.filter(x=>x.base_status!=='INATIVO')){const opt=document.createElement('option');opt.value=x.id;opt.textContent=`${x.name} · ${x.profile} · ${x.plate}`;sel.append(opt);}
 }).catch(e=>message(e.message,true));
}
function openReschedule(r){modal('Reprogramar data',`Plano ${r.plan_number} · data atual ${brDate(r.route_date||r.loading_on)}`,`<label>Nova data (DD/MM/AAAA)</label><input id="new-route-date" placeholder="17/11/2026" value="${brDate(r.route_date||r.loading_on)}"/><label>Justificativa obrigatória</label><textarea id="new-route-reason" maxlength="2000" placeholder="Ex.: atraso na separação da 3 Corações; carregamento concluído às 09:00."></textarea><p class="note">Mesma rota e mesmo frete: nenhuma nova receita ou despesa será criada.</p>`,async()=>{await rpc('pcd_v9_reschedule',{p_route_id:r.id,p_new_date:isoDateBR($('new-route-date').value),p_reason:$('new-route-reason').value});});}
function openNoBoard(r){modal('Registrar NÃO EMBARCOU',`Plano ${r.plan_number} · ${brDate(r.route_date||r.loading_on)}`,`<label>Justificativa obrigatória</label><textarea id="no-board-reason" maxlength="2000" placeholder="Explique por que a rota ofertada não foi atendida."></textarea><p class="note">A rota ficará no relatório, sem gerar novo frete.</p>`,async()=>{if(!confirm('Confirmar NÃO EMBARCOU para esta rota?'))throw Error('Cancelado');await rpc('pcd_v9_no_board',{p_route_id:r.id,p_reason:$('no-board-reason').value});});}
function openSAC(r){modal('Acompanhamento SAC',`Plano ${r.plan_number} · ${brDate(r.route_date||r.loading_on)} · Motorista: ${r.driver_name||'Não escalado'}`,`<div class="two"><div><label>Status da rota</label><select id="sac-route-status"><option>EMPLACAR</option><option>PROGRAMADO</option><option>EM ROTA</option><option>CONCLUÍDO</option></select></div><div><label>Status GreenMile</label><select id="sac-gm-status"><option value="">Não informado</option><option>ROTA ATRIBUIDA</option><option>ENTREGANDO</option><option>FINALIZAÇÃO</option><option>GM OK</option><option>NÃO USOU GM</option></select></div></div><label style="margin-top:14px">Observações</label><textarea id="sac-notes" maxlength="4000"></textarea><p class="muted">Para alterar a data, clique na data da rota. Para NÃO EMBARCOU, utilize a ação específica.</p>`,async()=>{await rpc('pcd_v8_sac',{p_route_id:r.id,p_status:$('sac-route-status').value,p_gm:$('sac-gm-status').value||null,p_notes:$('sac-notes').value,p_route_date:r.route_date||r.loading_on});});$('sac-route-status').value=r.route_status==='PROGRAMAR'?'EMPLACAR':r.route_status||'EMPLACAR';$('sac-gm-status').value=r.gm_status||'';$('sac-notes').value=r.sac_notes||'';}
function parseDelimited(text,sep){let rows=[],row=[],cell='',quote=false;for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){cell+='"';i++;}else quote=!quote;}else if(c===sep&&!quote){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}row.push(cell);if(row.some(v=>v.trim()))rows.push(row);return rows;}
function dateBR(s){s=String(s??'').trim();if(!s)return null;s=s.replace(/\./g,'/');let m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(m){let x=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;if(new Date(x+'T12:00:00Z').toISOString().slice(0,10)!==x)throw Error('Data inválida '+s);return x;}if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;throw Error('Data inválida '+s);}
function num(s){
  // Planilhas XLSX exportam valores decimais com ponto (83.032 = 83,032 kg).
  // Aceita kg e R$ sem perder a precisão. Para milhar, prefira separador explícito (1.234,56).
  const original=String(s??'').trim();
  let value=original.replace(/\s/g,'').replace(/^R\$/i,'').replace(/kg$/i,'').trim();
  if(!value)return null;
  if(value.includes(',')&&value.includes('.')){
    value=value.lastIndexOf(',')>value.lastIndexOf('.')?value.replace(/\./g,'').replace(',','.'):value.replace(/,/g,'');
  }else if(value.includes(',')){
    value=value.replace(',','.');
  }
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value))throw Error('Número inválido '+original);
  const n=Number(value);
  if(!Number.isFinite(n))throw Error('Número inválido '+original);
  return n;
}
function moneyBRImport(raw){
 const original=String(raw??'').trim();
 const value=original.replace(/^R\$/i,'').replace(/\s/g,'');
 if(!value)return null;
 // Coluna R$ da planilha: 21.070 = 21070, mas 21,07 = 21.07.
 if(/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(value))return Number(value.replace(/\./g,''));
 return num(raw);
}
function convert(obj){const get=n=>{const key=Object.keys(obj).find(k=>norm(k)===norm(n));return String(obj[key]??'').trim();};const plan=get('PLANO');if(!plan)return null;const loading_on=dateBR(get('DATA CAR'));if(!loading_on)throw Error('Plano '+plan+': DATA CAR obrigatória');return {plan_number:plan,complement:get('COMPLEMENTO'),transport:get('TRANS.'),destination:get('DESTINO'),city:get('CIDADE'),neighborhood:get('BAIRRO'),vehicle_profile:get('PERFIL'),gross_weight:num(get('PESO')),delivery_count:num(get('QTD ENTREGA')),invoiced_on:dateBR(get('DATA FATURADO')),operation_type:get('TIPO DE OPERAÇÃO'),merchandise_value:moneyBRImport(get('R$')),loading_on,loading_time:get('HOR. CAR'),driver_name:get('MOTORISTA'),plate:get('PLACA')};}
$('preview').onclick=async()=>{try{const raw=$('paste').value.trim();if(!raw)throw Error('Cole as rotas com o cabeçalho.');const sep=raw.split(/\r?\n/)[0].includes('\t')?'\t':',';const m=parseDelimited(raw,sep),head=m.shift().map(x=>x.trim());if(!head.some(x=>norm(x)==='PLANO')||!head.some(x=>norm(x)==='DATACAR'))throw Error('Inclua o cabeçalho PLANO e DATA CAR.');pending=m.filter(r=>r.some(v=>v.trim())).map((r,i)=>{try{return convert(Object.fromEntries(head.map((h,j)=>[h,r[j]||''])));}catch(e){throw Error(`Linha ${i+2}: ${e.message}`);}}).filter(Boolean);if(!pending.length||pending.length>1000)throw Error('Envie entre 1 e 1000 rotas.');checks=await rpc('pcd_v5_check_import',{p_rows:pending});const tbody=pending.map((r,i)=>[r.plan_number,r.loading_on,r.city,r.vehicle_profile,r.driver_name,checks[i].duplicate?'DUPLICADA':'NOVA','']);$('import-preview').innerHTML=table(['Plano','Data','Cidade','Perfil','Motorista','Análise','Decisão'],tbody);$('import-preview').querySelectorAll('tbody tr').forEach((tr,i)=>{const cell=tr.lastElementChild;if(checks[i].duplicate){const select=document.createElement('select');select.dataset.index=i;select.innerHTML='<option value="">Escolha...</option><option value="REENTREGA">Reentrega</option><option value="DUPLICADA_INATIVA">Duplicada — inativa</option><option value="NAO_EMBARCOU_REPROGRAMAR">Não embarcou — reprogramar</option>';select.onchange=()=>{let note=cell.querySelector('.v1322-reason');if(select.value==='NAO_EMBARCOU_REPROGRAMAR'){if(!note){note=document.createElement('textarea');note.className='v1322-reason';note.placeholder='Justificativa obrigatória (ex.: veículo quebrado na rota anterior)';note.maxLength=1000;note.rows=2;note.oninput=validateImport;cell.append(note);}}else if(note){note.remove();}validateImport();};cell.append(select);}else cell.textContent='Nova rota';});$('import-count').textContent=`${pending.length} rota(s) · ${checks.filter(x=>x.duplicate).length} duplicada(s)`;validateImport();message('Confira a análise. Duplicidades exigem decisão antes de salvar.');}catch(e){pending=[];checks=[];$('import-save').disabled=true;message(e.message,true);}};
function validateImport(){$('import-save').disabled=!pending.length||[...$('import-preview').querySelectorAll('select[data-index]')].some(s=>!s.value||(s.value==='NAO_EMBARCOU_REPROGRAMAR'&&!s.parentElement.querySelector('.v1322-reason')?.value.trim()));}
$('paste').oninput=()=>{$('import-save').disabled=true;pending=[];};
// Confirmação coletiva de feriado — uma decisão para todo o lote.
function holidayBR(iso){return String(iso).split('-').reverse().join('/');}
function holidayWeekday(iso){return new Intl.DateTimeFormat('pt-BR',{weekday:'short',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));}
function askImportHoliday(preview,count){
 return new Promise(resolve=>{
  const modalEl=$('holiday-import-modal'), expected=preview.expected_date;
  const options=preview.options||[];
  let selected=options.find(x=>x.date>=expected&&!x.weekend&&!x.holiday)?.date||expected;
  const reasonEl=$('holiday-import-reason');reasonEl.value='';
  $('holiday-import-date').textContent=holidayBR(expected)+' · '+holidayWeekday(expected);
  $('holiday-import-name').textContent=preview.holiday||'Data sugerida';
  $('holiday-import-description').textContent=`Escolha a data operacional das ${count} rota(s). A data de carregamento será preservada.`;
  const finish=value=>{modalEl.classList.add('hidden');resolve(value);};
  const custom=$('holiday-import-custom');custom.value=selected;custom.min=preview.today;custom.max=preview.max_date;
  function draw(){
   $('holiday-import-options').innerHTML=options.map(o=>`<button type="button" class="holiday-import-option ${o.date===selected?'is-selected':''}" data-holiday-date="${esc(o.date)}"><span class="weekday">${esc(o.date===preview.today?'Hoje':holidayWeekday(o.date))}</span><span class="day">${esc(o.date.slice(-2))}</span><span class="flag">${esc(o.holiday?'Feriado':o.weekend?'Fim sem.':'Dia útil')}</span></button>`).join('');
   $('holiday-import-options').querySelectorAll('[data-holiday-date]').forEach(b=>b.onclick=()=>{selected=b.dataset.holidayDate;custom.value=selected;draw();});
   $('holiday-import-summary').textContent=`${count} rota(s) para ${holidayBR(selected)}`;
  }
  custom.onchange=()=>{selected=custom.value;draw();};
  $('holiday-import-confirm').onclick=()=>{if(!custom.value||!custom.checkValidity()){custom.reportValidity();return;}const opt=options.find(x=>x.date===selected),reason=reasonEl.value.trim();if((opt?.holiday||opt?.weekend)&&reason.length<10){alert('Informe justificativa de pelo menos 10 caracteres.');return;}finish({date:selected,reason});};
  $('holiday-import-keep').onclick=()=>{selected=expected;custom.value=expected;draw();};
  $('holiday-import-close').onclick=()=>finish(null);
  draw();modalEl.classList.remove('hidden');
 });
}

$('import-save').onclick=async()=>{try{const decisions=Object.fromEntries([...$('import-preview').querySelectorAll('select[data-index]')].map(s=>[Number(s.dataset.index),s.value]));const payload=pending.map((r,i)=>({...r,decision:decisions[i]||'NOVO',reprogram_reason:decisions[i]==='NAO_EMBARCOU_REPROGRAMAR'?($('import-preview').querySelector(`select[data-index=\"${i}\"]`)?.parentElement.querySelector('.v1322-reason')?.value.trim()||''):undefined}));const calendar=await rpc('pcd_v8_import_calendar_preview');
 $('import-save').disabled=true;
 const decision=await askImportHoliday(calendar,payload.length);if(!decision)return;
 const a=await rpc('pcd_v8_import_calendar',{p_rows:payload,p_expected_date:calendar.expected_date,p_selected_date:decision.date,p_reason:decision.reason});$('paste').value='';$('import-preview').innerHTML='';pending=[];await refreshMetrics();message(`Importação salva. Novas: ${a.new} · Reentregas: ${a.redeliveries} · Não embarcou/reprogramado: ${a.no_board_reprogrammed||0} · Duplicadas inativas: ${a.inactive_duplicates}.`);await refreshHealth();}catch(e){message(e.message,true);}finally{$('import-save').disabled=!pending.length;}};
// V8: seleção na própria linha, com confirmação para rota adicional
async function inlineAssign(r,cell){
 try{
  const all=await rpc('pcd_v8_drivers',{p_date:r.route_date||r.loading_on});
  const eligible=all.filter(d=>d.base_status!=='INATIVO').sort((a,b)=>driverPriority(a,r)-driverPriority(b,r)||a.name.localeCompare(b.name,'pt-BR'));
  const overlay=document.createElement('div');overlay.className='driver-picker-overlay';
  const panel=document.createElement('div');panel.className='driver-picker-panel';
  panel.innerHTML='<div class="picker-heading">Selecionar motorista <button type="button" class="picker-close" aria-label="Fechar">×</button></div><input class="picker-search" placeholder="Buscar nome, placa ou perfil..." aria-label="Buscar motorista"><div class="picker-list"></div>';
  overlay.append(panel);document.body.append(overlay);
  const close=()=>overlay.remove();overlay.onclick=e=>{if(e.target===overlay)close();};panel.querySelector('.picker-close').onclick=close;
  const list=panel.querySelector('.picker-list');
  function render(){
   list.replaceChildren();
   const q=norm(panel.querySelector('.picker-search').value);
   const no=document.createElement('button');no.className='picker-no-board';no.innerHTML='<strong>Não embarcou</strong><small>Rota ofertada, mas não atendida · exige justificativa</small>';
   no.onclick=()=>{close();openNoBoard(r);};list.append(no);
   let last=-1;
   for(const d of eligible){if(q&&!norm(d.name+' '+d.plate+' '+d.profile+' '+coreBranchName(d.home_branch_code)).includes(q))continue;
    const priority=driverPriority(d,r);const group=priority>=10?3:priority===0?0:priority===1?1:2;
    if(group!==last){const h=document.createElement('div');h.className='picker-group';h.textContent=['Disponíveis · mesmo perfil','Disponíveis · perfil superior','Outros disponíveis','Programados ou indisponíveis'][group];list.append(h);last=group;}
    const btn=document.createElement('button');btn.className='picker-option';
    const name=document.createElement('span');name.className='picker-driver-name';name.textContent=d.name;
    const detail=document.createElement('small');detail.textContent=`${d.profile} · ${d.plate||'Sem placa'} · ${coreBranchName(d.home_branch_code)} · ${d.day_status}${Number(d.routes_count)?' · '+d.routes_count+' rota(s)':''}`;
    const marker=document.createElement('span');marker.className='picker-dot '+(d.day_status==='DISPONIVEL'?'yes':'no');
    const body=document.createElement('span');body.className='picker-driver-text';body.append(name,detail);btn.append(marker,body);
    btn.onclick=async()=>{btn.disabled=true;try{if(await assignDriver(r,d.id)){close();await loadRoutes('routes');await refreshMetrics();message('Motorista escalado com sucesso.');}}catch(e){message(e.message,true);}finally{btn.disabled=false;}};
    list.append(btn);
   }
  }
  panel.querySelector('.picker-search').oninput=render;render();panel.querySelector('.picker-search').focus();
 }catch(e){message(e.message,true);}
}
function invoiceDate(s){s=String(s??'').trim();if(!s)return null;if($('nf-date-format').value==='US'&&/^\d{1,2}[\/.]\d{1,2}[\/.]\d{4}$/.test(s)){const [month,day,year]=s.split(/[\/.]/);return dateBR(`${day}/${month}/${year}`);}return dateBR(s);}
function getNF(o,name){const k=Object.keys(o).find(k=>norm(k)===norm(name));return String(o[k]??'').trim();}
let nfSkipped=[];
function parseNFs(raw){nfSkipped=[];const sep=raw.split(/\r?\n/)[0].includes('\t')?'\t':raw.split(/\r?\n/)[0].includes(';')?';':',';const grid=parseDelimited(raw,sep);const head=grid.shift().map(x=>x.trim());const required=['Nº Nota fiscal','Dt. Faturamento','Cliente','Descrição Cliente','Ordem de Frete','Cidade','Peso Bruto','Valor da NFe'];for(const col of required)if(!head.some(h=>norm(h)===norm(col)))throw Error('Coluna obrigatória ausente: '+col);return grid.filter(r=>r.some(x=>x.trim())).map((r,i)=>{const o=Object.fromEntries(head.map((h,j)=>[h,r[j]||'']));const x={invoice_number:getNF(o,required[0]),invoiced_on:invoiceDate(getNF(o,required[1])),customer_code:getNF(o,required[2]),customer_name:getNF(o,required[3]),plan_number:getNF(o,required[4]),city:getNF(o,required[5]),gross_weight:num(getNF(o,required[6])),invoice_value:num(getNF(o,required[7]))};if(!x.invoice_number){nfSkipped.push({line:i+2,...x});return null;}if(!x.customer_code||!x.plan_number)throw Error('Linha '+(i+2)+': NF, cliente e ordem de frete são necessários para identificar a nota. Os demais campos podem ficar vazios.');return x;}).filter(Boolean);}
$('nf-file').onchange=async()=>{try{const f=$('nf-file').files[0];if(!f)return;if(f.name.toLowerCase().endsWith('.xlsx')){const XLSX=await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');const data=await f.arrayBuffer();const wb=XLSX.read(data,{type:'array',cellDates:true,cellText:true});const ws=wb.Sheets[wb.SheetNames[0]];const grid=XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:'',dateNF:'dd/mm/yyyy'});$('nf-date-format').value='BR';// Datas do XLSX já foram formatadas em dd/mm/aaaa.
$('nf-paste').value=grid.map(row=>row.map(v=>String(v??'').replace(/[\t\r\n]/g,' ')).join('\t')).join('\n');}else $('nf-paste').value=await f.text();message('Arquivo carregado. Clique em Conferir notas.');}catch(e){message(e.message,true);}};
$('nf-preview').onclick=()=>{try{nfPending=parseNFs($('nf-paste').value.trim());if(!nfPending.length||nfPending.length>1000)throw Error('Envie entre 1 e 1000 notas por lote.');$('nf-preview-table').innerHTML=table(['NF','Faturamento','Cliente','Destinatário','Plano','Cidade','Peso (kg)','Valor'],nfPending.map(x=>[x.invoice_number,x.invoiced_on,x.customer_code,x.customer_name,x.plan_number,x.city,(x.gross_weight==null?'':Number(x.gross_weight).toLocaleString('pt-BR')+' kg'),(x.invoice_value==null?'':Number(x.invoice_value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}))]));$('nf-count').textContent=nfPending.length+' nota(s) conferidas · '+nfSkipped.length+' linha(s) sem NF ignoradas';if(nfSkipped.length){const warning=document.createElement('p');warning.className='note';warning.textContent='Possíveis pré-ordens de coleta (não gravadas): '+nfSkipped.map(x=>`linha ${x.line}: ${x.customer_name||x.customer_code||'cliente não identificado'} / plano ${x.plan_number||'não informado'}`).join(' | ');$('nf-preview-table').prepend(warning);}$('nf-save').disabled=false;}catch(e){nfPending=[];$('nf-save').disabled=true;message(e.message,true);}};
$('nf-paste').oninput=()=>{$('nf-save').disabled=true;nfPending=[];};
$('nf-save').onclick=async()=>{try{if(!nfPending.length)throw Error('Confira as notas primeiro.');if(!confirm('Salvar '+nfPending.length+' notas fiscais no banco?'))return;$('nf-save').disabled=true;const a=await rpc('pcd_v8_import_invoices',{p_rows:nfPending});message(`Notas processadas: ${a.total}. Inseridas: ${a.inserted}. Atualizadas: ${a.updated}.`);nfPending=[];$('nf-paste').value='';$('nf-preview-table').innerHTML='';$('nf-count').textContent='';await rpc('pcd_v91_log_import',{p_kind:'NOTAS',p_source:'MANUAL',p_source_id:'notas-'+Date.now(),p_total:a.inserted||a.total||0,p_status:'SUCESSO',p_details:null});await refreshHealth();}catch(e){message(e.message,true);}};
// V13.58: somente numeros de plano completos no complemento operacional.
// Nunca interpretar datas, pesos ou valores como numero de plano.
function linkedOccurrencePlans(r){
 const main=String(r.plan_number??'').trim();
 const raw=String(r.complement??'');
 const candidates=raw.match(/(?<!\d)\d{9,12}(?!\d)/g)||[];
 return [main,...new Set(candidates.filter(x=>x!==main))];
}
// SAC: identificacao operacional por NFs quando a 3 Coracoes nao emite novo plano.
// Somente aceita uma lista curta de numeros de NF, nunca interpreta planos longos.
function operationalInvoiceNumbers(raw){
 const value=String(raw??'').trim();
 if(!/^[\d\s,;\/+-]+$/.test(value))return [];
 const parts=value.split(/[\s,;\/+-]+/).filter(Boolean);
 if(!parts.length||parts.length>30||parts.some(x=>x.length<5||x.length>9))return [];
 return [...new Set(parts.map(x=>x.replace(/^0+/, '')||'0'))];
}
async function invoicesForOperationalRoute(r){
 const numbers=operationalInvoiceNumbers(r.plan_number);
 if(!numbers.length)return {invoices:[],originalPlans:[],numbers:[]};
 const candidates=[...new Set(numbers.flatMap(n=>[n,n.padStart(9,'0')]))];
 const {data,error}=await db.from('pcd_v8_invoices').select('id,invoice_number,plan_number,customer_code,customer_name,city,gross_weight,invoice_value').in('invoice_number',candidates);
 if(error)throw Error('Nao foi possivel validar as notas da rota: '+error.message);
 const normalized=(data||[]).filter(n=>numbers.includes(String(n.invoice_number||'').replace(/^0+/, '')||'0'));
 const found=new Set(normalized.map(n=>String(n.invoice_number).replace(/^0+/, '')||'0'));
 if(numbers.some(n=>!found.has(n)))throw Error('Vinculo por NFs nao confirmado: uma ou mais notas da identificacao operacional nao foram localizadas. Verifique a importacao antes de abrir ocorrencia.');
 const unique=new Map();
 for(const nf of normalized){
  const key=String(nf.invoice_number).replace(/^0+/, '')||'0';
  if(unique.has(key)&&String(unique.get(key).plan_number)!==String(nf.plan_number))throw Error('NF '+key+' consta em mais de um plano. Validacao manual necessaria para evitar associacao incorreta.');
  unique.set(key,nf);
 }
 const invoices=[...unique.values()];
 if(invoices.some(n=>!String(n.plan_number||'').trim()))throw Error('Nota sem plano original: necessario validar antes de registrar ocorrencia.');
 return {invoices,originalPlans:[...new Set(invoices.map(n=>String(n.plan_number).trim()))],numbers};
}
// V13.71: valor informativo das NFs em rotas identificadas por numeros de notas.
// Nao altera o cadastro, faturamento ou qualquer valor financeiro persistido.
const operationalValueCache=new Map();
async function operationalInvoiceValue(r){
 const numbers=operationalInvoiceNumbers(r.plan_number);
 if(!numbers.length)return null;
 const key=numbers.join('|');
 if(!operationalValueCache.has(key)){
  const promise=invoicesForOperationalRoute(r).then(({invoices})=>{
   if(invoices.some(n=>n.invoice_value===null||n.invoice_value===undefined||!Number.isFinite(Number(n.invoice_value))))throw Error('Valor de NF ausente ou invalido');
   return invoices.reduce((sum,n)=>sum+Number(n.invoice_value),0);
  });
  operationalValueCache.set(key,promise);
  promise.catch(()=>{if(operationalValueCache.get(key)===promise)operationalValueCache.delete(key);});
 }
 return operationalValueCache.get(key);
}
async function fillOperationalValues(target,rows,which){
 const trs=[...target.querySelectorAll('tbody tr')];
 await Promise.all(rows.map(async(r,i)=>{
  if(!operationalInvoiceNumbers(r.plan_number).length)return;
  const cell=trs[i]?.children[7];
  if(!cell)return;
  try{
   const value=await operationalInvoiceValue(r);
   if(!cell.isConnected)return;
   cell.textContent=value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
   cell.title='Soma informativa das NFs vinculadas; nao altera o valor financeiro da rota';
  }catch(e){if(cell.isConnected)cell.title='Valor nao validado: '+e.message;console.warn('Valor de NFs nao confirmado na rota '+r.id,e.message);}
 }));
}
// SAC WhatsApp V13.66: copia localmente; nunca envia mensagem automaticamente.
async function copySacWhatsapp(text){
 try{await navigator.clipboard.writeText(text);message('Resumo copiado. Cole na conversa da 3 Corações.');}
 catch(e){const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();if(!ok)throw Error('Não foi possível copiar; verifique a permissão de área de transferência.');message('Resumo copiado. Cole no WhatsApp.');}
}
function sacWaText(o,route,performance){
 const nfs=(o.invoices||[]).map(x=>x.number||x.nf||x.invoice_number).filter(Boolean).join(', ')||'Não informado';
 const date=o.created_at?new Date(o.created_at).toLocaleString('pt-BR'):'Não informado';
 const count=Number(route.delivery_count)||0;
 const fields=[['NF',nfs],['Plano',o.origin_plan||o.plan_number||route.plan_number],['Código do cliente',o.customer_code||'Não informado'],['Motivo',o.reason||'Não informado'],['Descrição',o.description||'Não informado'],['Cidade',o.city||route.city||'Não informado'],['Motorista',route.driver_name||'Não informado'],['Quantidade de entregas do plano',count||'Não informado'],['Data/hora de abertura',date]];
 return '*INNOVA | OCORRÊNCIA OPERACIONAL*\n\n'+fields.map(([k,v])=>'*'+k+':* '+String(v)).join('\n');
}
function sacWaButton(title,onclick){const b=document.createElement('button');b.type='button';b.className='sac-wa-copy';b.textContent='◉';b.title=title;b.setAttribute('aria-label',title);b.onclick=async e=>{e.preventDefault();e.stopPropagation();b.disabled=true;try{await onclick();}catch(err){message(err.message||String(err),true);}finally{b.disabled=false;}};return b;}
async function openPlanInvoices(r){
 try{
  const operational=operationalInvoiceNumbers(r.plan_number);
  const byNF=operational.length?await invoicesForOperationalRoute(r):null;
  const plans=byNF?byNF.originalPlans:linkedOccurrencePlans(r).filter(Boolean);
  const [invoiceSets,reasons,occurrenceSets]=await Promise.all([
   Promise.all(plans.map(p=>rpc('pcd_v8_plan_invoices',{p_plan:p}))),
   rpc('pcd_v9_reasons'),
   Promise.all(plans.map(p=>rpc('pcd_v9_list_occurrences',{p_plan:p})))
  ]);
  const invoices=byNF?byNF.invoices:invoiceSets.flatMap((set,index)=>(Array.isArray(set)?set:[]).map(nf=>({...nf,plan_number:String(nf.plan_number||plans[index]).trim()})));
  const existing=occurrenceSets.flatMap((set,index)=>(Array.isArray(set)?set:[]).map(o=>({...o,origin_plan:plans[index]})));
  const groups=new Map();
  for(const nf of invoices){const key=String(nf.plan_number||'').trim()+'|'+String(nf.customer_code||'').trim();if(!groups.has(key))groups.set(key,[]);groups.get(key).push(nf);}
  const brMoney=n=>n==null?'—':Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const brWeight=n=>n==null?'—':Number(n).toLocaleString('pt-BR',{maximumFractionDigits:3})+' kg';
  let html=`<div class="note"><b>Motorista:</b> ${esc(r.driver_name||'Não informado')}<br><b>Plano:</b> ${esc(r.plan_number)} · ${esc(r.city||'—')}</div>`+(byNF?`<div class="note"><b>Identificacao operacional:</b> ${esc(r.plan_number)}<br><b>Plano(s) original(is) das NFs:</b> ${esc(plans.join(', '))}<br><small>Classificacao da viagem: validar historico da INNOVA; a identificacao por NFs nao comprova reentrega.</small></div>`:'')+`<div class="occ-stats"><span><b>${invoices.length}</b> NFs</span><span><b>${groups.size}</b> destinatários</span><span><b>${existing.length}</b> ocorrências registradas</span></div>`;
  if(!invoices.length)html+='<p class="note">Nenhuma nota vinculada ao plano. Importe as NFs e confira Ordem de Frete = PLANO.</p>';
  const groupOccKeys=[];
  for(const [key,notes] of groups){
   const [originPlan,code]=key.split('|');const name=notes[0].customer_name||'';const city=notes[0].city||'—';const customerOcc=existing.filter(o=>String(o.customer_code)===code&&String(o.origin_plan)===originPlan);const marker=customerOcc.length?(customerOcc.some(o=>o.status!=='ENCERRADA')?'🔴 ':'🟢 '):'';if(customerOcc.length)groupOccKeys.push({key,customerOcc});
   html+=`<details class="occ-customer" data-occ-group="${esc(key)}"><summary><strong>${marker}${esc(name||'Cliente não informado')} · Loja ${esc(code||'sem código')} · ${byNF?'Plano original':(originPlan===plans[0]?'Principal':'Complementar')} ${esc(originPlan)}</strong><small>${esc(code)} · ${esc(city)} · ${notes.length} NF(s) · ${brWeight(notes.reduce((sum,x)=>sum+Number(x.gross_weight||0),0))}</small></summary><div class="scroll"><table class="occ-table"><thead><tr><th><input type="checkbox" class="occ-select-all" aria-label="Selecionar notas do destinatário"></th><th>NF</th><th>Cód. cliente</th><th>Cliente</th><th>Cidade</th><th>Peso</th><th>Valor</th></tr></thead><tbody>`;
   for(const nf of notes)html+=`<tr><td><input type="checkbox" class="occ-nf" data-id="${Number(nf.id)}" data-customer="${esc(code)}" data-plan="${esc(originPlan)}"></td><td>${esc(nf.invoice_number)}</td><td>${esc(nf.customer_code||'—')}</td><td>${esc(nf.customer_name)}</td><td>${esc(nf.city)}</td><td>${brWeight(nf.gross_weight)}</td><td>${brMoney(nf.invoice_value)}</td></tr>`;
   html+='</tbody></table></div></details>';
  }
  if(invoices.length){
   html+=`<div class="occ-form"><div class="occ-two"><div><label>Motivo da ocorrência</label><select id="occ-reason"><option value="">Selecione...</option>${reasons.map(x=>`<option value="${Number(x.id)}">${esc(x.name)}</option>`).join('')}</select></div><div><label>Notas selecionadas</label><div id="occ-selected" class="occ-count">0 NF(s)</div></div></div><label>Descrição da ocorrência</label><textarea id="occ-description" maxlength="2000" placeholder="Descreva objetivamente o ocorrido e o apoio solicitado."></textarea><div class="occ-first-upload"><label for="occ-initial-files">Evidências (opcional)</label><input id="occ-initial-files" type="file" accept=".pdf,.jpg,.jpeg,.png" multiple><small>PDF, JPG ou PNG; até 10 MB por arquivo. Novos anexos podem ser adicionados depois.</small></div><button type="button" id="occ-create-send" class="occ-primary-send">Registrar e enviar ocorrência</button><p class="muted">Produção: o envio é direcionado somente aos e-mails ATIVOS cadastrados. Em caso de falha, utilize o histórico para reenviar sem duplicar a ocorrência.</p></div>`;
  }
  html+='<h3 class="occ-history-title">Histórico dos planos vinculados</h3>';
  if(!existing.length)html+='<p class="muted">Nenhuma ocorrência registrada neste plano.</p>';
  for(const o of existing){
   const nfs=(o.invoices||[]).map(x=>x.number).join(', ');
   html+=`<div class="occ-history"><b>OC-${new Date(o.created_at).getFullYear()}-${String(o.id).padStart(6,'0')}</b> · <span class="occ-status">${esc(o.status)}</span><div>${esc(o.customer_name)} · ${esc(o.city)} · ${esc(o.reason)} · Plano ${esc(o.origin_plan)}</div><small>NF(s): ${esc(nfs)} · ${new Date(o.created_at).toLocaleString('pt-BR')}</small><p>${esc(o.description)}</p><div class="occ-actions"><button class="small occ-manage" data-occ-id="${Number(o.id)}">Gerenciar / Anexos / Envio / Encerramento</button></div></div>`;
  }
  modal('Notas fiscais e ocorrências',`${byNF?'Identificacao por NFs '+r.plan_number+' · Plano original '+plans.join(', '):'Plano '+r.plan_number+(plans.length>1?' · Complemento(s): '+plans.slice(1).join(', '):'')} · ${r.city||'—'} · ${r.driver_name||'Motorista não escalado'}`,html,async()=>{});
  $('modal-save').classList.add('hidden');
  const body=$('modal-body');
  const createButton=$('occ-create-send');
  const feedback=document.createElement('p');feedback.setAttribute('role','alert');feedback.style.cssText='color:#a12626;white-space:normal;overflow-wrap:anywhere';if(createButton)createButton.before(feedback);
  if(createButton)createButton.onclick=async()=>{
   if(createButton.disabled)return;feedback.textContent='';
   let createdId=null;
   try{
    const marked=[...body.querySelectorAll('.occ-nf:checked')];
    if(!marked.length)throw Error('Selecione ao menos uma nota fiscal.');
    if(new Set(marked.map(x=>x.dataset.customer)).size!==1)throw Error('Registre uma ocorrência por código de cliente (loja).');
    if(new Set(marked.map(x=>x.dataset.plan)).size!==1)throw Error('Registre separadamente as notas de cada plano de origem.');
    const reason=Number($('occ-reason').value),description=$('occ-description').value.trim();
    if(!reason||!description)throw Error('Informe o motivo e a descrição.');
    const files=[...$('occ-initial-files').files];
    if(files.some(f=>!['application/pdf','image/jpeg','image/png'].includes(f.type)||f.size<1||f.size>10485760))throw Error('Anexo inválido. Utilize PDF/JPG/PNG de até 10 MB.');
    if(files.reduce((n,f)=>n+f.size,0)>12*1024*1024)throw Error('O total de anexos excede 12 MB.');
    createButton.disabled=true;createButton.textContent='Registrando ocorrência...';
    // A RPC exige que todas as NFs pertençam a p_plan. Registrar no plano real
    // da NF preserva a integridade e o envio sem alterar funcoes em producao.
    const created=await rpc('pcd_v9_create_occurrence',{p_plan:marked[0].dataset.plan,p_invoice_ids:marked.map(x=>Number(x.dataset.id)),p_reason_id:reason,p_description:description});
    createdId=Number(created.id||created.occurrence_id);
    if(!Number.isSafeInteger(createdId)||createdId<1)throw Error('Ocorrência criada, mas o identificador não foi retornado. Verifique o histórico antes de repetir.');
    const ids=[];
    for(const f of files){
     createButton.textContent='Anexando evidências...';
     const {data:{user},error:authError}=await db.auth.getUser();if(authError||!user)throw Error('Sessão expirada');
     const path=`${user.id}/${createdId}/${crypto.randomUUID()}-${f.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
     const {error:uploadError}=await db.storage.from('pcd-occurrences').upload(path,f,{contentType:f.type,upsert:false});if(uploadError)throw uploadError;
     ids.push(await rpc('pcd_v92_add_attachment',{p_occurrence_id:createdId,p_path:path,p_name:f.name,p_mime:f.type,p_size:f.size}));
    }
    createButton.textContent='Solicitando envio...';
    const queued=await rpc('pcd_v92_queue_email',{p_occurrence_id:createdId,p_kind:'INICIAL',p_note:'',p_attachment_ids:ids.map(Number)});
    const {data,error}=await db.functions.invoke('pcd-occurrence-send',{body:{queue_id:queued.id}});
    if(error){let detail=error.message;try{const payload=await error.context?.json?.();detail=payload?.error||payload?.message||detail;}catch{}throw Error('Fila #'+queued.id+': '+detail);}
    if(!data?.ok)throw Error('Fila #'+queued.id+': '+(data?.error||'Envio não confirmado'));
    message('Ocorrência registrada e aceita pelo provedor de e-mail da filial.');
    await openPlanInvoices(r);
   }catch(e){
    const detail=(createdId?'Ocorrência #'+createdId+' registrada, mas o envio não foi confirmado. Não registre novamente. Abra o histórico para verificar ou complementar. ':'Não foi possível registrar: ')+(e.message||String(e));feedback.textContent=detail;message(detail,true);
    createButton.disabled=Boolean(createdId);
    createButton.textContent=createdId?'Ocorrência registrada — confira o histórico':'Registrar e enviar ocorrência';
   }finally{if(!createdId)createButton.disabled=false;}
  };
  body.querySelectorAll('.occ-manage').forEach(b=>b.onclick=()=>manageOccurrence(Number(b.dataset.occId),r));
  const update=()=>{const n=body.querySelectorAll('.occ-nf:checked').length;const el=$('occ-selected');if(el)el.textContent=n+' NF(s)';};
  body.querySelectorAll('.occ-select-all').forEach(all=>all.onchange=()=>{all.closest('table').querySelectorAll('.occ-nf').forEach(c=>c.checked=all.checked);update();});
  body.querySelectorAll('.occ-nf').forEach(c=>c.onchange=update);
  // Um botão exclusivamente para cada loja com ocorrência, sem resumo geral.
  let performance='Não informado';
  try{const gm=await rpc('pcd_gm_v1344_get',{p_route_ids:[Number(r.id)]});const rec=(gm||[])[0];const done=rec?.manual_completed??rec?.auto_completed;const total=Number(r.delivery_count)||0;if(done!=null&&total>0)performance=`${done}/${total} (${Math.round(100*Number(done)/total)}%)`;}catch(e){console.warn('Performance WhatsApp não disponível',e);}
  for(const group of groupOccKeys){
   const details=[...body.querySelectorAll('details.occ-customer')].find(el=>el.dataset.occGroup===group.key);
   const summary=details?.querySelector('summary');if(!summary)continue;
   const wa=sacWaButton('Copiar ocorrência desta loja para WhatsApp',async()=>{
    if(group.customerOcc.length===1){await copySacWhatsapp(sacWaText(group.customerOcc[0],r,performance));return;}
    const choices=group.customerOcc.map((o,i)=>`${i+1} - ${o.reason||'Ocorrência'} (OC-${o.id})`).join('\n');
    const selected=prompt('Esta loja possui mais de uma ocorrência. Escolha o número para copiar:\n'+choices);
    if(selected===null)return;
    const index=Number(selected)-1;
    if(!Number.isInteger(index)||index<0||index>=group.customerOcc.length)throw Error('Selecione um número válido.');
    await copySacWhatsapp(sacWaText(group.customerOcc[index],r,performance));
   });
   wa.classList.add('sac-wa-customer');summary.querySelector('strong')?.after(wa);
  }

 }catch(e){message(e.message,true);}
}
// V13.69: cópia individual a qualquer momento na Gestão de Ocorrências.
async function copyManagedOccurrence(occId, route, fallback){
 const plan=String(route?.plan_number||fallback?.plan_number||'').trim();
 if(!plan)throw Error('Plano não identificado para esta ocorrência.');
 const records=await rpc('pcd_v9_list_occurrences',{p_plan:plan});
 const occurrence=(Array.isArray(records)?records:[]).find(o=>Number(o.id??o.occurrence_id)===Number(occId));
 if(!occurrence)throw Error('Não foi possível consultar os detalhes desta ocorrência.');
 const matched=(Array.isArray(v13Filtered)?v13Filtered:[]).find(r=>String(r.plan_number)===plan);
 const fullRoute={...fallback,...route,...matched,plan_number:plan};
 // Os detalhes completos são obtidos no servidor, não das células resumidas da tabela.
 await copySacWhatsapp(sacWaText(occurrence,fullRoute));
}
async function manageOccurrence(occId,route){
 try{
  const [history,files]=await Promise.all([rpc('pcd_v92_history',{p_occurrence_id:occId}),rpc('pcd_v92_attachments_for_occurrence',{p_occurrence_id:occId})]);
  const isLondrina=history.branch_code==='LONDRINA'||route.branch_code==='LONDRINA';
  const hasInitial=(history.emails||[]).some(x=>x.kind==='INICIAL');
  const initialSent=(history.emails||[]).some(x=>x.kind==='INICIAL'&&x.status==='ENVIADO');
  const pendingInitial=(history.emails||[]).find(x=>x.kind==='INICIAL'&&['PENDENTE','ERRO'].includes(x.status));
  const rows=(history.emails||[]).map(x=>`<div class="occ-history">${esc(x.kind)} · <b>${esc(x.status)}</b> · ${new Date(x.requested_at).toLocaleString('pt-BR')}${x.error?`<p class="error">${esc(x.error)}</p>`:''}</div>`).join('');
  const fileRows=files.map(f=>`<label class="occ-file"><input type="checkbox" class="occ-attach-select" value="${Number(f.id)}"> ${esc(f.name)} <small>(${Math.ceil(f.size/1024)} KB)</small></label>`).join('');
  const html=`<div class="occ-v92"><div class="note">Produção: envio somente aos destinatários <b>ATIVOS</b>. A lista é validada pelo Supabase antes do envio.</div>
  <h3>Evidências e anexos</h3><input id="occ-upload" type="file" accept=".pdf,.jpg,.jpeg,.png" multiple><button class="small" id="occ-upload-btn">Adicionar anexos</button><p class="muted">Até 10 MB por arquivo; PDF, JPG ou PNG. Para nota parcial/comprovante de encerramento, envie PDF.</p><div class="occ-files">${fileRows||'<small>Nenhum anexo cadastrado</small>'}</div>
  ${pendingInitial?`<div class="occ-retry-box"><b>Envio inicial pendente — fila #${Number(pendingInitial.id)}</b><p>Reprocesse a solicitação existente, sem criar outra ocorrência.</p><button id="occ-retry-initial" type="button">Processar envio pendente</button></div>`:''}
  ${initialSent?'<div class="occ-retry-box"><b>Reenviar ocorrência já comunicada</b><p>Gera novo envio aos destinatários ATIVOS atuais, sem criar outra ocorrência. O envio anterior permanece no histórico.</p><button type="button" id="occ-resend-original">Reenviar ocorrência</button></div>':''}
  <h3>Envio de ocorrência</h3><label>Complemento (se houver)</label><textarea id="occ-complement" rows="2" placeholder="Informações adicionais para o e-mail complementar"></textarea>
  <button id="occ-send-v92" class="small">${hasInitial?'Enviar e-mail complementar':'Enviar ocorrência inicial de teste'}</button><p class="muted">Selecione os anexos que devem acompanhar este envio. Novos anexos podem ser incluídos posteriormente.</p>
  <h3>Histórico de envios</h3>${rows||'<p class="muted">Nenhum envio nesta versão.</p>'}
  <h3>Encerramento</h3><label>Resultado final</label><select id="occ-close-result"><option value="">Selecione...</option><option>ENTREGUE</option><option>ENTREGUE PARCIAL</option><option>DEVOLUÇÃO TOTAL</option><option>REENTREGA</option><option>DEVOLUÇÃO PARCIAL</option></select><label>Senha de autorização 3 Corações</label><input id="occ-close-code" placeholder="Obrigatória para parcial ou devolução"><label>Observação de encerramento</label><textarea id="occ-close-note" rows="2"></textarea><button id="occ-close-btn" class="small" ${history.status==='ENCERRADA'?'disabled':''}>Encerrar ocorrência</button>${history.closing_result?`<p class="note">Encerrada: ${esc(history.closing_result)}</p>`:''}<div class="occ-modal-footer"><button type="button" class="secondary" id="occ-footer-close">Fechar</button></div></div>`;
  modal('Gestão da ocorrência',`OC-${String(occId).padStart(6,'0')} · Plano ${route.plan_number}`,html,async()=>{});
  $('modal-save').classList.add('hidden');
  if(isLondrina){$('occ-send-v92').textContent=hasInitial?'Enviar complemento · Londrina':'Enviar ocorrência · Londrina';}
  const copyBtn=sacWaButton('Copiar esta ocorrência para WhatsApp',()=>copyManagedOccurrence(occId,route));
  copyBtn.classList.add('sac-wa-manage');
  copyBtn.textContent='◉ Copiar para WhatsApp';
  const footer=$('occ-footer-close');footer?.parentElement?.prepend(copyBtn);
  $('occ-footer-close').onclick=()=>{$('modalbg').classList.add('hidden');};
  const selected=()=>[...document.querySelectorAll('.occ-attach-select:checked')].map(e=>Number(e.value));
  $('occ-upload-btn').onclick=async()=>{
   try{const arr=[...$('occ-upload').files];if(!arr.length)throw Error('Selecione arquivos.');
    for(const f of arr){if(!['application/pdf','image/jpeg','image/png'].includes(f.type)||f.size>10485760||!f.size)throw Error('Arquivo inválido: '+f.name);
     const {data:{user}}=await db.auth.getUser();const safe=f.name.replace(/[^a-zA-Z0-9._-]/g,'_');const path=`${user.id}/${occId}/${crypto.randomUUID()}-${safe}`;
     const {error}=await db.storage.from('pcd-occurrences').upload(path,f,{contentType:f.type,upsert:false});if(error)throw error;
     await rpc('pcd_v92_add_attachment',{p_occurrence_id:occId,p_path:path,p_name:f.name,p_mime:f.type,p_size:f.size});
    }message('Anexos salvos.');await manageOccurrence(occId,route);
   }catch(e){message('Falha no anexo: '+e.message,true);}
  };
  if(pendingInitial){$('occ-retry-initial').onclick=async()=>{const b=$('occ-retry-initial');b.disabled=true;try{await processExistingQueue(Number(pendingInitial.id));await manageOccurrence(occId,route);}catch(e){message('Envio não confirmado: '+e.message,true);b.disabled=false;}};}
  if(initialSent){$('occ-resend-original').onclick=async()=>{
   const btn=$('occ-resend-original');
   if(!confirm('Reenviar esta ocorrência aos destinatários ATIVOS atualmente cadastrados? O histórico anterior será preservado.'))return;
   btn.disabled=true;
   try{
    // O marcador interno instrui a Edge Function a reenviar o corpo original.
    // A fila usa COMPLEMENTO para não criar um segundo envio inicial.
    const queued=await rpc('pcd_v92_queue_email',{p_occurrence_id:occId,p_kind:'COMPLEMENTO',p_note:'[INNOVA_REENVIO_ORIGINAL]',p_attachment_ids:files.map(f=>Number(f.id))});
    const {data,error}=await db.functions.invoke('pcd-occurrence-send',{body:{queue_id:queued.id}});
    if(error){let detail=error.message;try{const p=await error.context?.json?.();detail=p?.error||p?.message||detail;}catch{}throw Error('Fila #'+queued.id+': '+detail);}
    if(!data?.ok)throw Error('Fila #'+queued.id+': '+(data?.error||'Envio não confirmado'));
    message('Reenvio aceito pelo Resend. Fila #'+queued.id+'.');await manageOccurrence(occId,route);
   }catch(e){message('Reenvio não confirmado: '+e.message,true);btn.disabled=false;}
  };}
  $('occ-send-v92').onclick=async()=>{
   const btn=$('occ-send-v92');try{
    if(hasInitial&&!initialSent)throw Error('O envio inicial ainda não foi confirmado. Consulte o histórico.');
    if(!confirm('Enviar aos destinatários ATIVOS cadastrados no sistema?'))return;
    btn.disabled=true;const kind=hasInitial?'COMPLEMENTO':'INICIAL';
    const queued=await rpc('pcd_v92_queue_email',{p_occurrence_id:occId,p_kind:kind,p_note:$('occ-complement').value.trim(),p_attachment_ids:selected()});
    message('Solicitação '+queued.id+' registrada. Enviando pelo Resend...');
    const {data,error}=await db.functions.invoke('pcd-occurrence-send',{body:{queue_id:queued.id}});
    if(error){
     let detail=error.message;
     try{if(error.context && typeof error.context.json==='function'){const payload=await error.context.json();detail=payload.error||payload.message||detail;}}catch{}
     throw Error('Fila #'+queued.id+': '+detail+'. Consulte o histórico antes de tentar novamente.');
    }
    if(!data?.ok)throw Error('Fila #'+queued.id+': '+(data?.error||'Envio não confirmado'));
    message('Solicitação #'+queued.id+' aceita pelo Resend (ID '+(data.provider_id||'não informado')+'). Confira a caixa de entrada.');
    await manageOccurrence(occId,route);
   }catch(e){message('Envio não confirmado: '+e.message,true);btn.disabled=false;}
  };
  $('occ-close-btn').onclick=async()=>{
   try{const result=$('occ-close-result').value,code=$('occ-close-code').value.trim();if(!result)throw Error('Selecione o resultado.');
    if(!confirm('Confirmar encerramento da ocorrência?'))return;
    await rpc('pcd_v92_close_occurrence',{p_occurrence_id:occId,p_result:result,p_code:code,p_notes:$('occ-close-note').value.trim()});
    message('Ocorrência encerrada.');await manageOccurrence(occId,route);
   }catch(e){message(e.message,true);}
  };
 }catch(e){message(e.message,true);}
}
function switchImport(kind){$('import-routes-area').classList.toggle('hidden',kind!=='routes');$('panel-invoices').classList.toggle('hidden',kind!=='invoices');$('switch-routes').classList.toggle('active',kind==='routes');$('switch-invoices').classList.toggle('active',kind==='invoices');}
$('switch-routes').onclick=()=>switchImport('routes');$('switch-invoices').onclick=()=>switchImport('invoices');
function localStamp(v){return v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Sem registro';}
// Rodape compacto: os horarios de notas/rotas sao os ultimos eventos informados pelo RPC.
// Para o banco, o horario corresponde a verificacao de conectividade, nao a ultima gravacao.
function healthLine(id,label,date,kind='event'){
 const el=$(id);if(!el)return;
 const valid=date && !Number.isNaN(new Date(date).getTime());
 el.textContent=`${label} ${valid?'✓':'—'} ${valid?localStamp(date):'Sem registro'}`;
 el.classList.toggle('health-ok',Boolean(valid));
 el.title=kind==='check'?'Ultima verificacao bem-sucedida da conexao':valid?'Ultimo registro conhecido':'Nenhum registro disponivel';
}
async function refreshGmailHealth(){
 const el=$('health-gmail');if(!el)return;
 try{
  const r=await gmailAdmin('HISTORICO');
  const items=Array.isArray(r.items)?r.items:[];
  const latest=items.filter(x=>x.imported_at && !Number.isNaN(new Date(x.imported_at).getTime()))
   .sort((a,b)=>new Date(b.imported_at)-new Date(a.imported_at))[0];
  healthLine('health-gmail','IMPORTAÇÃO DE NOTAS',latest?.imported_at);
 }catch(e){
  el.textContent='IMPORTAÇÃO DE NOTAS — Indisponível';el.classList.remove('health-ok');
  el.title='Histórico Gmail indisponível para esta sessão';
 }
}
async function refreshHealth(){
 try{
  const h=await rpc('pcd_v91_health');
  healthLine('health-db','BANCO DE DADOS',new Date().toISOString(),'check');
  healthLine('health-routes','IMPORTAÇÃO DE ROTAS',h.last_routes);
 }catch(e){
  $('health-db').textContent='BANCO DE DADOS ✕ Falha';$('health-db').classList.remove('health-ok');
  $('health-routes').textContent='IMPORTAÇÃO DE ROTAS — Indisponível';
  console.warn('Monitoramento:',e.message);
 }
 await refreshGmailHealth();
}
// Atualizacao discreta enquanto o painel esta aberto.
setInterval(()=>{if(db && !$('main').classList.contains('hidden') && !document.hidden)refreshHealth().catch(console.warn);},60000);

// V9.4 — dashboard de ocorrências. RPC usa autenticação e paginação no servidor.
async function processExistingQueue(id){
 if(!Number.isSafeInteger(id)||id<1)throw Error('Fila inválida');
 await rpc('pcd_v94_prepare_retry',{p_queue_id:id});
 message('Processando fila #'+id+' pelo Resend...');
 const {data,error}=await db.functions.invoke('pcd-occurrence-send',{body:{queue_id:id}});
 if(error){let detail=error.message;try{const p=await error.context?.json?.();detail=p?.error||p?.message||detail;}catch{}throw Error('Fila #'+id+': '+detail);}
 if(!data?.ok)throw Error('Fila #'+id+': '+(data?.error||'Envio não confirmado'));
 message('Fila #'+id+' aceita pelo Resend. ID: '+(data.provider_id||'não informado'));
}
async function loadOccurrences(){
 const view=$('occ-view').value,search=$('occ-search').value.trim(),date=$('occ-date').value||null;
 const data=await rpc('pcd_v94_list_occurrences',{p_view:view,p_date:date,p_search:search,p_limit:30,p_offset:pages.occurrences*30});
 totals.occurrences=data.total||0;
 const m=data.metrics||{};$('occ-metric-open').textContent=m.open??'—';$('occ-metric-closed').textContent=m.closed??'—';$('occ-metric-email').textContent=m.email_attention??'—';
 topKpiUpdate('occurrences',[topNum(data.total),m.open==null?'—':topNum(m.open),m.closed==null?'—':topNum(m.closed),m.email_attention==null?'—':topNum(m.email_attention),'—','—']);
 const items=data.rows||[];
 $('occ-list').innerHTML=table(['Ocorrência','Abertura','Plano','Cliente','Cidade','Motivo','Situação','E-mail','Ação'],items.map(o=>['OC-'+String(o.id).padStart(6,'0'),new Date(o.created_at).toLocaleString('pt-BR'),o.plan_number,o.customer_name,o.city,o.reason,o.status,o.email_status||'SEM ENVIO','']));
 $('occ-list').querySelectorAll('tbody tr').forEach((tr,i)=>{
  const o=items[i],s=tr.children[6],e=tr.children[7];s.textContent='';e.textContent='';
  const b=document.createElement('span');b.className='badge '+(o.status==='ENCERRADA'?'oc-closed':o.status==='ABERTA'?'oc-open':o.status==='CANCELADA'?'oc-cancelled':'oc-draft');b.textContent=o.status;s.append(b);
  const email=document.createElement('span');email.className='badge '+(o.email_status==='ENVIADO'?'ok':o.email_status==='ERRO'?'bad':'warn');email.textContent=o.email_status||'SEM ENVIO';e.append(email);
  const actions=tr.lastElementChild,manage=document.createElement('button');manage.className='small';manage.textContent='Gerenciar';manage.onclick=()=>manageOccurrence(Number(o.id),{plan_number:o.plan_number,city:o.city});actions.append(manage);
  const wa=sacWaButton('Copiar esta ocorrência para WhatsApp',()=>copyManagedOccurrence(Number(o.id),{plan_number:o.plan_number,city:o.city},{customer_code:o.customer_code,driver_name:o.driver_name,delivery_count:o.delivery_count}));
  wa.classList.add('sac-wa-manage-list');wa.textContent='◉';actions.append(wa);
  tr.classList.add('occ-mobile-row');
  Array.from(tr.children).forEach((td,j)=>td.dataset.occLabel=['Ocorrência','Abertura','Plano','Cliente','Cidade','Motivo','Situação','E-mail','Ação'][j]);
  const card=document.createElement('div');card.className='occ-mobile-card';
  const make=(cls,value)=>{const el=document.createElement('div');el.className=cls;el.textContent=value;return el;};
  const head=make('occ-mobile-head','');head.append(make('occ-mobile-id','OC-'+String(o.id).padStart(6,'0')),make('occ-mobile-date',new Date(o.created_at).toLocaleDateString('pt-BR')));
  const badges=make('occ-mobile-badges','');badges.append(b.cloneNode(true),email.cloneNode(true));
  const details=document.createElement('button');details.type='button';details.className='secondary occ-mobile-details';details.textContent='Detalhes ▾';details.setAttribute('aria-expanded','false');details.onclick=()=>{const expanded=tr.classList.toggle('occ-expanded');details.textContent=expanded?'Recolher ▴':'Detalhes ▾';details.setAttribute('aria-expanded',String(expanded));};
  card.append(head,make('occ-mobile-client',o.customer_name||'Cliente não informado'),make('occ-mobile-meta','Plano '+(o.plan_number||'—')+' · '+(o.city||'—')),make('occ-mobile-reason',o.reason||'—'),badges,details);tr.children[0].append(card);

  if(['PENDENTE','ERRO'].includes(o.email_status)&&o.pending_queue_id){const retry=document.createElement('button');retry.className='small secondary';retry.style.marginLeft='6px';retry.textContent='Processar envio pendente';retry.onclick=async()=>{retry.disabled=true;try{await processExistingQueue(Number(o.pending_queue_id));await loadOccurrences();}catch(err){message(err.message,true);retry.disabled=false;}};actions.append(retry);}
 });
 $('occ-page').textContent=(data.total||0)+' ocorrência(s) · página '+(pages.occurrences+1);
 $('occ-prev').disabled=pages.occurrences===0;$('occ-next').disabled=(pages.occurrences+1)*30>=data.total;
}
$('occ-refresh').onclick=()=>loadOccurrences().catch(e=>message(e.message,true));
$('occ-filter').onclick=()=>{pages.occurrences=0;loadOccurrences().catch(e=>message(e.message,true));};
$('occ-view').onchange=$('occ-date').onchange=()=>{pages.occurrences=0;loadOccurrences().catch(e=>message(e.message,true));};
$('occ-search').onkeydown=e=>{if(e.key==='Enter')$('occ-filter').click();};
$('occ-prev').onclick=()=>{pages.occurrences=Math.max(0,pages.occurrences-1);loadOccurrences().catch(e=>message(e.message,true));};
$('occ-next').onclick=()=>{pages.occurrences++;loadOccurrences().catch(e=>message(e.message,true));};

// V8.5 — session information and signed-out/account-change display protection.
function securityScopeRender(){
 $('security-account').textContent=$('who').textContent||'Conta não verificada';
 $('security-scope').textContent=coreContext?('Escopo: '+(coreContext.can_select_branch?'filiais autorizadas':coreBranchName(coreContext.branch_code))):'Filial não validada';
 $('security-finance').textContent=financeOwner?'Acesso financeiro habilitado':'Acesso financeiro restrito';
}
async function verifySecuritySession(){
 const identity=sessionIdentity,button=$('security-verify');if(!identity||!db)return;
 button.disabled=true;$('security-status').textContent='Verificando sessão…';
 $('security-assurance').textContent='Nível de autenticação em consulta';
 try{
  const {data,error}=await db.auth.getUser();
  if(identity!==sessionIdentity||tab!=='home')return;
  if(error||!data?.user)throw Error('Não foi possível verificar a sessão.');
  if(sessionTransition(identity,'USER_UPDATED',{user:data.user})){securitySessionChanged();return;}
  const level=await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if(identity!==sessionIdentity||tab!=='home')return;
  $('security-assurance').textContent=assuranceLabel(level.error?null:level.data?.currentLevel);
  $('security-status').textContent='Conta confirmada pelo servidor de autenticação. O acesso aos dados continua sujeito às permissões do servidor.';
 }catch(e){if(identity===sessionIdentity&&tab==='home'){$('security-status').textContent='Verificação indisponível. Tente novamente.';$('security-assurance').textContent=assuranceLabel(null);}}
 finally{button.disabled=false;}
}
$('security-verify').onclick=verifySecuritySession;

// V8.4 — device-local preferences, keyed by authenticated account, never a permission source.
let homePrefs=sanitizePreferences(null),homePrefsKey='';
const homeShortcutDefs=[['routes','[data-tab="routes"]','Rotas'],['sac','[data-tab="sac"]','SAC'],['protocols','[data-tab="protocols"]','Canhotos'],['operational-summary','[data-tab="operational-summary"]','Resumo'],['control-tower','[data-tab="control-tower"]','Torre'],['management','[data-tab="management"]','Gestão'],['billing','[data-tab="billing"]','Faturamento'],['people','#people-nav','Pessoal']];
function homeSourceAllowed(source){return !$('main').classList.contains('hidden')&&source&&!source.hidden&&!source.disabled&&!source.classList.contains('hidden');}
function homeAllowedDefs(){return homeShortcutDefs.filter(([,selector])=>homeSourceAllowed($('main-sidebar').querySelector(selector)));}
function homePreferencesLoad(userId){
 homePrefsKey=userId?'innova.home.v84.'+String(userId):'';homePrefs=sanitizePreferences(null);
 try{if(homePrefsKey)homePrefs=sanitizePreferences(JSON.parse(localStorage.getItem(homePrefsKey)||'null'));}catch{}
 $('home-period').value=homePrefs.period;
}
function homeLanding(){
 const start=homePrefs.start;
 return start==='home'||homeSourceAllowed($('main-sidebar').querySelector('[data-tab="'+start+'"]'))?start:'home';
}
function homeSavePrefs(){
 homePrefs=sanitizePreferences(homePrefs);
 try{if(!homePrefsKey)throw Error('Conta não identificada');localStorage.setItem(homePrefsKey,JSON.stringify(homePrefs));$('home-pref-status').textContent='Preferências salvas neste dispositivo.';}
 catch{$('home-pref-status').textContent='Preferências aplicadas nesta sessão; armazenamento local indisponível.';}
}
function homePreferencesRender(){
 const defs=homeAllowedDefs(),permitted=defs.map(([key])=>key),list=$('home-pref-shortcuts');
 $('home-pref-start').value=homeLanding();$('home-pref-period').value=homePrefs.period;
 for(const option of $('home-pref-start').options)option.disabled=option.value!=='home'&&!homeSourceAllowed($('main-sidebar').querySelector('[data-tab="'+option.value+'"]'));
 list.replaceChildren();
 const ordered=[...visibleShortcuts(homePrefs,permitted),...permitted.filter(key=>!homePrefs.shortcuts.includes(key))];
 for(const key of ordered){
  const [, ,label]=defs.find(def=>def[0]===key);
  const row=homeNode('div','home-pref-row'),field=homeNode('label',''),check=homeNode('input','');check.type='checkbox';check.checked=homePrefs.shortcuts.includes(key);
  check.onchange=()=>{homePrefs.shortcuts=check.checked?[...homePrefs.shortcuts,key]:homePrefs.shortcuts.filter(k=>k!==key);homeSavePrefs();homeShortcutRender();homePreferencesRender();};
  field.append(check,homeNode('span','',label));row.append(field);
  const active=visibleShortcuts(homePrefs,permitted),pos=active.indexOf(key);
  for(const [dir,caption] of [[-1,'↑'],[1,'↓']]){
   const b=homeNode('button','secondary',caption);b.type='button';b.setAttribute('aria-label',(dir<0?'Subir ':'Descer ')+label);b.disabled=pos<0||pos+dir<0||pos+dir>=active.length;
   b.onclick=()=>{const next=moveShortcut(active,key,dir);homePrefs.shortcuts=[...next,...homePrefs.shortcuts.filter(k=>!permitted.includes(k))];homeSavePrefs();homeShortcutRender();homePreferencesRender();};row.append(b);
  }
  list.append(row);
 }
}
$('home-pref-start').onchange=()=>{homePrefs.start=$('home-pref-start').value;homeSavePrefs();};
$('home-pref-period').onchange=()=>{homePrefs.period=$('home-pref-period').value;$('home-period').value=homePrefs.period;homeSavePrefs();void loadHome();};
$('home-prefs-reset').onclick=()=>{homePrefs=sanitizePreferences(null);$('home-period').value=homePrefs.period;homeSavePrefs();void loadHome();};

// V8.1 — read-only executive home. The existing RPC and tower scope enforce branch access.
let homeGeneration=0;
const homeKpiDefs=[['total','Rotas consultadas','neutral'],['scheduled','Programadas','neutral'],['onRoute','Em rota','positive'],['completed','Concluídas','positive'],['unassigned','A emplacar','warning'],['notboarded','Não embarcaram','warning']];
function homeNode(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;}
function homeShortcutRender(){
 const host=$('home-shortcuts');host.replaceChildren();
 const defs=homeAllowedDefs(),keys=visibleShortcuts(homePrefs,defs.map(([key])=>key));
 for(const key of keys){
  const [,selector,label]=defs.find(def=>def[0]===key);
  const source=$('main-sidebar').querySelector(selector);
  const allowed=()=>homeSourceAllowed(source);
  if(!allowed())continue;
  const btn=homeNode('button','home-shortcut');btn.type='button';
  const icon=source.querySelector('svg');if(icon)btn.append(icon.cloneNode(true));
  btn.append(homeNode('span','',label));btn.onclick=()=>{if(allowed())source.click();};host.append(btn);
 }
}
// V8.6 — every branch card is derived from the same authorized snapshot.
function branchComparisonRender(host,note,breakdown,onSelect){
 host.replaceChildren();note.textContent='';
 if(!breakdown){note.textContent='Dados por filial indisponíveis.';return;}
 for(const item of [...breakdown.groups].sort((a,b)=>(a.code==='SUMARE'?0:a.code==='LONDRINA'?1:2)-(b.code==='SUMARE'?0:b.code==='LONDRINA'?1:2))){
  const card=homeNode('article','branch-v86-card');card.dataset.branch=item.code;
  card.append(homeNode('h3','',coreBranchName(item.code)),homeNode('strong','',item.completion==null?'—':item.completion.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'),homeNode('small','','Rotas concluídas no período'));
  const track=homeNode('div','branch-v86-track');track.setAttribute('aria-hidden','true');const fill=homeNode('i','');fill.style.width=(item.completion??0)+'%';track.append(fill);card.append(track);
  const metrics=homeNode('div','branch-v86-metrics');
  for(const [label,value] of [['Rotas',item.total],['Em rota',item.onRoute],['Concluídas',item.completed],['Com alertas',item.alerts]]){const el=homeNode('span','',label);el.append(homeNode('b','',topNum(value)));metrics.append(el);}card.append(metrics);
  if(onSelect){const b=homeNode('button','','›');b.type='button';b.setAttribute('aria-label','Ver filial '+coreBranchName(item.code));b.style.cssText='float:right;padding:0 8px;min-height:28px;background:transparent;color:inherit';b.onclick=e=>{e.stopPropagation();onSelect(item.code);};card.querySelector('h3').prepend(b);card.style.cursor='pointer';card.onclick=()=>onSelect(item.code);}
  host.append(card);
 }
 note.textContent=breakdown.unmatched?topNum(breakdown.unmatched)+' rota(s) sem filial identificada, não atribuídas aos cards.':'Comparação no mesmo período e escopo. A taxa é por rota, não por entrega.';
}
function homeBranchRender(result,context,filters){
 branchComparisonRender($('home-branch-comparison'),$('home-branch-note'),branchBreakdown(result.entries,context,filters.branch),
 context.can_select_branch&&!filters.branch?code=>{const el=$('home-branch');if([...el.options].some(o=>o.value===code)){el.value=code;void loadHome();}}:null);
}
function homeClear(){
 $('home-progress-value').textContent='—';$('home-progress-caption').textContent='Aguardando consulta.';$('home-progress-bar').style.width='0%';
 $('home-kpis').replaceChildren(...homeKpiDefs.map(([,label,tone])=>{const card=homeNode('div','home-kpi');card.dataset.tone=tone;card.append(homeNode('small','',label),homeNode('strong','','—'));return card;}));
 $('home-alerts').replaceChildren(homeNode('p','','Alertas ainda não consultados.'));$('home-branch-comparison').replaceChildren();$('home-branch-note').textContent='Aguardando consulta.';
}
async function homeOpenAlert(category,filters){
 if(tab!=='home')return;
 $('tower-start').value=filters.start;$('tower-end').value=filters.end;
 if([...$('tower-branch').options].some(o=>o.value===filters.branch))$('tower-branch').value=filters.branch;
 else if(coreContext?.can_select_branch){coreBranchOptions($('tower-branch'),coreContext.branches||[],true);$('tower-branch').value=filters.branch;}
 await showTab('control-tower');
 if(tab==='control-tower'&&towerSnapshot&&[...$('tower-category').options].some(o=>o.value===category)){
  $('tower-category').value=category;towerShown=25;towerRender();
 }
}
// Executive finance: reuse authorized billing calculations; never sum requests with route liabilities.
function executivePayables(rows){
 const a={balance:0,overdue:0,future:0,undated:0,unknown:0};
 for(const r of rows){if(!r.driver||r.groupedSecondary||payNoBoard(r))continue;const st=payRowState(r);if(st.balance==null){a.unknown++;continue;}const d=payDueDate(r.date);a.balance+=st.balance;if(!d)a.undated+=st.balance;else if(d<today())a.overdue+=st.balance;else a.future+=st.balance;}
 return a;
}
function executiveFinanceHtml(rows,all,branch){
 const sc=managementScope(rows),pct=sc.net>0&&sc.margin!=null?100*sc.margin/sc.net:null;
 const direct=londrinaDirectGroups(rows,all).filter(x=>x.contribution!=null),dr=direct.reduce((n,x)=>n+x.revenue,0),dm=direct.reduce((n,x)=>n+x.contribution,0);
 const p=executivePayables(all.filter(r=>!branch||(r.branch||'SUMARE')===branch));
 const card=(label,value,note)=>'<article class="management-kpi"><span class="management-kpi-label">'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>';
 const money=managementMoney;
 return '<section aria-label="Visão financeira executiva"><div class="management-summary-heading"><h2>Visão financeira executiva</h2></div><div class="management-kpi-grid management-kpi-primary" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">'+(branch==='LONDRINA'?'':card('Margem operacional',pct==null?'—':managementPct(pct),'Após ICMS · '+sc.complete.length+' cálculos completos')+card('Resultado operacional',money(sc.margin),'Cálculos completos'))+(branch!=='SUMARE'&&rows.some(r=>r.branch==='LONDRINA')?card('Margem direta Londrina',dr>0?managementPct(100*dm/dr):'—','Antes de tributos'):'')+card('Saldo em aberto a pagar',money(p.balance),'Fretes · todas as datas · '+p.unknown+' custos pendentes')+card('Vencidos',money(p.overdue),'Vencimento estimado de fretes')+card('A vencer',money(p.future),'Inclui vencimentos de hoje')+(p.undated?card('Sem vencimento',money(p.undated),'Data indisponível'):'')+'</div></section>';
}
async function executiveHomeFinance(filters,current){
 if(!financeOwner)return;
 const cards=[...$('home-branch-comparison').querySelectorAll('.branch-v86-card[data-branch]')];
 const entries=cards.map(card=>{
  const box=homeNode('div','branch-finance-compact');box.style.cssText='border-top:1px solid #dbe5ee;padding-top:8px;display:grid;gap:5px;margin-top:4px';
  const line=(label)=>{const row=homeNode('div','');row.style.cssText='display:flex;justify-content:space-between;align-items:baseline;gap:6px;flex-wrap:wrap;font-size:12px';const value=homeNode('b','','…');row.append(homeNode('span','',label),value);box.append(row);return value;};
  const margin=line(card.dataset.branch==='LONDRINA'?'Margem direta':'Margem operacional'),balance=line('Saldo a pagar');card.append(box);return {code:card.dataset.branch,margin,balance};
 });
 try{
  await loadBilling(true);if(!current()||!financeOwner)return;
  const all=managementBillingCache||[];
  for(const e of entries){
   const rows=all.filter(r=>(r.branch||'SUMARE')===e.code&&(!filters.start||String(r.date||'').slice(0,10)>=filters.start)&&(!filters.end||String(r.date||'').slice(0,10)<=filters.end));
   const sc=managementScope(rows);let pct=sc.net>0&&sc.margin!=null?100*sc.margin/sc.net:null;
   if(e.code==='LONDRINA'){const direct=londrinaDirectGroups(rows,all).filter(x=>x.contribution!=null),rev=direct.reduce((n,x)=>n+x.revenue,0);pct=rev>0?100*direct.reduce((n,x)=>n+x.contribution,0)/rev:null;}
   const p=executivePayables(rows);
   e.margin.textContent=pct==null?'—':managementPct(pct);e.margin.style.color=pct==null?'':pct<0?'#a52d2d':e.code==='SUMARE'&&pct<20?'#a36717':'#176b55';e.margin.title=e.code==='LONDRINA'?'Antes de tributos':'Após ICMS; somente cálculos completos';
   e.balance.textContent=managementMoney(p.balance)+(p.unknown?' *':'');e.balance.title=p.unknown+' custos pendentes; saldo conhecido dos fretes no período selecionado';
  }
 }catch(e){if(current())for(const item of entries){item.margin.textContent='—';item.balance.textContent='—';item.balance.title='Consulta financeira indisponível';}}
}
async function loadHome(){
 const generation=++homeGeneration,context=coreContext;
 const current=()=>generation===homeGeneration&&context===coreContext&&tab==='home';
 const branch=$('home-branch'),period=$('home-period');
 $('home-greeting').textContent=homeGreeting($('who').textContent,Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date())));
 homeShortcutRender();homePreferencesRender();securityScopeRender();homeClear();if(typeof notificationBadge==='function')notificationBadge(null);$('home-refresh').disabled=true;branch.disabled=true;period.disabled=true;
 $('home-status').textContent='Consultando rotas autorizadas…';
 try{
  if(!context||(!context.can_select_branch&&!context.branch_code))throw Error('Vínculo de filial não validado.');
  coreBranchOptions(branch,context.branches||[],!!context.can_select_branch);
  if(!context.can_select_branch){if(![...branch.options].some(o=>o.value===context.branch_code))branch.add(new Option(coreBranchName(context.branch_code),context.branch_code));branch.value=context.branch_code;}
  const filters={branch:branch.value,...homePeriod(period.value,today())};
  $('home-scope-label').textContent=filters.branch?coreBranchName(filters.branch):'Todas as filiais autorizadas';
  const rows=await v13FetchAll('',context.can_select_branch?(filters.branch||null):null,period.value==='today'?filters.start:null);
  if(!current())return;
  const result=towerAnalyze(towerScope(rows,context,filters),today(),routeDisplayStatus),m=homeMetrics(result.entries);if(typeof notificationBadge==='function')notificationBadge(result.exceptions.length,filters);
  const planning=filters.start>=today()&&filters.end>today(),planned=m.scheduled+m.onRoute+m.completed,progress=planning?(m.total?100*planned/m.total:null):m.completion;
  $('home-progress-value').textContent=progress==null?'—':progress.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
  $('home-progress-caption').textContent=m.total?topNum(planning?planned:m.completed)+' de '+topNum(m.total)+(planning?' rotas programadas ou em execução/concluídas':' rotas concluídas · não representa entregas individuais'):'Nenhuma rota no período.';
  $('home-progress-bar').style.width=(progress??0)+'%';
  $('home-kpis').replaceChildren(...homeKpiDefs.map(([key,label,tone])=>{const card=homeNode('div','home-kpi');card.dataset.tone=tone;card.append(homeNode('small','',label),homeNode('strong','',topNum(m[key])));return card;}));
  homeBranchRender(result,context,filters);if(financeOwner)void executiveHomeFinance(filters,current);
  const alerts=$('home-alerts');alerts.replaceChildren();
  for(const [key,label,tone] of towerCategories){const count=result.counts[key];if(!count)continue;const b=homeNode('button','home-alert');b.type='button';b.dataset.tone=tone;b.append(homeNode('span','',label),homeNode('strong','',topNum(count)),homeNode('span','','›'));b.onclick=()=>homeOpenAlert(key,filters).catch(e=>message(e.message,true));alerts.append(b);}
  if(!alerts.children.length)alerts.append(homeNode('p','','Nenhum alerta identificado neste recorte.'));
  $('home-status').textContent='Atualizado às '+new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'})+' · '+topNum(m.total)+' rotas'+(m.other?' · '+topNum(m.other)+' em outros estados':'')+' · alertas podem se sobrepor.';
 }catch(e){if(current()){$('home-status').textContent='Consulta indisponível: '+e.message;$('home-progress-caption').textContent='Dados indisponíveis. Atualize para tentar novamente.';$('home-alerts').replaceChildren(homeNode('p','','Alertas indisponíveis.'));$('home-branch-comparison').replaceChildren();$('home-branch-note').textContent='Dados por filial indisponíveis.';}}
 finally{if(current()){$('home-refresh').disabled=false;branch.disabled=!context?.can_select_branch;period.disabled=false;}}
}
$('home-refresh').onclick=$('home-branch').onchange=$('home-period').onchange=()=>loadHome();

// V8.2 — scoped operational alerts, not a push delivery service or persistent inbox.
let notifyGeneration=0,notifySnapshot=null,notifyShown=25;
function notificationBadge(count,filters){
 const badge=$('notification-badge'),bell=$('notification-bell');
 badge.hidden=count==null||count===0;badge.textContent=count>99?'99+':count==null?'':String(count);
 const label=count==null?'Central de notificações':('Notificações: '+topNum(count)+' rotas com alertas na última consulta · '+(filters.branch?coreBranchName(filters.branch):'Filiais autorizadas')+' · '+opsDateLabel(filters.start,filters.end));
 bell.setAttribute('aria-label',label);bell.title=label;
}
function notifyRender(){
 if(!notifySnapshot)return;
 const {result,filters,sync,at}=notifySnapshot,category=$('notify-category').value,entries=notificationEntries(result,category);
 $('notify-status').textContent=topNum(entries.length)+' de '+topNum(result.exceptions.length)+' rotas com alertas · '+opsDateLabel(filters.start,filters.end)+' · '+at.toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
 const host=$('notify-list');host.replaceChildren();
 if(!entries.length)host.append(homeNode('p','','Nenhum alerta nesta seleção.'));
 for(const e of entries.slice(0,notifyShown)){
  const r=e.route,card=homeNode('article','notify-item');card.dataset.tone=e.reasons.quality?'danger':'warning';
  card.append(homeNode('strong','',(r.plan_number||'Plano não informado')+' · '+(r.city||'Cidade não informada')),homeNode('small','',coreBranchName(r.branch_code)+' · '+brDate(e.date)+' · '+e.status));
  const tags=homeNode('div','notify-tags');
  for(const [key,label,tone] of towerCategories){if(!e.reasons[key])continue;const chip=homeNode('span','notify-tag',label);chip.dataset.tone=tone;tags.append(chip);}
  card.append(tags,route360Button(r));host.append(card);
 }
 $('notify-more').classList.toggle('hidden',entries.length<=notifyShown);
 const box=$('notify-sync');box.classList.toggle('hidden',sync===undefined);box.replaceChildren();
 if(sync!==undefined){const verdict=syncNotification(sync);box.dataset.tone=verdict.tone;box.append(homeNode('strong','','Sincronização Londrina'),homeNode('span','',verdict.label),homeNode('small','',verdict.pending===null?'Aprovações pendentes: indisponível':topNum(verdict.pending)+' planos aguardando aprovação'));}
}
async function loadNotifications(){
 const generation=++notifyGeneration,context=coreContext,current=()=>generation===notifyGeneration&&context===coreContext&&tab==='notifications';
 const branch=$('notify-branch'),period=$('notify-period'),category=$('notify-category'),selected=category.value;
 notifySnapshot=null;notifyShown=25;notificationBadge(null);$('notify-refresh').disabled=true;branch.disabled=true;period.disabled=true;
 $('notify-list').replaceChildren();$('notify-sync').classList.add('hidden');$('notify-more').classList.add('hidden');$('notify-status').textContent='Consultando alertas autorizados…';
 category.replaceChildren(new Option('Todos os alertas','all'),...towerCategories.map(([key,label])=>new Option(label,key)));
 if([...category.options].some(o=>o.value===selected))category.value=selected;
 try{
  if(!context||(!context.can_select_branch&&!context.branch_code))throw Error('Vínculo de filial não validado.');
  coreBranchOptions(branch,context.branches||[],!!context.can_select_branch);
  if(!context.can_select_branch){if(![...branch.options].some(o=>o.value===context.branch_code))branch.add(new Option(coreBranchName(context.branch_code),context.branch_code));branch.value=context.branch_code;}
  const filters={branch:branch.value,...homePeriod(period.value,today())};
  const wantsSync=context.role==='ADMIN'&&(!filters.branch||filters.branch==='LONDRINA');
  const [routes,sync]=await Promise.allSettled([v13FetchAll('',context.can_select_branch?(filters.branch||null):null,period.value==='today'?filters.start:null),wantsSync?rpc('pcd_core_londrina_sync_status'):Promise.resolve(undefined)]);
  if(!current())return;
  if(routes.status!=='fulfilled')throw routes.reason;
  const result=towerAnalyze(towerScope(routes.value,context,filters),today(),routeDisplayStatus);
  notifySnapshot={result,filters,at:new Date(),sync:wantsSync?(sync.status==='fulfilled'?sync.value??null:null):undefined};
  notificationBadge(result.exceptions.length,filters);notifyRender();
 }catch(e){if(current())$('notify-status').textContent='Alertas indisponíveis: '+e.message;}
 finally{if(current()){$('notify-refresh').disabled=false;branch.disabled=!context?.can_select_branch;period.disabled=false;}}
}
$('notification-bell').onclick=()=>showTab('notifications');
$('notify-refresh').onclick=$('notify-branch').onchange=$('notify-period').onchange=()=>loadNotifications();
$('notify-category').onchange=()=>{notifyShown=25;notifyRender();};
$('notify-more').onclick=()=>{notifyShown+=25;notifyRender();};

// V7.3 — separate, read-only control tower using the same authorized route RPC.
let towerGeneration=0,towerSnapshot=null,towerShown=25;
function towerFilters(){return {branch:$('tower-branch').value,start:$('tower-start').value,end:$('tower-end').value};}
function towerReset(){
 towerSnapshot=null;towerShown=25;
 $('tower-kpis').replaceChildren();$('tower-list').replaceChildren();$('tower-health').replaceChildren();
 $('tower-count').textContent='';$('tower-reconcile').textContent='Consulta ainda não concluída.';
 $('tower-more').classList.add('hidden');
 topKpiUpdate('control-tower',Array(6).fill('—'));
}
async function loadControlTower(){
 const generation=++towerGeneration,context=coreContext;
 towerReset();$('tower-status').textContent='Consultando rotas autorizadas…';
 $('tower-refresh').disabled=true;
 $('tower-finance').classList.toggle('hidden',!financeOwner);
 try{
  if(!context||(!context.can_select_branch&&!context.branch_code))throw Error('Vínculo de filial não validado. Atualize a sessão.');
  const sel=$('tower-branch'),previous=sel.value;
  coreBranchOptions(sel,context.branches||[],!!context.can_select_branch);
  if(!context.can_select_branch){if(![...sel.options].some(o=>o.value===context.branch_code))sel.add(new Option(coreBranchName(context.branch_code),context.branch_code));sel.value=context.branch_code;}
  else if([...sel.options].some(o=>o.value===previous))sel.value=previous;
  sel.disabled=!context.can_select_branch;
  const filters=towerFilters();
  if(filters.start&&filters.end&&filters.start>filters.end)throw Error('A data inicial não pode ser posterior à final.');
  const [routes,health,sync]=await Promise.allSettled([
   v13FetchAll('',context.can_select_branch?(filters.branch||null):null),
   rpc('pcd_v91_health'),
   context.role==='ADMIN'&&(!filters.branch||filters.branch==='LONDRINA')?rpc('pcd_core_londrina_sync_status'):Promise.resolve(null)
  ]);
  if(generation!==towerGeneration||context!==coreContext||tab!=='control-tower')return;
  if(routes.status!=='fulfilled')throw routes.reason;
  const matching=towerScope(routes.value,context,filters);
  towerSnapshot={result:towerAnalyze(matching,today(),routeDisplayStatus),at:new Date(),filters,health,sync};
  towerRender();
 }catch(e){if(generation===towerGeneration&&tab==='control-tower'){$('tower-status').textContent='Consulta indisponível: '+e.message;}}
 finally{if(generation===towerGeneration)$('tower-refresh').disabled=false;}
}
function towerRender(){
 if(!towerSnapshot)return;
 const {result,at,filters,health,sync}=towerSnapshot,category=$('tower-category'),selected=category.value,query=$('tower-search').value;
 const {entries,exceptions,counts,total}=result;
 const scope=filters.branch?coreBranchName(filters.branch):'Filiais autorizadas';
 $('tower-status').textContent=scope+' · '+opsDateLabel(filters.start,filters.end)+' · '+topNum(total)+' rotas · consulta '+at.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 topKpiUpdate('control-tower',[total,...towerCategories.map(([key])=>counts[key])].map(topNum));
 const options=[['exceptions','Todas as pendências'],['all','Todas as rotas'],...towerCategories.map(([k,l])=>[k,l])];
 category.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
 category.value=options.some(([k])=>k===selected)?selected:'exceptions';
 $('tower-kpis').innerHTML=towerCategories.map(([key,label,tone])=>`<button type="button" class="tower-kpi" data-category="${key}" data-tone="${tone}" aria-pressed="${category.value===key}"><span>${esc(label)}</span><strong>${topNum(counts[key])}</strong></button>`).join('');
 $('tower-kpis').querySelectorAll('button').forEach(b=>b.onclick=()=>{category.value=category.value===b.dataset.category?'exceptions':b.dataset.category;towerShown=25;towerRender();category.focus();});
 const healthText=health.status==='fulfilled'?'Consulta ao banco concluída':'Saúde do banco não verificada';
 const routesAt=health.status==='fulfilled'?health.value?.last_routes:null;
 const stamp=routesAt&&!Number.isNaN(new Date(routesAt).getTime())?new Date(routesAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Sem registro disponível';
 let syncText='';if(sync.status==='rejected')syncText='Sincronização Londrina: consulta indisponível';
 else if(sync.value){const last=sync.value.last_run;syncText='Londrina: '+(last&&!last.finished_at?'Em execução':last?.finished_at?(last.ok?'Última execução OK':'Última execução requer revisão'):'Sem execução registrada')+' · '+(sync.value.pending==null?'aprovações não informadas':topNum(sync.value.pending)+' aguardando aprovação');}
 $('tower-health').replaceChildren(...[healthText,'Última importação de rotas: '+stamp,syncText].filter(Boolean).map(s=>{const el=document.createElement('div');el.textContent=s;return el;}));
 const sums=towerTotals(entries);
 $('tower-reconcile').innerHTML=`<p>Entregas previstas (todas as rotas deste recorte): <strong>${topNum(sums.all)}</strong>. Excluindo não embarques: <strong>${topNum(sums.without)}</strong>. Diferença: <strong>${topNum(sums.difference)}</strong>.</p><p>Programação exclui não embarques na soma; SAC soma todas as rotas consultadas. Outros filtros e continuidades podem produzir diferenças. Valores de entregas ausentes contribuem zero nessas somas e são sinalizados em Dados a conferir.</p><p>Os grupos de alertas podem se sobrepor; não some suas quantidades como se fossem rotas distintas.</p>`;
 let base=category.value==='all'?entries:category.value==='exceptions'?exceptions:exceptions.filter(e=>e.reasons[category.value]);
 base=towerSearch(base,query);
 $('tower-count').textContent=topNum(base.length)+' rota(s) · '+topNum(exceptions.length)+' com alertas no recorte';
 const host=$('tower-list');host.replaceChildren();
 if(!base.length){const p=document.createElement('p');p.textContent='Nenhuma rota encontrada para esta seleção.';host.append(p);}
 for(const entry of base.slice(0,towerShown)){
  const {route:r,status,date,reasons}=entry;
  const card=document.createElement('details');card.className='tower-item';card.dataset.quality=String(Boolean(reasons.quality));
  const labels=towerCategories.filter(([key])=>reasons[key]).map(([,label])=>label);
  const details=[['Data',date?brDate(date):'—'],['Motorista',r.driver_name],['Placa',r.plate],['Perfil',r.vehicle_profile],['Entregas',r.delivery_count],['GreenMile',r.gm_status]];
  card.innerHTML=`<summary><strong>${esc(r.plan_number||'Plano não informado')} · ${esc(r.city||'Cidade não informada')}</strong><span class="tower-sub">${esc(coreBranchName(r.branch_code))} · ${esc(status)}${labels.length?' · '+esc(labels.join(' / ')):''}</span></summary><div class="tower-details"><div class="tower-detail-grid">${details.map(([label,value])=>`<div><small>${esc(label)}</small>${esc(value??'—')}</div>`).join('')}</div><ul>${Object.values(reasons).flat().map(reason=>`<li>${esc(reason)}</li>`).join('')}</ul><div class="row"></div></div>`;
  if(r.plan_number){const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent='Notas e ocorrências do plano';btn.onclick=()=>openPlanInvoices(r).catch(e=>message(e.message,true));card.querySelector('.row').append(btn,route360Button(r));}
  host.append(card);
 }
 $('tower-more').classList.toggle('hidden',base.length<=towerShown);
}
$('tower-refresh').onclick=loadControlTower;
for(const id of ['tower-branch','tower-start','tower-end'])$(id).onchange=loadControlTower;
$('tower-search').oninput=()=>{towerShown=25;towerRender();};
$('tower-category').onchange=()=>{towerShown=25;towerRender();};
$('tower-more').onclick=()=>{towerShown+=25;towerRender();};
$('tower-occurrences').onclick=()=>showTab('occurrences');
$('tower-protocols').onclick=()=>showTab('protocols');
$('tower-finance').onclick=()=>showTab('billing');

// V7.4 — route evidence is read-only, using the same authorized record and RPCs.
let route360Generation=0;
function route360Button(r,compact=false){const b=document.createElement('button');b.type='button';b.className='route360-link';b.textContent=compact?'360°':'Visão 360°';b.title='Visão 360°';b.setAttribute('aria-label','Visão 360° do plano '+(r.plan_number||''));b.onclick=()=>openRoute360(r);return b;}
async function openRoute360(r){
 const generation=++route360Generation,context=coreContext,sourceTab=tab;
 if(!context||!r?.id){message('Rota ou filial não validada.',true);return;}
 if(!context.can_select_branch&&r.branch_code!==context.branch_code){message('Rota fora do vínculo de filial.',true);return;}
 const value=v=>v==null||v===''?'—':String(v);
 const status=routeDisplayStatus(r),fields=[['Filial',coreBranchName(r.branch_code)],['Cidade',r.city],['Data da rota',r.route_date?brDate(r.route_date):null],['Motorista',r.driver_name],['Placa',r.plate],['Perfil',r.vehicle_profile],['Entregas previstas',r.delivery_count],['Peso (kg)',r.gross_weight],['GreenMile',r.gm_status]];
 modal('Visão 360° da rota','Plano '+value(r.plan_number),`<div class="route360-grid">${fields.map(([label,v])=>`<div><small>${esc(label)}</small><strong>${esc(value(v))}</strong></div>`).join('')}</div><div data-route360-generation="${generation}"><h3>Registros do ciclo operacional</h3><p id="route360-info" role="status">Consultando fontes autorizadas…</p><ol class="route360-timeline" id="route360-timeline"></ol><div class="route360-actions" id="route360-actions"></div><p class="muted">Registros atuais, não uma trilha cronológica de eventos. Nota vinculada não comprova entrega; carregamento não comprova embarque. Acesse os módulos de origem para protocolos e fechamento financeiro.</p></div>`,()=>{});
 $('modal-save').classList.add('hidden');
 const actions=$('route360-actions'),add=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=fn;actions.append(b);};
 const close=()=>$('modalbg').classList.add('hidden');
 if(r.plan_number){add('Notas e SAC',()=>{close();void openPlanInvoices(r);});add('Cidades e distâncias',()=>{close();void openProgrammingCities(r);});}
 add('Canhotos',()=>{close();void showTab('protocols');});
 if(financeOwner)add('Faturamento',()=>{close();void showTab('billing');});
 const isCurrent=()=>generation===route360Generation&&context===coreContext&&tab===sourceTab&&!$('modalbg').classList.contains('hidden')&&document.querySelector('[data-route360-generation="'+generation+'"]');
 const loadingPromise=rpc('pcd_v10_loading_states',{p_route_ids:[Number(r.id)]});
 const infoPromise=(async()=>{
  const operational=operationalInvoiceNumbers(r.plan_number);
  const byNF=operational.length?await invoicesForOperationalRoute(r):null;
  const plans=byNF?byNF.originalPlans:linkedOccurrencePlans(r).filter(Boolean);
  if(!plans.length)return {invoiceCount:null,occurrences:null};
  const [invoices,occurrences]=await Promise.allSettled([
   byNF?Promise.resolve([byNF.invoices]):Promise.all(plans.map(p=>rpc('pcd_v8_plan_invoices',{p_plan:p}))),
   Promise.all(plans.map(p=>rpc('pcd_v9_list_occurrences',{p_plan:p})))
  ]);
  const invoiceCount=invoices.status==='fulfilled'&&invoices.value.every(Array.isArray)&&invoices.value.flat().every(x=>x?.id!=null)?route360Unique(invoices.value.flat(),x=>x.id).length:null;
  const occs=occurrences.status==='fulfilled'&&occurrences.value.every(Array.isArray)&&occurrences.value.flat().every(x=>x?.id!=null)?route360Unique(occurrences.value.flat(),x=>x.id):null;
  return {invoiceCount,occurrences:occs===null?null:{total:occs.length,open:occs.filter(o=>!['ENCERRADA','CANCELADA'].includes(o.status)).length}};
 })();
 const [loading,info]=await Promise.allSettled([loadingPromise,infoPromise]);
 if(!isCurrent())return;
 const row=loading.status==='fulfilled'&&Array.isArray(loading.value)?loading.value.find(x=>Number(x.route_id)===Number(r.id)):null;
 const loaded=typeof row?.is_loaded==='boolean'?row.is_loaded:null;
 const evidence=route360Evidence(r,status,loaded,info.status==='fulfilled'?info.value.invoiceCount:null,info.status==='fulfilled'?info.value.occurrences:null);
 $('route360-timeline').innerHTML=evidence.map(e=>`<li data-state="${e.state}"><strong>${esc(e.label)}</strong><small>${esc(e.detail)}</small></li>`).join('');
 $('route360-info').textContent='Consulta concluída · fontes indisponíveis são sinalizadas.';
}

// V7.7 — explicit search across the authorized route scope, using existing NF lookup.
let globalSearchGeneration=0;
function openGlobalSearch(){
 const context=coreContext;
 if($('main').classList.contains('hidden')||!context){message('Sessão ou filial não validada.',true);return;}
 if(document.body.classList.contains('mobile-nav-open'))setMobileNavigation(false,false);
 const scope=context.can_select_branch?'Filiais autorizadas':coreBranchName(context.branch_code);
 modal('Pesquisa global',scope,`<div data-global-search="true"><form class="global-v77-form" id="global-v77-form"><div><label for="global-v77-type">Pesquisar por</label><select id="global-v77-type"><option value="route">Plano / motorista / placa / cidade</option><option value="nf">Nota fiscal</option></select></div><div><label for="global-v77-query">Termo da pesquisa</label><input id="global-v77-query" type="search" autocomplete="off" placeholder="Digite o termo" required/></div><button type="submit" id="global-v77-submit">Pesquisar</button></form><p id="global-v77-info" role="status" aria-live="polite">Resultados limitados às rotas que sua sessão pode consultar.</p><div id="global-v77-results" class="global-v77-results"></div><button id="global-v77-more" type="button" class="secondary hidden">Mostrar mais</button></div>`,()=>{});
 $('modal-save').classList.add('hidden');
 const form=$('global-v77-form'),input=$('global-v77-query'),type=$('global-v77-type'),info=$('global-v77-info'),results=$('global-v77-results'),more=$('global-v77-more'),submit=$('global-v77-submit');
 let found=[],limit=25;
 const current=g=>g===globalSearchGeneration&&context===coreContext&&!$('modalbg').classList.contains('hidden')&&form.isConnected;
 const redraw=()=>{results.replaceChildren();info.textContent=topNum(found.length)+' rota(s) autorizada(s) encontrada(s).';for(const r of found.slice(0,limit)){const el=document.createElement('article');el.className='global-v77-result';el.innerHTML=`<div><strong>${esc(r.plan_number||'Sem plano')} · ${esc(r.city||'Sem cidade')}</strong><small>${esc(coreBranchName(r.branch_code))} · ${esc(r.driver_name||'Sem motorista')} · ${esc(r.plate||'Sem placa')}</small><small>${esc(r.route_date?brDate(r.route_date):'Sem data')} · ${esc(routeDisplayStatus(r))}</small></div>`;el.append(route360Button(r));results.append(el);}more.classList.toggle('hidden',found.length<=limit);};
 more.onclick=()=>{limit+=25;redraw();};
 input.oninput=()=>{globalSearchGeneration++;found=[];results.replaceChildren();more.classList.add('hidden');submit.disabled=false;info.textContent='Informe o termo e pesquise.';};
 type.onchange=()=>{globalSearchGeneration++;found=[];results.replaceChildren();more.classList.add('hidden');submit.disabled=false;input.inputMode=type.value==='nf'?'numeric':'search';input.placeholder=type.value==='nf'?'Número da NF':'Plano, motorista, placa ou cidade';info.textContent='Informe o termo e pesquise.';input.focus();};
 form.onsubmit=async e=>{
  e.preventDefault();const q=input.value.trim(),searchType=type.value;
  if(!q){info.textContent='Digite o termo da pesquisa.';return;}
  if(searchType==='nf'&&!/^\d+$/.test(q)){info.textContent='Informe somente os números da NF.';return;}
  const generation=++globalSearchGeneration;found=[];limit=25;results.replaceChildren();more.classList.add('hidden');submit.disabled=true;info.textContent='Consultando rotas autorizadas…';
  try{
   const [routes,invoice]=await Promise.all([v13FetchAll(''),searchType==='nf'?sacFindInvoicePlans(q):Promise.resolve(null)]);
   if(!current(generation))return;
   const scoped=towerScope(routes,context,{});
   found=(searchType==='nf'?scoped.filter(r=>sacRouteMatchesInvoice(r,invoice)):towerSearch(scoped.map(route=>({route})),q).map(e=>e.route)).sort((a,b)=>String(b.route_date||'').localeCompare(String(a.route_date||''))||String(a.plan_number||'').localeCompare(String(b.plan_number||''),'pt-BR'));
   redraw();
  }catch(err){if(current(generation))info.textContent='Consulta indisponível: '+err.message;}
  finally{if(current(generation))submit.disabled=false;}
 };
 input.focus();
}
$('global-search-nav').onclick=openGlobalSearch;
$('global-search-header').onclick=openGlobalSearch;
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!$('main').classList.contains('hidden')&&$('modalbg').classList.contains('hidden')){e.preventDefault();openGlobalSearch();}});

init().catch(e=>{console.error('Falha na inicialização do INNOVA PCD:',e);message('Falha na inicialização: '+(e?.message||String(e)),true);});

// V9.7 - Cadastro de destinatários. A permissão efetiva é validada nas RPCs.
// V13.34 - Alteração em lote exclusiva do administrador, validada também na RPC.
async function bulkRecipients(active){
 requireFinanceOwner();
 const action=active?'ATIVAR':'INATIVAR';
 if(!confirm(action+' TODOS os destinatários cadastrados? A alteração afetará os PRÓXIMOS envios, sem reenviar ocorrências antigas.'))return;
 const buttons=[$('recipient-bulk-activate'),$('recipient-bulk-deactivate')];
 buttons.forEach(b=>b.disabled=true);
 try{
  const result=await rpc('pcd_oc_set_all_recipients_active',{p_active:active});
  await loadRecipients();
  message((active?'Ativação':'Inativação')+' concluída: '+(result?.changed??0)+' destinatário(s) alterado(s).');
 }catch(e){message('Não foi possível alterar destinatários: '+e.message,true);}
 finally{buttons.forEach(b=>b.disabled=false);}
}
$('recipient-bulk-activate').onclick=()=>bulkRecipients(true);
$('recipient-bulk-deactivate').onclick=()=>bulkRecipients(false);
async function loadRecipients(){
 const term=$('recipient-search').value.trim();const items=await rpc('pcd_oc_list_recipients',{p_search:term});
 topKpiUpdate('recipients',[topNum(items.length),topNum(items.filter(x=>x.active).length),topNum(items.filter(x=>!x.active).length),topNum(items.filter(x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email||'')).length),topNum(items.filter(x=>String(x.display_name||'').trim()).length),topNum(items.filter(x=>!String(x.display_name||'').trim()).length)]);
 $('recipient-bulk-controls').classList.toggle('hidden',!financeOwner);
 $('recipient-bulk-counts').textContent=term?'Contagem dos resultados filtrados: '+items.filter(x=>x.active).length+' ativos / '+items.length+' exibidos':'Ativos: '+items.filter(x=>x.active).length+' · Inativos: '+items.filter(x=>!x.active).length;
 $('recipient-table').innerHTML=table(['Nome','E-mail','Status','Alterado em','Ação'],items.map(x=>[x.display_name,x.email,'',new Date(x.updated_at).toLocaleString('pt-BR'),'']));
 $('recipient-table').querySelectorAll('tbody tr').forEach((tr,i)=>{
  const x=items[i];const cell=tr.children[2];
  const toggle=document.createElement('button');toggle.type='button';toggle.className='small recipient-inline-toggle '+(x.active?'is-active':'is-inactive');toggle.textContent=x.active?'ATIVO':'INATIVO';toggle.title=x.active?'Clique para inativar este destinatário':'Clique para ativar este destinatário';toggle.setAttribute('aria-label',(x.active?'Inativar ':'Ativar ')+x.email);cell.append(toggle);
  toggle.onclick=async()=>{
   const next=!x.active;
   toggle.disabled=true;
   try{
    await rpc('pcd_oc_save_recipient',{p_email:x.email,p_name:x.display_name||'',p_active:next});
    x.active=next;toggle.textContent=next?'ATIVO':'INATIVO';toggle.className='small recipient-inline-toggle '+(next?'is-active':'is-inactive');toggle.title=next?'Clique para inativar este destinatário':'Clique para ativar este destinatário';toggle.setAttribute('aria-label',(next?'Inativar ':'Ativar ')+x.email);
    $('recipient-bulk-counts').textContent=term?'Contagem dos resultados filtrados: '+items.filter(y=>y.active).length+' ativos / '+items.length+' exibidos':'Ativos: '+items.filter(y=>y.active).length+' · Inativos: '+items.filter(y=>!y.active).length;
    message('Destinatário '+(next?'ativado':'inativado')+': '+x.email+'.');
   }catch(e){message('Não foi possível alterar '+x.email+': '+e.message,true);}
   finally{toggle.disabled=false;}
  };
  const b=document.createElement('button');b.className='small secondary';b.textContent='Editar';b.onclick=()=>editRecipient(x);tr.lastElementChild.append(b);
 });
}
function editRecipient(item){
 const editing=Boolean(item);
 $('modal-title').textContent=editing?'Editar destinatário':'Novo destinatário';
 $('modal-summary').textContent='A alteração fica registrada no banco. Somente endereços ativos podem receber e-mails.';
 $('modal-body').innerHTML=`<label>Nome</label><input id="rec-name" maxlength="120" value="${esc(item?.display_name||'')}"><label style="margin-top:12px">E-mail</label><input id="rec-email" type="email" maxlength="254" value="${esc(item?.email||'')}" ${editing?'readonly':''}><label style="margin-top:12px;display:flex;align-items:center;gap:8px"><input type="checkbox" id="rec-active" ${item?.active?'checked':''} style="width:auto"> Destinatário ATIVO</label>`;
 $('modalbg').classList.remove('hidden');$('modal-save').classList.remove('hidden');
 modalSave=async()=>{
  const email=$('rec-email').value.trim(),name=$('rec-name').value.trim(),active=$('rec-active').checked;
  if(active&&!item?.active&&!confirm('Ativar '+email+' para receber ocorrências reais?'))return;
  await rpc('pcd_oc_save_recipient',{p_email:email,p_name:name,p_active:active});$('modalbg').classList.add('hidden');await loadRecipients();message('Destinatário atualizado.');
 };
}
$('recipient-refresh').onclick=()=>loadRecipients().catch(e=>message(e.message,true));
$('recipient-search').oninput=()=>loadRecipients().catch(e=>message(e.message,true));
$('recipient-add').onclick=()=>editRecipient(null);

// V9.8 - Motivos e ranking. Alteracoes autorizadas exclusivamente pelo Supabase.
async function loadReasons(){
 const items=await rpc('pcd_oc_list_reasons',{p_search:$('reason-search').value.trim(),p_include_inactive:true});
 const status=$('reason-status').value;
 const filtered=items.filter(x=>status==='TODOS'||(status==='ATIVOS'&&x.active)||(status==='INATIVOS'&&!x.active));
 topKpiUpdate('reasons',[topNum(filtered.length),topNum(filtered.filter(x=>x.active).length),topNum(filtered.filter(x=>!x.active).length),topNum(filtered.reduce((n,x)=>n+Number(x.usage_count||0),0)),topNum(filtered.filter(x=>x.reason_group).length),topNum(filtered.filter(x=>!x.reason_group).length)]);
 $('reason-table').innerHTML=table(['Motivo','Grupo','Utilizações','Status','Observação','Ação'],filtered.map(x=>[x.name,x.reason_group||'',String(x.usage_count),'',x.notes||'','']));
 $('reason-table').querySelectorAll('tbody tr').forEach((tr,i)=>{
  const x=filtered[i],badge=document.createElement('span');badge.className='badge '+(x.active?'oc-open':'oc-cancelled');badge.textContent=x.active?'ATIVO':'INATIVO';tr.children[3].append(badge);
  const btn=document.createElement('button');btn.className='small secondary';btn.textContent='Editar';btn.onclick=()=>editReason(x);tr.lastElementChild.append(btn);
 });
}
function editReason(item){
 $('modal-title').textContent=item?'Editar motivo':'Novo motivo';
 $('modal-summary').textContent=item&&Number(item.usage_count)>0?'Motivo já utilizado: para preservar o histórico, não é permitido renomeá-lo.':'Somente motivos ATIVOS aparecem no seletor do SAC.';
 $('modal-body').innerHTML=`<label>Motivo</label><input id="reason-name" maxlength="120" value="${esc(item?.name||'')}" ${item&&Number(item.usage_count)>0?'readonly':''}><label style="margin-top:12px">Grupo</label><input id="reason-group" maxlength="80" value="${esc(item?.reason_group||'')}"><label style="margin-top:12px">Observação</label><textarea id="reason-notes" maxlength="500">${esc(item?.notes||'')}</textarea><label style="margin-top:12px;display:flex;align-items:center;gap:8px"><input id="reason-active" type="checkbox" style="width:auto" ${item?.active?'checked':''}> Motivo ATIVO</label>`;
 $('modalbg').classList.remove('hidden');$('modal-save').classList.remove('hidden');
 modalSave=async()=>{
  await rpc('pcd_oc_save_reason',{p_id:item?.id||null,p_name:$('reason-name').value,p_active:$('reason-active').checked,p_group:$('reason-group').value,p_notes:$('reason-notes').value});
  $('modalbg').classList.add('hidden');await loadReasons();message('Motivo atualizado. O ranking sera recalculado ao abrir a proxima ocorrencia.');
 };
}
$('reason-refresh').onclick=()=>loadReasons().catch(e=>message(e.message,true));
$('reason-search').oninput=()=>loadReasons().catch(e=>message(e.message,true));
$('reason-status').onchange=()=>loadReasons().catch(e=>message(e.message,true));
$('reason-add').onclick=()=>editReason(null);


// Central Gmail: somente a sessao Supabase e enviada ao gateway.
// O secret de execucao nunca sai do servidor.
let gmailPreviewReady=false,gmailBusy=false;
async function gmailAdmin(action){
 const {data:{session},error}=await db.auth.getSession();
 if(error||!session?.access_token)throw Error('Sessão expirada. Entre novamente.');
 const response=await fetch(`${cfg.supabaseUrl}/functions/v1/pcd-gmail-admin`,{
  method:'POST',headers:{'Authorization':`Bearer ${session.access_token}`,'apikey':cfg.supabasePublishableKey,'Content-Type':'application/json'},
  body:JSON.stringify({action})
 });
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(payload.error||`Erro HTTP ${response.status}`);
 return payload;
}
function gmailBusySet(v){gmailBusy=v;for(const id of ['gmail-simulate','gmail-history'])$(id).disabled=v;$('gmail-apply').disabled=v||!gmailPreviewReady;}
function gmailStatus(t){$('gmail-operation-status').textContent=t;}
function gmailRenderWarnings(issues=[],errors=[]){
 const root=$('gmail-operation-results');
 for(const [title,items] of [['Ressalvas de leitura',issues],['Erros de gravação',errors]]){
  if(!items.length)continue;
  const panel=document.createElement('section');panel.className='note';panel.style.cssText='margin-top:12px;min-width:0;max-width:100%;box-sizing:border-box;white-space:normal;overflow-wrap:anywhere';
  const heading=document.createElement('strong');heading.textContent=title+' ('+items.length+')';panel.append(heading);
  for(const item of items){const p=document.createElement('p');p.style.cssText='margin:8px 0 0;white-space:normal;overflow-wrap:anywhere';p.textContent=String(item);panel.append(p);}
  root.append(panel);
 }
 const t=root.querySelector('table');if(t){t.style.cssText='width:100%;min-width:0;table-layout:fixed';for(const cell of t.querySelectorAll('th,td'))cell.style.cssText='white-space:normal;overflow-wrap:anywhere;font-size:13px;padding:8px';}
}
function gmailRenderPreview(r){
 $('gmail-new').textContent=r.new_rows??'—';$('gmail-existing').textContent=r.existing_rows??'—';$('gmail-files').textContent=r.files_matched??'—';$('gmail-issues').textContent=r.issues?.length??'—';
 const rows=(r.files||[]).map(x=>[x.filename,x.rows]);
 const root=$('gmail-operation-results');root.replaceChildren();
 const details=document.createElement('details');details.style.cssText='margin:8px 0;min-width:0;max-width:100%';
 const summary=document.createElement('summary');summary.style.cssText='cursor:pointer;padding:10px 0;font-weight:600;overflow-wrap:anywhere';summary.textContent='Anexos analisados ('+rows.length+') — ver detalhes';details.append(summary);
 const content=document.createElement('div');content.innerHTML=table(['Anexo','Notas'],rows);details.append(content);root.append(details);
 const t=content.querySelector('table');if(t){const cols=document.createElement('colgroup');for(const w of ['78%','22%']){const col=document.createElement('col');col.style.width=w;cols.append(col);}t.prepend(cols);}
 const noNew=Number(r.new_rows)===0;
 $('gmail-new').style.color=noNew?'#15803d':'';
 $('gmail-apply').textContent=noNew?'Atualizar existentes':'Importar notas';
 const hint=document.createElement('p');hint.className='note';hint.style.cssText='white-space:normal;overflow-wrap:anywhere;margin:8px 0';hint.textContent=noNew?'Nenhuma nota nova. A atualização de dados fiscais existentes continua disponível, respeitando o histórico de anexos processados.':'Notas novas disponíveis para importação.';root.prepend(hint);
 gmailRenderWarnings(r.issues||[]);
 gmailPreviewReady=Boolean(r.mode==='SIMULACAO_SEM_GRAVACAO'&&(r.files||[]).some(x=>Number(x.rows)>0));
 gmailStatus(`Simulação: ${r.new_rows??0} novas, ${r.existing_rows??0} existentes, ${r.duplicate_rows_in_files??0} repetidas. ${gmailPreviewReady?(r.issues?.length?'Importação com ressalvas: somente notas válidas.':'Pronto para confirmar.'):'Importação bloqueada.'}`);
}
$('gmail-simulate').onclick=async()=>{try{gmailBusySet(true);gmailPreviewReady=false;$('gmail-apply').textContent='Importar notas';$('gmail-new').style.color='';gmailStatus('Consultando Gmail e comparando notas...');const r=await gmailAdmin('SIMULAR');gmailRenderPreview(r);}catch(e){gmailStatus('Erro: '+e.message);message(e.message,true);}finally{gmailBusySet(false);}};
$('gmail-apply').onclick=async()=>{
 if(!gmailPreviewReady||gmailBusy)return;
 if(!confirm('IMPORTAÇÃO REAL: inserir notas novas e atualizar dados fiscais das existentes? Confirme que possui backup e não há outra importação em andamento.'))return;
 try{gmailBusySet(true);gmailPreviewReady=false;gmailStatus('Importando notas... Não feche a tela até receber o resultado.');
  const r=await gmailAdmin('APLICAR');
  $('gmail-operation-results').innerHTML=table(['Indicador','Quantidade'],[['Arquivos processados',r.files_processed??0],['Arquivos ignorados',r.files_skipped??0],['Notas inseridas',r.inserted??0],['Notas atualizadas',r.updated??0],['Sem alteração',r.unchanged??0],['Ressalvas',r.issues?.length||0],['Erros de gravação',r.errors?.length||0]]);
  gmailRenderWarnings(r.issues||[],r.errors||[]);
  $('gmail-issues').textContent=(r.issues?.length||0)+(r.errors?.length||0);
  gmailStatus(r.errors?.length?'Importação parcialmente concluída. Confira os erros de gravação.':r.issues?.length?`Importação concluída com ${r.issues.length} ressalva(s). Nenhum erro de gravação.`:'Importação concluída. Consulte o histórico.');
  await refreshHealth();
 }catch(e){gmailStatus('Erro: '+e.message+' — confira histórico antes de repetir.');message(e.message,true);}finally{gmailBusySet(false);}
};
$('gmail-history').onclick=async()=>{try{gmailBusySet(true);gmailStatus('Consultando histórico...');const r=await gmailAdmin('HISTORICO');$('gmail-operation-results').innerHTML=table(['Importado em','Arquivo','Linhas','Inseridas','Atualizadas','Sem alteração'],(r.items||[]).map(x=>[new Date(x.imported_at).toLocaleString('pt-BR'),x.filename,x.row_count,x.inserted_count,x.updated_count,x.unchanged_count]));gmailStatus(`${r.items?.length||0} anexo(s) no histórico. Nenhum dado foi alterado.`);}catch(e){gmailStatus('Erro: '+e.message);message(e.message,true);}finally{gmailBusySet(false);}};


// INNOVA OC Faturamento V1.1 — consulta notas fiscais de TODOS os destinos por plano.
// Adicionais de frete persistidos no Supabase; complemento de rota permanece separado.
let billingPage=0,billingTotal=0;
const billingMoney=n=>n==null?'—':Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function billingNorm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();}
function billingCityKey(v){return billingNorm(v).replace(/[^A-Z0-9]/g,'');}
function billingBR(v){if(!v)return '—';const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]}`:String(v);}
function billingDateISO(v){const x=String(v||'').trim();if(!x)return null;const m=x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)throw Error('Informe a data no formato DD/MM/AAAA.');const iso=`${m[3]}-${m[2]}-${m[1]}`;const d=new Date(iso+'T12:00:00Z');if(isNaN(d)||d.getUTCDate()!==Number(m[1])||d.getUTCMonth()+1!==Number(m[2]))throw Error('Data inválida.');return iso;}
const billingComplements=new Map();
async function billingLoadAdditions(){
 requireFinanceOwner();
 const {data,error}=await db.from('pcd_billing_additions').select('route_id,amount,reason');
 if(error)throw Error('Não foi possível carregar adicionais de frete: '+error.message+'. Execute a migração SQL da V13.59.');
 billingComplements.clear();
 for(const item of data||[])billingComplements.set(String(item.route_id),{amount:Number(item.amount||0),reason:item.reason||''});
}
async function billingSaveAddition(routeId,amount,reason){
 requireFinanceOwner();
 const {error}=await db.from('pcd_billing_additions').upsert({route_id:Number(routeId),amount,reason:amount>0?reason:null},{onConflict:'route_id'});
 if(error)throw Error('Falha ao salvar adicional: '+error.message);
}
const billingNumber=n=>n==null||n===''?null:Number(n);
const billingKg=n=>n==null||n===''?'—':Number(n).toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg';
async function billingDriverProfiles(date){try{const list=await rpc('pcd_v8_drivers',{p_date:date||new Date().toISOString().slice(0,10)});return Array.isArray(list)?list:[];}catch(e){console.warn('Perfil embarcado não disponível:',e);return [];}}
const billingReasonOptions=['DISTÂNCIA DA ROTA','COMPLEXIDADE DA ROTA','ESPERA','BONIFICAÇÃO','DIFERENÇA TARIFÁRIA DE PERFIL'];
// Consulta operacional de cidades: usa as mesmas notas e tabela de faixas do Faturamento.
// Não modifica rotas, valores nem tabelas financeiras.
async function openProgrammingCities(r){
 const plan=String(r.plan_number||'');
 const dialog=$('billing-cities-modal'),body=$('billing-cities-body');
 const summary=$('programming-city-summary');
 dialog.classList.remove('hidden');
 $('billing-cities-plan').textContent='Plano '+plan+' · Consultando cidades...';
 body.replaceChildren();summary.textContent='Consultando notas fiscais e faixas contratuais...';
 try{
  if(r.branch_code==='LONDRINA'){const j=await rpc('pcd_core_londrina_route_cities',{p_plan:plan});billingCityDetails(plan,j.cities||[]);summary.textContent='Londrina · '+j.mode+' · Faixas do Paraná; quilometragem não cadastrada.';return;}
  const notes=await billingInvoices([plan]);
  const noteCities=[...new Set(notes.map(n=>billingNorm(n.city)).filter(Boolean))];
  const routeCity=billingNorm(r.city);
  const cities=noteCities.length?noteCities:(routeCity?[routeCity]:[]);
  if(!cities.length){summary.textContent='Nenhuma cidade identificada para este plano.';return;}
  // RPC operacional: retorna somente cidade, faixa e km; não expõe valores financeiros ao SAC.
  const rates=await rpc('pcd_v1340_route_city_distances',{});
  if(!Array.isArray(rates))throw Error('Consulta operacional de distâncias indisponível.');
  const profile=billingNorm(r.vehicle_profile);
  const details=cities.map(city=>{
   const matching=rates.filter(x=>billingCityKey(x.city)===billingCityKey(city)&&billingNorm(x.vehicle_profile)===profile)
    .sort((a,b)=>Number(b.distance_km||0)-Number(a.distance_km||0)||Number(b.band||0)-Number(a.band||0));
   const best=matching[0];
   return {city,band:best?.band??null,distance:best?.distance_km??null};
  }).sort((a,b)=>Number(b.distance||0)-Number(a.distance||0)||Number(b.band||0)-Number(a.band||0));
  billingCityDetails(plan,details);
  const complete=details.every(x=>x.band!=null&&x.distance!=null);
  const decisive=complete?details[0]:null;
  summary.replaceChildren();
  if(decisive){
   const heading=document.createElement('div');heading.className='programming-city-label';heading.textContent='CIDADE DETERMINANTE DO FRETE';
   const name=document.createElement('div');name.className='programming-city-name';name.textContent=decisive.city;
   const meta=document.createElement('div');meta.className='programming-city-meta';meta.textContent='Faixa '+decisive.band+' · '+Number(decisive.distance).toLocaleString('pt-BR')+' km';
   const explanation=document.createElement('p');explanation.textContent='Maior distância cadastrada; em caso de empate, maior faixa. Referência operacional da rota. Confira as regras contratuais no Faturamento.';
   summary.append(heading,name,meta,explanation);
  }else{
   summary.textContent='Cidade determinante não confirmada: existem cidades sem faixa ou distância cadastrada para o perfil '+(r.vehicle_profile||'—')+'. Confira os dados antes de utilizar a informação para precificação.';
  }
  if(!noteCities.length){const note=document.createElement('p');note.className='programming-city-note';note.textContent='Sem notas fiscais vinculadas: exibida somente a cidade operacional da rota.';summary.append(note);}
 }catch(e){summary.textContent='Não foi possível consultar as cidades: '+e.message;body.replaceChildren();}
}
function billingCityDetails(plan,items){if(!document.querySelector('#programming-city-summary').dataset.programming){document.querySelector('#programming-city-summary').textContent='';}const modal=$('billing-cities-modal'),body=$('billing-cities-body');$('billing-cities-plan').textContent='Plano '+plan;body.textContent='';for(const item of items){const tr=document.createElement('tr');for(const val of [item.city,item.distance==null?'—':Number(item.distance).toLocaleString('pt-BR')+' km',item.band==null?'Sem faixa':'Faixa '+item.band]){const td=document.createElement('td');td.textContent=val;tr.append(td);}body.append(tr);}modal.classList.remove('hidden');}
// V13.4: o modal compartilhado não pode permanecer dentro do painel Faturamento oculto.
document.body.appendChild($('billing-cities-modal'));
$('billing-cities-close').onclick=()=>$('billing-cities-modal').classList.add('hidden');$('billing-cities-modal').addEventListener('click',e=>{if(e.target.id==='billing-cities-modal')e.currentTarget.classList.add('hidden');});
function billingTollMultiplier(profile){const x=billingNorm(profile).replace(/[^A-Z0-9]/g,'');return ['34','TRESQUARTOS','MEDIO','MEDIUM'].includes(x)?2:1;}
function billingOpenToll(city,plan){
 $('billing-toll-city').value=city;$('billing-toll-plan').textContent='Plano '+plan+' · cidade de referência '+city;
 $('billing-toll-amount').value='';$('billing-toll-modal').classList.remove('hidden');$('billing-toll-amount').focus();
}
$('billing-toll-cancel').onclick=()=>$('billing-toll-modal').classList.add('hidden');
$('billing-toll-save').onclick=async()=>{
 const city=$('billing-toll-city').value;const raw=$('billing-toll-amount').value.trim().replace(',','.');const amount=Number(raw);
 if(!raw||!Number.isFinite(amount)||amount<0){$('billing-toll-error').textContent='Informe um valor válido (zero somente quando realmente isento).';return;}
 const btn=$('billing-toll-save');btn.disabled=true;$('billing-toll-error').textContent='';
 try{await rpc('pcd_billing_register_toll',{p_city:city,p_amount:amount});$('billing-toll-modal').classList.add('hidden');await loadBilling();}
 catch(e){$('billing-toll-error').textContent=e.message;}
 finally{btn.disabled=false;}
};
async function billingInvoices(plans){
 const unique=[...new Set(plans.map(String).filter(Boolean))];
 const chunks=Array.from({length:Math.ceil(unique.length/20)},(_,i)=>unique.slice(i*20,i*20+20));
 const groups=await perfMap(chunks,async part=>{
  const rows=[];let offset=0;
  while(true){const {data,error}=await db.from('pcd_v8_invoices').select('plan_number,city,invoice_number,customer_code,invoice_value').in('plan_number',part).range(offset,offset+999);
   if(error)throw Error('Não foi possível consultar todas as cidades nas notas fiscais: '+error.message);
   rows.push(...(data||[]));if(!data||data.length<1000)break;offset+=1000;
  }return rows;
 });return groups.flat();
}
let financeParamsCache=[];
let billingCostsCache=[];
async function billingGetCosts(){
 const [records,operating]=await Promise.all([rpc('pcd_billing_cost_parameters_list'),rpc('pcd_billing_operating_parameters_list')]);
 billingCostsCache=[...(Array.isArray(records)?records:[]),...(Array.isArray(operating)?operating:[])];
 return billingCostsCache;
}
function billingCostRate(code,date){
 const valid=billingCostsCache.filter(x=>x.parameter_code===code&&x.effective_from<=date).sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)));
 return valid.length?Number(valid[0].value):null;
}

async function financeGetParams(){
 const records=await rpc('pcd_finance_parameters_list');
 financeParamsCache=Array.isArray(records)?records:[];
 return financeParamsCache;
}
function financeRate(key,routeDate){
 const valid=financeParamsCache.filter(x=>x.parameter_code===key&&x.effective_from<=routeDate).sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)));
 return valid.length?Number(valid[0].rate_percent):null;
}
function financePercent(v){return v==null?'Não configurado':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:5})+'%';}
async function financeSaveParameter(code, rate, date){
 if(code==='DESP_OPER')return rpc('pcd_billing_operating_parameters_save',{p_value:rate,p_effective_from:date});
 if(['DESP_ADMIN','EMISSAO_CTE'].includes(code))return rpc('pcd_billing_cost_parameters_save',{p_code:code,p_value:rate,p_effective_from:date});
 return rpc('pcd_finance_parameters_save',{p_code:code,p_rate_percent:rate,p_effective_from:date});
}
function financeInlineEdit(tr,code,current){
 if(tr.nextElementSibling?.classList.contains('finance-inline-edit')){tr.nextElementSibling.remove();return;}
 document.querySelectorAll('.finance-inline-edit').forEach(el=>el.remove());
 const edit=document.createElement('tr');edit.className='finance-inline-edit';
 const cell=document.createElement('td');cell.colSpan=5;
 const panel=document.createElement('div');panel.className='finance-inline-panel';
 const title=document.createElement('span');title.textContent='Nova vigência · '+tr.firstElementChild.textContent;
 const rate=document.createElement('input');rate.type='text';rate.inputMode='decimal';rate.placeholder=code==='EMISSAO_CTE'?'Valor em R$':'Taxa em %';rate.value=current==null?'':String(current).replace('.',',');rate.setAttribute('aria-label','Novo valor');
 const date=document.createElement('input');date.type='date';date.value=today();date.min=today();date.setAttribute('aria-label','Início da vigência');
 const save=document.createElement('button');save.type='button';save.textContent='Salvar';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='Cancelar';cancel.onclick=()=>edit.remove();
 const error=document.createElement('span');error.className='billing-toll-error';error.setAttribute('role','alert');
 save.onclick=async()=>{
  const raw=rate.value.trim().replace(',','.');const value=Number(raw);
  if(!raw||!Number.isFinite(value)||value<0||(code!=='EMISSAO_CTE'&&value>100)){error.textContent='Informe um valor válido.';return;}
  if(!date.value||date.value<today()){error.textContent='A vigência deve ser hoje ou uma data futura.';return;}
  if(!confirm('Registrar nova vigência de '+(code==='EMISSAO_CTE'?'R$ ':'')+rate.value+(code==='EMISSAO_CTE'?'':'%')+' em '+billingBR(date.value)+'? O histórico será preservado.'))return;
  save.disabled=true;error.textContent='';
  try{await financeSaveParameter(code,value,date.value);await loadFinanceParams();message('Nova vigência registrada com sucesso.');}
  catch(e){error.textContent=e.message;save.disabled=false;}
 };
 panel.append(title,rate,date,save,cancel,error);cell.append(panel);edit.append(cell);tr.after(edit);rate.focus();
}
async function loadFinanceParams(){
 const data=await financeGetParams();
 const costData=await billingGetCosts();
 const names={ICMS:'ICMS',AVERBACAO:'Averbação',ISS:'ISS',IRPJ:'IRPJ',CSLL:'CSLL',OUTROS_TRIBUTOS:'Demais tributos (provisão gerencial)'};
 const basis={ICMS:'Receita bruta',AVERBACAO:'Valor mercadoria',ISS:'Conforme operação',IRPJ:'A definir com contabilidade',CSLL:'A definir com contabilidade',OUTROS_TRIBUTOS:'Receita bruta · estimativa gerencial'};
 const tbody=$('finance-params-body');tbody.textContent='';
 for(const code of Object.keys(names)){
  const history=data.filter(x=>x.parameter_code===code).sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)));
  const active=history.find(x=>x.effective_from<=today());
  const tr=document.createElement('tr');
  for(const val of [names[code],active?financePercent(active.rate_percent):'Não configurado',basis[code],active?billingBR(active.effective_from):'—']){const td=document.createElement('td');td.textContent=val;tr.append(td);}
  const action=document.createElement('td');const editBtn=document.createElement('button');editBtn.type='button';editBtn.className='finance-edit-btn';editBtn.textContent='Editar';editBtn.onclick=()=>financeInlineEdit(tr,code,active?.rate_percent??null);action.append(editBtn);tr.append(action);
  tbody.append(tr);
 }
 for(const [code,name,base,unit] of [['DESP_ADMIN','Despesas administrativas','Receita bruta','%'],['DESP_OPER','Despesas operacionais','Receita bruta','%'],['EMISSAO_CTE','Emissão CT-e','Por nota fiscal única','R$']]){
  const history=costData.filter(x=>x.parameter_code===code).sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)));
  const active=history.find(x=>x.effective_from<=today());
  const tr=document.createElement('tr');
  for(const val of [name,active?(unit==='%'?financePercent(active.value):billingMoney(active.value)):'Não configurado',base,active?billingBR(active.effective_from):'—']){const td=document.createElement('td');td.textContent=val;tr.append(td);}const action=document.createElement('td');const editBtn=document.createElement('button');editBtn.type='button';editBtn.className='finance-edit-btn';editBtn.textContent='Editar';editBtn.onclick=()=>financeInlineEdit(tr,code,active?.value??null);action.append(editBtn);tr.append(action);tbody.append(tr);
 }
 const historyBody=$('finance-history-body');historyBody.textContent='';
 for(const x of data.slice().sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)))){
  const tr=document.createElement('tr');for(const val of [names[x.parameter_code]||x.parameter_code,financePercent(x.rate_percent),billingBR(x.effective_from),x.created_by_email||'—']){const td=document.createElement('td');td.textContent=val;  tr.append(td);}historyBody.append(tr);
 }
 for(const x of costData.slice().sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)))){
  const tr=document.createElement('tr');for(const val of [x.parameter_code==='DESP_ADMIN'?'Despesas administrativas':x.parameter_code==='DESP_OPER'?'Despesas operacionais':'Emissão CT-e',x.parameter_code!=='EMISSAO_CTE'?financePercent(x.value):billingMoney(x.value),billingBR(x.effective_from),x.created_by_email||'—']){const td=document.createElement('td');td.textContent=val;tr.append(td);}historyBody.append(tr);
 }
}
$('finance-effective').value=today();
$('finance-save').onclick=async()=>{
 const code=$('finance-code').value;
 const raw=$('finance-rate').value.trim().replace(',','.');const rate=Number(raw);
 const date=$('finance-effective').value;
 if(!raw||!Number.isFinite(rate)||rate<0||(code!=='EMISSAO_CTE'&&rate>100)){$('finance-error').textContent=code==='EMISSAO_CTE'?'Informe um valor em reais válido.':'Informe uma taxa válida entre 0 e 100%.';return;}
 if(!date||date<today()){$('finance-error').textContent='A vigência deve ser hoje ou uma data futura.';return;}
 if(!confirm('Cadastrar novo valor de '+rate+(code==='EMISSAO_CTE'?' R$':'%')+' para '+code+' a partir de '+billingBR(date)+'? O histórico será preservado.'))return;
 const button=$('finance-save');button.disabled=true;$('finance-error').textContent='';
 try{await financeSaveParameter(code,rate,date);await loadFinanceParams();$('finance-rate').value='';message('Parâmetro cadastrado com sucesso.');}
 catch(e){$('finance-error').textContent=e.message;}finally{button.disabled=false;}
};
function billingSummaryRender(rows){
 const root=$('billing-stats');if(!root)return;
 const fields=[
  ['Rotas','count','int'],['Entregas','deliveries','int'],['Peso transportado','weight','kg'],
  ['Valor mercadoria','goods','money'],['Frete a pagar','freight','money'],['Pedágios','toll','money'],['Adicionais','comp','money'],
  ['Total a pagar','total','money'],['Desp. administrativas','adminCost','money'],['Desp. operacionais','operatingCost','money'],['Receita bruta','revenue','money'],
  ['ICMS','icms','money'],
  ['Averbação','aver','money'],['Emissão CT-e','cteCost','money'],
  ['Margem estimada','margin','money'],['Margem estimada %','marginPct','pct']
 ];
 const sum=key=>rows.reduce((n,r)=>n+(Number(r[key])||0),0);
 const money=n=>billingMoney(n);
 const fmt=(key,type)=>{
  if(key==='count')return rows.length.toLocaleString('pt-BR');
  if(key==='marginPct'){const rev=sum('revenue');return rev?((sum('margin')/rev)*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';}
  const value=sum(key);if(type==='money'&&rows.length&&rows.every(r=>r[key]==null))return '—';return type==='money'?money(value):type==='kg'?value.toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg':value.toLocaleString('pt-BR',{maximumFractionDigits:0});
 };
 root.textContent='';
 for(const [label,key,type] of fields){
  const card=document.createElement('div');const small=document.createElement('small');small.textContent=label;
  const strong=document.createElement('strong');strong.textContent=fmt(key,type);
  const expenseKeys=['freight','toll','comp','total','adminCost','operatingCost'];
  const deductionKeys=['icms','aver','cteCost'];
  if(expenseKeys.includes(key))card.classList.add('billing-summary-expense');
  else if(deductionKeys.includes(key))card.classList.add('billing-summary-deduction');
  else if(key==='revenue')card.classList.add('billing-summary-revenue');
  else if(key==='margin'||key==='marginPct'){
   const isNegative=sum('margin')<0;card.classList.add(isNegative?'billing-summary-expense':'billing-summary-revenue');
   card.classList.add('billing-summary-result');
  }else card.classList.add('billing-summary-neutral');
  card.dataset.billingMetric=key;card.append(small,strong);root.append(card);
 }
 const pending=rows.filter(r=>r.toll==null||r.freight==null||r.revenue==null||r.totalTaxes==null||r.aver==null||r.adminCost==null||r.operatingCost==null||r.cteCost==null).length;
 const warning=document.createElement('p');warning.className='billing-summary-warning';warning.textContent='Resumo de todas as rotas filtradas (não apenas da página). '+(pending?pending+' rota(s) com valores pendentes: totais financeiros parciais. ':'')+'Margem gerencial estimada. Os valores ainda não estão congelados por quitação.';
 const toggle=document.createElement('button');toggle.type='button';toggle.className='billing-mobile-summary-toggle secondary';const sync=()=>{const expanded=root.classList.contains('billing-summary-expanded');toggle.textContent=expanded?'Recolher indicadores':'Demais indicadores financeiros ▾';toggle.setAttribute('aria-expanded',String(expanded));};toggle.onclick=()=>{root.classList.toggle('billing-summary-expanded');sync();};sync();root.append(toggle,warning);
}
function billingStyleMargin(tr,margin,revenue){
 for(const index of [25,26]){const cell=tr.children[index];if(!cell)continue;cell.classList.remove('billing-margin-positive','billing-margin-warning','billing-margin-negative');if(margin==null||!revenue)continue;cell.classList.add(margin<0?'billing-margin-negative':margin/revenue<0.15?'billing-margin-warning':'billing-margin-positive');}
}
// Gestão financeira V2.1: pagamentos registrados em banco; comprovantes em etapa posterior.
let paymentCandidates=[],paymentRecords=new Map(),paymentMode='ADVANCE';
const payCurrency=v=>billingMoney(v);
function payKey(r){return String(r.routeId);}
function payDueDate(iso){const [y,m,d]=String(iso).split('-').map(Number);if(!y||!m||!d)return '';const target=d<=15?new Date(y,m-1,16):new Date(y,m,1);if(d>15)target.setMonth(target.getMonth()+1);while([0,6].includes(target.getDay()))target.setDate(target.getDate()+1);return `${target.getFullYear()}-${String(target.getMonth()+1).padStart(2,'0')}-${String(target.getDate()).padStart(2,'0')}`;}
async function payLoadRecords(){const data=await rpc('pcd_payment_list');paymentRecords=new Map((data||[]).map(x=>[String(x.route_id),x]));}
function payNoBoard(r){return norm(r.routeStatus)==='NAOEMBARCOU';}
function payRowState(r){if(r.groupedSecondary)return {paid:0,settled:0,due:null,balance:null,locked:true};const record=paymentRecords.get(payKey(r));const paid=Number(record?.advance_paid||0),settled=Number(record?.settlement_paid||0);if(payNoBoard(r))return {paid,settled,due:0,balance:0,locked:true};const due=record?.locked_total==null?r.total:Number(record.locked_total);return {paid,settled,due,balance:due==null?null:Math.max(0,Math.round((due-paid-settled)*100)/100),locked:!!record?.is_settled};}
function payStatus(r){if(r.groupedSecondary)return 'grouped';if(payNoBoard(r))return 'notboarded';const state=payRowState(r);if(state.balance!=null&&state.balance<=0)return 'settled';if(state.paid>0||state.settled>0)return 'partial';return 'pending';}
// Resumo de quitação: usa o conjunto completo dos filtros de faturamento.
function payAggregate(rows){
 const a={count:rows.length,freight:0,toll:0,comp:0,due:0,paid:0,settled:0,balance:0,unknown:0};
 for(const r of rows){const st=payRowState(r);for(const k of ['freight','toll','comp'])a[k]+=payNoBoard(r)?0:Number(r[k]||0);for(const k of ['due','paid','settled','balance'])a[k]+=Number(st[k]||0);if(st.due==null&&!r.groupedSecondary)a.unknown++;}
 return a;
}
let payExpanded=null, payDirectKey=null;
function payInlineEnabled(){return !payDirectKey && paymentMode==='SETTLEMENT' && window.INNOVA_QUITACAO_INLINE!==false;}
function payRestoreDetail(){const home=$('payment-detail-home');for(const id of ['payment-rows','payment-detail-actions'])home.append($(id));home.hidden=false;}
function payToggleDetail(name,button,tr){
 const root=$('payment-overview-table');
 payRestoreDetail();root.querySelectorAll('.pay-inline-row').forEach(el=>el.remove());
 root.querySelectorAll('[aria-expanded]').forEach(el=>{el.setAttribute('aria-expanded','false');el.querySelector('.pay-chevron').textContent='▸';});
 if(payExpanded===name){payExpanded=null;$('payment-detail-home').hidden=true;payTotal();return;}
 payExpanded=name;$('payment-driver').value=name;
 const detail=document.createElement('tr');detail.className='pay-inline-row';const cell=detail.insertCell();cell.colSpan=10;
 const panel=document.createElement('div');panel.id='payment-inline-detail';panel.className='pay-inline-panel';panel.setAttribute('role','region');panel.setAttribute('aria-label','Rotas de '+name);cell.append(panel);tr.after(detail);
 panel.append($('payment-rows'),$('payment-detail-actions'));$('payment-detail-home').hidden=true;
 button.setAttribute('aria-expanded','true');button.querySelector('.pay-chevron').textContent='▾';$('payment-error').textContent='';payRender();
}
function payOverview(){
 const panel=$('payment-overview');panel.classList.toggle('hidden',paymentMode!=='SETTLEMENT');if(paymentMode!=='SETTLEMENT')return;
 const groups=new Map();for(const r of paymentCandidates){if(!r.driver)continue;if(!groups.has(r.driver))groups.set(r.driver,[]);groups.get(r.driver).push(r);}
 const all=[...groups.values()].flat(),a=payAggregate(all);
 payKpis($('payment-overview-kpis'),[['Motoristas',String(groups.size)],['Rotas',String(a.count)],['Total bruto',payCurrency(a.due)],['Adiantamentos pagos',payCurrency(a.paid)],['Quitações pagas',payCurrency(a.settled)],['Saldo a pagar',payCurrency(a.balance)]]);
 $('payment-overview-note').textContent='Período aplicado: '+['billing-year','billing-month','billing-fortnight'].map(id=>{const e=$(id);return e.options[e.selectedIndex]?.textContent||'Todos';}).join(' / ')+' · Data da rota: '+($('billing-date-from')?.value||'sem início')+' a '+($('billing-date-to')?.value||'sem fim')+' · Todos os registros dos filtros de faturamento, inclusive quitados. '+(a.unknown?`${a.unknown} rota(s) sem valor definido: totais parciais. `:'')+'Para consultar todos os motoristas, deixe o filtro Motorista do faturamento em Todos.';
 const root=$('payment-overview-table');root.replaceChildren();const t=document.createElement('table');t.className='payment-table pay-overview-table';t.innerHTML='<thead><tr><th>Motorista</th><th>Rotas</th><th>Frete</th><th>Pedágio</th><th>Adicional</th><th>Total bruto</th><th>Adiantamento pago</th><th>Quitações pagas</th><th>Saldo a pagar</th><th>Relatório</th></tr></thead>';
 const body=t.createTBody();const append=(target,name,x,click)=>{const tr=target.insertRow();const td=tr.insertCell();if(click){const b=document.createElement('button');b.type='button';b.className='billing-city-link';b.textContent=name;if(payInlineEnabled()){const arrow=document.createElement('span');arrow.className='pay-chevron';arrow.textContent='▸';arrow.setAttribute('aria-hidden','true');b.prepend(arrow);b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','payment-rows');b.onclick=()=>payToggleDetail(name,b,tr);}else b.onclick=click;td.append(b);}else td.textContent=name;for(const v of [x.count,...['freight','toll','comp','due','paid','settled','balance'].map(k=>payCurrency(x[k]))])tr.insertCell().textContent=v;tr.classList.add('closing-driver-summary');if(x.unknown){tr.cells[8].textContent+=' · parcial';}const action=tr.insertCell();if(click){const pdf=document.createElement('button');pdf.type='button';pdf.className='secondary pay-driver-pdf';pdf.textContent='PDF';pdf.setAttribute('aria-label','Baixar PDF de '+name);pdf.onclick=()=>payDownloadDriver(name,pdf);action.append(pdf);}};
 const sortKeys=['name','count','freight','toll','comp','due','paid','settled','balance'];
 const entries=[...groups].map(([name,rows])=>({name,...payAggregate(rows)}));
 const records=[];
 for(const x of entries){append(body,x.name,x,()=>{$('payment-driver').value=x.name;payRender();$('payment-rows').scrollIntoView({block:'nearest'});});records.push({x,tr:body.lastElementChild});}
 const toolbar=document.createElement('div');toolbar.className='closing-sort-toolbar';
 const label=document.createElement('label');label.textContent='Ordenar por';const select=document.createElement('select');select.setAttribute('aria-label','Ordenar fechamento por');
 const direction=document.createElement('button');direction.type='button';direction.className='secondary';
 const headers=Array.from(t.tHead.rows[0].cells);let key='name',asc=true;
 const apply=()=>{const detail=body.querySelector('.pay-inline-row');const anchor=detail?.previousElementSibling;
 records.sort((a,b)=>{const v=key==='name'?a.x.name.localeCompare(b.x.name,'pt-BR'):a.x[key]-b.x[key];return (asc?v:-v)||a.x.name.localeCompare(b.x.name,'pt-BR');});
 for(const r of records){body.append(r.tr);if(detail&&r.tr===anchor)body.append(detail);}
 headers.slice(0,9).forEach((th,i)=>{const active=sortKeys[i]===key;th.setAttribute('aria-sort',active?(asc?'ascending':'descending'):'none');th.firstElementChild.lastElementChild.textContent=active?(asc?' ↑':' ↓'):' ↕';});
 select.value=key;direction.textContent=asc?'Crescente ↑':'Decrescente ↓';};
 headers.slice(0,9).forEach((th,i)=>{const name=th.textContent;const opt=document.createElement('option');opt.value=sortKeys[i];opt.textContent=name;select.append(opt);const b=document.createElement('button');b.type='button';b.className='closing-sort-header';b.textContent=name;const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');b.append(arrow);th.replaceChildren(b);b.onclick=()=>{if(key===sortKeys[i])asc=!asc;else{key=sortKeys[i];asc=true;}apply();};});
 select.onchange=()=>{key=select.value;asc=true;apply();};direction.onclick=()=>{asc=!asc;apply();};label.append(select);toolbar.append(label,direction);
 append(t.createTFoot(),'TOTAL',a);root.append(toolbar,t);apply();
}
function payOpen(mode,directKey=null){payDirectKey=directKey;payRestoreDetail();payExpanded=null;paymentMode=mode;const inline=payInlineEnabled();$('payment-modal').classList.toggle('pay-inline-mode',inline);$('payment-detail-home').hidden=inline;$('payment-driver').parentElement.hidden=inline;$('payment-error').textContent='';const modal=$('payment-modal');modal.classList.remove('hidden');$('payment-title').textContent=mode==='ADVANCE'?'Adiantamentos por motorista':'Central de fechamento quinzenal';$('payment-date').value=today();const driver=$('payment-driver');const current=directKey?paymentCandidates.find(r=>payKey(r)===directKey)?.driver:$('billing-driver').value;const options=[...new Set(paymentCandidates.filter(r=>!directKey||payKey(r)===directKey).map(r=>r.driver).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));driver.replaceChildren();for(const name of options){const opt=document.createElement('option');opt.value=name;opt.textContent=name;driver.append(opt);}if(options.includes(current))driver.value=current;$('payment-hint').textContent=mode==='ADVANCE'?'Valor sugerido: 50% do frete e complemento + pedágio integral. É possível informar valor avulso.':'Saldo = total a pagar menos adiantamentos e quitações já registrados. A quitação congela os valores.';payOverview();if(!inline)payRender();else{$('payment-rows').replaceChildren();payTotal();}}
function payRender(){const driver=$('payment-driver').value,rows=paymentCandidates.filter(r=>r.driver===driver&&(!payDirectKey||payKey(r)===payDirectKey));const root=$('payment-rows');root.replaceChildren();const t=document.createElement('table');t.className='payment-table';t.innerHTML='<thead><tr><th>Selecionar</th><th>Plano</th><th>Data rota</th><th>Vencimento</th><th>Total</th><th>Adiantamento pago</th><th>Quitações pagas</th><th>Saldo</th><th>Valor a pagar (R$)</th></tr></thead>';const body=document.createElement('tbody');let eligible=0;for(const r of rows){const st=payRowState(r);const canPay=!st.locked&&st.balance!=null&&st.balance>0;if(!canPay&&!payInlineEnabled())continue;if(canPay)eligible++;const tr=document.createElement('tr');const check=document.createElement('input');check.type='checkbox';check.className='pay-check';check.dataset.id=payKey(r);check.disabled=!canPay;const amount=document.createElement('input');amount.type='number';amount.min='0';amount.step='0.01';amount.className='pay-amount';amount.dataset.id=payKey(r);const suggestion=paymentMode==='ADVANCE'?Math.max(0,Math.min(st.balance,Math.round((Number(r.advance||0)-st.paid)*100)/100)):Number(st.balance||0);amount.value=canPay?suggestion.toFixed(2):'';amount.disabled=true;check.onchange=()=>{amount.disabled=!check.checked;payTotal();};amount.oninput=payTotal;for(const val of [check,r.plan,billingBR(r.date),billingBR(payDueDate(r.date)),payCurrency(st.due),payCurrency(st.paid),payCurrency(st.settled),payCurrency(st.balance),amount]){const td=document.createElement('td');if(val instanceof HTMLElement)td.append(val);else td.textContent=val;tr.append(td);}body.append(tr);}t.append(body);const a=payAggregate(payInlineEnabled()?rows:rows.filter(r=>{const st=payRowState(r);return !st.locked&&st.balance!=null&&st.balance>0;}));const foot=t.createTFoot().insertRow();const label=foot.insertCell();label.colSpan=4;label.textContent=(payInlineEnabled()?'TOTAL DO MOTORISTA (':'TOTAL EM ABERTO (')+a.count+' rotas)';for(const v of [a.due,a.paid,a.settled,a.balance])foot.insertCell().textContent=payCurrency(v);const selected=foot.insertCell();selected.id='payment-selected-footer';root.append(t);if(payDirectKey){const check=root.querySelector('.pay-check:not(:disabled)');if(check){check.checked=true;check.onchange();}}if(!eligible){const p=document.createElement('p');p.className='muted';p.textContent='Nenhuma rota em aberto para este motorista e filtros.';root.append(p);}payTotal();}
function payTotal(){let total=0;for(const el of document.querySelectorAll('#payment-rows .pay-check:checked')){const amount=document.querySelector(`#payment-rows .pay-amount[data-id="${el.dataset.id}"]`);total+=Number(amount?.value||0);} $('payment-total').textContent='Total selecionado: '+payCurrency(total);if($('payment-selected-footer'))$('payment-selected-footer').textContent=payCurrency(total);}
$('pay-advance-open').onclick=()=>payOpen('ADVANCE');$('pay-settle-open').textContent='Fechamento quinzenal';
$('pay-settle-open').onclick=async()=>{const b=$('pay-settle-open');b.disabled=true;try{requireFinanceOwner();await loadBilling();payOpen('SETTLEMENT');}catch(e){alert('Não foi possível atualizar o fechamento: '+e.message);}finally{b.disabled=false;}};$('payment-close').onclick=()=>{payRestoreDetail();payExpanded=null;$('payment-modal').classList.add('hidden');};$('payment-driver').onchange=payRender;
// Carregamento resiliente das bibliotecas de PDF: CDN principal + espelhos.
let paymentPdfLoading=null;
function paymentPdfScript(url){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=url;script.async=true;
  script.onload=()=>resolve();
  script.onerror=()=>{script.remove();reject(new Error('Falha ao carregar '+url));};
  document.head.appendChild(script);
 });
}
async function paymentPdfReady(){
 if(window.jspdf?.jsPDF && typeof window.jspdf.jsPDF.API.autoTable==='function')return true;
 if(paymentPdfLoading)return paymentPdfLoading;
 paymentPdfLoading=(async()=>{
  const libraries=[
   {ready:()=>!!window.jspdf?.jsPDF,urls:[
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
    'https://unpkg.com/jspdf@2.5.2/dist/jspdf.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.umd.min.js']},
   {ready:()=>!!window.jspdf?.jsPDF && typeof window.jspdf.jsPDF.API.autoTable==='function',urls:[
    'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js',
    'https://unpkg.com/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.4/jspdf.plugin.autotable.min.js']}
  ];
  for(const lib of libraries){
   if(lib.ready())continue;
   for(const url of lib.urls){
    try{await paymentPdfScript(url);if(lib.ready())break;}catch(e){console.warn('[INNOVA PDF]',e.message);}
   }
   if(!lib.ready())return false;
  }
  return true;
 })();
 try{return await paymentPdfLoading;}finally{paymentPdfLoading=null;}
}
// Relatório individual do saldo integral filtrado, sem criar solicitação.
async function payDownloadDriver(driver,button){
 const error=$('payment-export-error');error.textContent='';button.disabled=true;button.textContent='Gerando…';
 try{
  const rows=paymentCandidates.filter(r=>r.driver===driver);
  const selectedItems=rows.map(r=>({r:{...r},st:payRowState(r)})).map(x=>({...x,amount:x.st.balance}));
  if(!selectedItems.length||selectedItems.some(x=>x.st.due==null||!Number.isFinite(x.amount)||x.st.locked&&x.amount>0))throw Error('Há rotas com valores indefinidos ou inconsistentes. Confira o faturamento.');
  const paymentDate=$('payment-date').value;if(!paymentDate)throw Error('Informe a data prevista para pagamento.');
  if(!await paymentPdfReady())throw Error('Biblioteca PDF indisponível. Tente novamente.');
  const {doc,filename}=buildPaymentPdf({api:window.jspdf,driver,selectedItems,paymentMode:'SETTLEMENT',paymentDate,reportOnly:true});doc.save(filename);
 }catch(e){error.textContent=driver+': '+e.message;}finally{button.disabled=false;button.textContent='PDF';}
}
// Extrato independente: somente leitura, sem seleção de rotas elegíveis.
let statementRows=[];
function statementSource(){return (managementBillingCache||[]).filter(r=>r.driver&&!r.groupedSecondary);}
function statementRender(){
 const driver=$('pay-statement-driver').value,from=$('pay-statement-from').value,to=$('pay-statement-to').value;
 const error=$('pay-statement-error');error.textContent='';
 statementRows=from&&to&&from<=to?statementSource().filter(r=>r.driver===driver&&r.date>=from&&r.date<=to).sort((a,b)=>b.date.localeCompare(a.date)||String(a.plan).localeCompare(String(b.plan))):[];
 const a=payAggregate(statementRows);
 payKpis($('pay-statement-summary'),[['Rotas',String(a.count)],['Total bruto',payCurrency(a.due)],['Adiantamentos pagos',payCurrency(a.paid)],['Quitações pagas',payCurrency(a.settled)],['Saldo a pagar',payCurrency(a.balance)]]);
 const root=$('pay-statement-table');root.replaceChildren();const t=document.createElement('table');t.className='payment-table';t.innerHTML='<thead><tr><th>Data rota</th><th>Plano</th><th>Cidade referência</th><th>Peso</th><th>Frete</th><th>Pedágio</th><th>Complemento</th><th>Total</th><th>Adiantamento pago</th><th>Quitação paga</th><th>Saldo a pagar</th><th>Situação</th></tr></thead>';const body=t.createTBody();
 for(const r of statementRows){const st=payRowState(r);const tr=body.insertRow();for(const v of [billingBR(r.date),r.plan,r.city,billingKg(r.weight),billingMoney(payNoBoard(r)?0:r.freight),billingMoney(payNoBoard(r)?0:r.toll),billingMoney(payNoBoard(r)?0:r.comp),st.due==null?'Pendente':payCurrency(st.due),payCurrency(st.paid),payCurrency(st.settled),st.balance==null?'Pendente':payCurrency(st.balance),payNoBoard(r)?(st.paid+st.settled>0?'Não embarcou — revisar pagamento':'Não embarcou — sem frete'):st.balance==null?'Valor indefinido':st.balance===0?'Pago':st.paid+st.settled>0?'Adiantamento':'Pendente'])tr.insertCell().textContent=v;}
 root.append(t);if(!from||!to||from>to)error.textContent='Informe um período válido.';else if(!statementRows.length)error.textContent='Nenhuma rota no período.';else if(a.unknown)error.textContent='Há rotas com valores indefinidos; totais parciais. Regularize o faturamento para emitir o PDF.';
 $('pay-statement-pdf').disabled=!statementRows.length||!!a.unknown;
}
$('pay-statement-open').onclick=async()=>{const b=$('pay-statement-open');b.disabled=true;try{requireFinanceOwner();await loadBilling();const d=$('pay-statement-driver');d.replaceChildren();for(const name of [...new Set(statementSource().map(r=>r.driver))].sort((a,b)=>a.localeCompare(b,'pt-BR'))){const o=document.createElement('option');o.value=o.textContent=name;d.append(o);}const current=$('billing-driver').value;if([...d.options].some(o=>o.value===current))d.value=current;const now=today();const dates=statementSource().filter(r=>r.driver===d.value).map(r=>r.date).filter(Boolean).sort();$('pay-statement-from').value=dates[0]||now;$('pay-statement-to').value=dates.at(-1)||now;$('pay-statement-modal').classList.remove('hidden');statementRender();}catch(e){message(e.message,true);}finally{b.disabled=false;}};
$('pay-statement-close').onclick=()=>$('pay-statement-modal').classList.add('hidden');
$('pay-statement-driver').onchange=()=>{const dates=statementSource().filter(r=>r.driver===$('pay-statement-driver').value).map(r=>r.date).filter(Boolean).sort();$('pay-statement-from').value=dates[0]||today();$('pay-statement-to').value=dates.at(-1)||today();statementRender();};
for(const id of ['pay-statement-from','pay-statement-to'])$(id).onchange=statementRender;
$('pay-statement-pdf').onclick=async()=>{const b=$('pay-statement-pdf');b.disabled=true;try{requireFinanceOwner();await payLoadRecords();statementRender();b.disabled=true;const driver=$('pay-statement-driver').value;const selectedItems=statementRows.map(r=>{const st=payRowState(r);return {r:payNoBoard(r)?{...r,freight:0,toll:0,comp:0}:r,st,amount:st.balance};});if(!selectedItems.length||selectedItems.some(x=>x.st.due==null))throw Error('Confira os valores das rotas.');if(!await paymentPdfReady())throw Error('Biblioteca PDF indisponível.');const {doc,filename}=buildPaymentPdf({api:window.jspdf,driver,selectedItems,paymentMode:'SETTLEMENT',paymentDate:today(),reportOnly:true,statement:true,periodFrom:$('pay-statement-from').value,periodTo:$('pay-statement-to').value});doc.save(filename);}catch(e){$('pay-statement-error').textContent=e.message;}finally{b.disabled=!statementRows.length||statementRows.some(r=>payRowState(r).due==null);}};
$('payment-print').onclick=async()=>{
 const error=$('payment-error');error.textContent='';
 const printBtn=$('payment-print');printBtn.disabled=true;
 const originalLabel=printBtn.textContent;printBtn.textContent='Preparando PDF...';
 let ready=false;
 try{ready=await paymentPdfReady();}finally{printBtn.disabled=false;printBtn.textContent=originalLabel;}
 if(!ready){error.textContent='Não foi possível carregar as bibliotecas de PDF. Verifique a conexão ou o bloqueio de CDN e tente novamente.';return;}
 const api=window.jspdf;
 const selected=[...document.querySelectorAll('#payment-rows .pay-check:checked')];
 if(!selected.length){error.textContent='Selecione ao menos uma rota para gerar o extrato.';return;}
 const driver=$('payment-driver').value;
 const rows=selected.map(el=>paymentCandidates.find(r=>payKey(r)===el.dataset.id)).filter(Boolean);
 if(!rows.length){error.textContent='Não foram encontradas rotas selecionadas.';return;}
 const selectedItems=selected.map(el=>{const r=paymentCandidates.find(x=>payKey(x)===el.dataset.id);const st=payRowState(r);const input=document.querySelector(`#payment-rows .pay-amount[data-id="${el.dataset.id}"]`);return {r,st,amount:Number(input?.value||0)};});
 if(selectedItems.some(x=>!Number.isFinite(x.amount)||x.amount<=0||x.amount>x.st.balance+.001)){error.textContent='Revise os valores selecionados antes de emitir o extrato.';return;}
 let doc,filename;
 try{({doc,filename}=buildPaymentPdf({api,driver,selectedItems,paymentMode,paymentDate:$('payment-date').value}));}catch(e){error.textContent=e.message;return;}
 if(window.__innovaBatchPdfCapture)return {doc,filename};
 doc.save(filename);
};
// V13.65: encaminhamento financeiro. Não executa pcd_payment_confirm.
$('payment-confirm').onclick=async()=>{
 const selected=[...document.querySelectorAll('#payment-rows .pay-check:checked')];
 const date=$('payment-date').value;
 const error=$('payment-error');error.textContent='';
 if(!date||!selected.length){error.textContent='Informe a data prevista e selecione ao menos uma rota.';return;}
 const items=[];
 for(const el of selected){
  const r=paymentCandidates.find(x=>payKey(x)===el.dataset.id);
  if(!r){error.textContent='Rota não encontrada. Atualize o faturamento.';return;}
  const amount=Number(document.querySelector(`#payment-rows .pay-amount[data-id="${el.dataset.id}"]`)?.value);
  const state=payRowState(r);
  if(!Number.isFinite(amount)||amount<=0||state.balance==null||amount>state.balance+0.001){error.textContent='Valor inválido ou superior ao saldo da rota '+r.plan;return;}
  items.push({route_id:Number(r.routeId),plan:r.plan,route_date:r.date,driver:r.driver,amount:Math.round(amount*100)/100,total_due:state.due});
 }
 const direct=payDirectKey;if(direct&&(items.length!==1||String(items[0].route_id)!==direct)){error.textContent='Seleção da rota inválida.';return;}if(!confirm(direct?'Criar solicitação para esta rota e abrir a tela de baixa? O pagamento só será registrado após sua confirmação.':`Enviar ${items.length} rota(s) de ${$('payment-driver').value} para Contas a Pagar? Isso NÃO registra pagamento.`))return;
 const btn=$('payment-confirm');btn.disabled=true;
 try{
  const res=await rpc('pcd_finance_request_create',{p_kind:paymentMode,p_expected_on:date,p_items:items});
  $('payment-modal').classList.add('hidden');
  message('Solicitação nº '+res.id+' enviada para Contas a Pagar. Nenhum pagamento foi efetuado.');if(direct){payDirectKey=null;try{const requests=await rpc('pcd_finance_request_list');const req=(requests||[]).find(x=>String(x.id)===String(res.id));if(!req)throw Error('Solicitação não localizada');await payReceiptOpen(req);}catch(e){message('Solicitação nº '+res.id+' criada. Abra Solicitações enviadas para registrar a baixa; não crie outra solicitação. '+e.message,true);}}
 }catch(e){error.textContent=e.message;}finally{btn.disabled=false;}
};
// INNOVA: fechamento semanal em lote. Utiliza o mesmo cálculo e a mesma RPC do adiantamento individual.
let batchSelection=new Map(),batchGroups=[],batchKind="ADVANCE",batchBlocked=new Set(),batchBusy=false,batchSent=false;
function batchWeekBounds(value){if(!/^\d{4}-W\d{2}$/.test(value))return null;const [year,w]=value.split('-W').map(Number);const jan4=new Date(Date.UTC(year,0,4));const monday=new Date(jan4);monday.setUTCDate(jan4.getUTCDate()-(jan4.getUTCDay()+6)%7+(w-1)*7);const sunday=new Date(monday);sunday.setUTCDate(monday.getUTCDate()+6);return [monday.toISOString().slice(0,10),sunday.toISOString().slice(0,10)];}
function batchIsoWeek(date){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));const year=d.getUTCFullYear();const first=new Date(Date.UTC(year,0,1));return year+'-W'+String(Math.ceil((((d-first)/86400000)+1)/7)).padStart(2,'0');}
function batchEligible(r){const st=payRowState(r);return !st.locked&&st.balance!=null&&st.balance>0&&(batchKind==='SETTLEMENT'? !batchBlocked.has(r.driver)&&r.routeStatus!=='NÃO EMBARCOU'&&String(r.date||'').slice(0,10)<=today():Number.isFinite(Number(r.advance))&&Math.min(st.balance,Number(r.advance)-st.paid)>0);}
function batchSuggested(r){const st=payRowState(r);return batchKind==='SETTLEMENT'?st.balance:Math.round(Math.max(0,Math.min(st.balance,Number(r.advance||0)-st.paid))*100)/100;}
function batchBuild(reset=false){const bounds=batchKind==='SETTLEMENT'?[$('batch-start').value,$('pay-batch-cutoff').value]:batchWeekBounds($('pay-batch-week').value);if(!bounds||!bounds[0]||!bounds[1]||bounds[0]>bounds[1]){batchGroups=[];batchSelection.clear();batchRender();return;}const cutoff=$('pay-batch-cutoff').value;const dateTo=cutoff&&cutoff<bounds[1]?cutoff:bounds[1];const groups=new Map();for(const r of paymentCandidates){const date=String(r.date||'').slice(0,10);if(date<bounds[0]||date>dateTo||!batchEligible(r)||!String(r.driver||'').trim())continue;if(!groups.has(r.driver))groups.set(r.driver,[]);groups.get(r.driver).push(r);}batchGroups=[...groups].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'));const old=batchSelection;batchSelection=new Map();for(const [,rows] of batchGroups)for(const r of rows){const key=payKey(r);batchSelection.set(key,!reset&&old.has(key)?old.get(key):{selected:true,amount:batchSuggested(r)});}batchRender();}
function batchRender(){const root=$('pay-batch-drivers');const expanded=new Set([...root.querySelectorAll('details[open]')].map(x=>x.dataset.driver));root.replaceChildren();let drivers=0,routes=0,total=0;for(const [name,rows] of batchGroups){const selected=rows.filter(r=>batchSelection.get(payKey(r))?.selected);if(selected.length)drivers++;routes+=selected.length;total+=selected.reduce((n,r)=>n+Number(batchSelection.get(payKey(r)).amount||0),0);const section=document.createElement('details');section.className='pay-batch-driver';section.dataset.driver=name;section.open=expanded.has(name);const summary=document.createElement('summary');summary.textContent=name+' · '+selected.length+'/'+rows.length+' rotas · '+payCurrency(selected.reduce((n,r)=>n+Number(batchSelection.get(payKey(r)).amount||0),0));const driverCheck=document.createElement('input');driverCheck.type='checkbox';driverCheck.checked=selected.length===rows.length;driverCheck.indeterminate=selected.length>0&&selected.length<rows.length;driverCheck.setAttribute('aria-label','Selecionar '+name);driverCheck.onclick=e=>e.stopPropagation();driverCheck.onchange=()=>{for(const r of rows)batchSelection.get(payKey(r)).selected=driverCheck.checked;batchRender();};summary.prepend(driverCheck);section.append(summary);if(batchKind==='SETTLEMENT'){const bounds=[$('batch-start').value,$('pay-batch-cutoff').value];const scope=paymentCandidates.filter(r=>r.driver===name&&String(r.date||'').slice(0,10)>=bounds[0]&&String(r.date||'').slice(0,10)<=bounds[1]);const a=payAggregate(scope);const info=document.createElement('div');info.className='closing-batch-summary';for(const [label,value] of [['Total bruto',a.due],['Adiantamento pago',a.paid],['Quitações pagas',a.settled],['Saldo a pagar',a.balance]]){const item=document.createElement('div');const small=document.createElement('small');small.textContent=label;const strong=document.createElement('strong');strong.textContent=payCurrency(value);item.append(small,strong);info.append(item);}if(a.unknown){const warn=document.createElement('p');warn.textContent='Atenção: '+a.unknown+' rota(s) sem valor definido. Totais parciais.';info.append(warn);}section.append(info);}const all=document.createElement('button');all.type='button';all.className='secondary';all.textContent=selected.length===rows.length?'Desmarcar motorista':'Selecionar motorista';all.onclick=()=>{for(const r of rows){const item=batchSelection.get(payKey(r));item.selected=selected.length!==rows.length;}batchRender();};section.append(all);const tableEl=document.createElement('table');tableEl.className='payment-table';tableEl.innerHTML='<thead><tr><th>Incluir</th><th>Plano</th><th>Data</th><th>Saldo</th><th>Valor a pagar (R$)</th></tr></thead>';const tbody=document.createElement('tbody');for(const r of rows){const item=batchSelection.get(payKey(r));const tr=document.createElement('tr');const check=document.createElement('input');check.type='checkbox';check.checked=item.selected;check.onchange=()=>{item.selected=check.checked;batchRender();};const amount=document.createElement('input');amount.type='number';amount.min='0.01';amount.step='0.01';amount.max=String(payRowState(r).balance);amount.value=String(item.amount);amount.onchange=()=>{item.amount=Number(amount.value);batchRender();};for(const value of [check,r.plan,billingBR(r.date),payCurrency(payRowState(r).balance),amount]){const td=document.createElement('td');if(value instanceof HTMLElement)td.append(value);else td.textContent=String(value);tr.append(td);}tbody.append(tr);}tableEl.append(tbody);section.append(tableEl);root.append(section);} $('pay-batch-kpis').textContent=drivers+' motoristas · '+routes+' rotas · '+payCurrency(total);if(!batchGroups.length)root.textContent='Nenhuma rota elegível no período. Consulte o faturamento com datas abrangentes antes de abrir esta central.';}
function batchItems(){const result=[];for(const [driver,rows] of batchGroups){const items=[];for(const r of rows){const v=batchSelection.get(payKey(r));if(!v?.selected)continue;const st=payRowState(r);if(!batchEligible(r)||!Number.isFinite(v.amount)||v.amount<=0||v.amount>st.balance+.001)throw new Error('Valor inválido para a rota '+r.plan);items.push({route_id:Number(r.routeId),plan:r.plan,route_date:r.date,driver:r.driver,amount:Math.round(v.amount*100)/100,total_due:st.due});}if(items.length)result.push({driver,items});}return result;}
function batchSetup(kind){batchKind=kind;batchSent=false;batchBlocked.clear();batchGroups=[];batchSelection.clear();const t=today();$('pay-batch-title').textContent=kind==='SETTLEMENT'?'Fechamento de fretes em lote':'Fechamento semanal de adiantamentos';$('batch-week-field').hidden=kind==='SETTLEMENT';$('batch-start-field').hidden=kind!=='SETTLEMENT';$('pay-batch-week').value=batchIsoWeek(t);$('pay-batch-cutoff').value=t;$('pay-batch-paydate').value=t;$('pay-batch-error').textContent='';$('pay-batch-submit').disabled=false;}
$('pay-batch-open').onclick=()=>{batchSetup('ADVANCE');$('pay-batch-modal').classList.remove('hidden');batchBuild(true);};
$('people-add').onclick=()=>{try{requireFinanceOwner();window.open('pessoas.html#lancar','_blank','noopener')}catch(e){alert(e.message)}};$('people-nav').onclick=$('people-local').onclick=()=>{try{requireFinanceOwner();window.open('pessoas.html','_blank','noopener')}catch(e){alert(e.message)}};$('settlement-batch-open').onclick=async()=>{const btn=$('settlement-batch-open');btn.disabled=true;try{requireFinanceOwner();await payLoadRecords();const requests=await rpc('pcd_finance_request_list');if(!Array.isArray(requests))throw Error('Não foi possível verificar solicitações abertas.');batchSetup('SETTLEMENT');batchBlocked=new Set(requests.filter(x=>x.status==='PENDING').map(x=>x.driver_name));const dates=paymentCandidates.map(r=>String(r.date||'').slice(0,10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<=today()).sort();$('batch-start').value=dates[0]||today();$('pay-batch-cutoff').value=dates.at(-1)||today();$('payment-modal').classList.add('hidden');$('pay-batch-modal').classList.remove('hidden');batchBuild(true);$('pay-batch-error').textContent=batchBlocked.size?'Por segurança, motoristas com solicitação aberta ficam fora do lote: '+[...batchBlocked].join(', '):'';}catch(e){$('payment-export-error').textContent=e.message;}finally{btn.disabled=false;}};
$('pay-batch-close').onclick=()=>{if(!batchBusy)$('pay-batch-modal').classList.add('hidden');};
for(const id of ['pay-batch-week','pay-batch-cutoff','batch-start'])$(id).onchange=()=>{if(!batchBusy&&!batchSent)batchBuild(true);};
$('pay-batch-all').onclick=()=>{for(const item of batchSelection.values())item.selected=true;batchRender();};$('pay-batch-none').onclick=()=>{for(const item of batchSelection.values())item.selected=false;batchRender();};
function batchFreeze(value){batchBusy=value;for(const el of $('pay-batch-modal').querySelectorAll('input,button'))el.disabled=value; if(!value&&batchSent)$('pay-batch-submit').disabled=true;}
$('pay-batch-submit').onclick=async()=>{if(batchBusy||batchSent)return;const error=$('pay-batch-error');let groups;try{groups=batchItems();}catch(e){error.textContent=e.message;return;}const date=$('pay-batch-paydate').value;if(!groups.length||!date){error.textContent='Selecione rotas e informe a previsão de pagamento.';return;}const total=groups.flatMap(g=>g.items).reduce((n,x)=>n+x.amount,0);if(!confirm('Gerar '+groups.length+' solicitações, total '+payCurrency(total)+'? Nenhum pagamento será realizado.'))return;batchFreeze(true);let ok=0;const done=[];try{if(batchKind==='SETTLEMENT'){const requests=await rpc('pcd_finance_request_list');if(!Array.isArray(requests))throw Error('Não foi possível verificar solicitações abertas.');const blocked=new Set(requests.filter(x=>x.status==='PENDING').map(x=>x.driver_name));if(groups.some(g=>blocked.has(g.driver)))throw Error('Há nova solicitação aberta. Feche e reabra o lote.');await payLoadRecords();for(const g of groups)for(const item of g.items){const r=paymentCandidates.find(x=>Number(x.routeId)===item.route_id);if(!r||!batchEligible(r)||item.amount>payRowState(r).balance+.001||Number(item.total_due)!==Number(payRowState(r).due))throw Error('Saldo alterado na rota '+item.plan);}}for(const g of groups){const res=await rpc('pcd_finance_request_create',{p_kind:batchKind,p_expected_on:date,p_items:g.items});ok++;done.push(g.driver+' #'+res.id);}error.textContent='Geradas '+ok+' solicitações: '+done.join(', ')+'. Consulte Contas a Pagar.';}catch(e){error.textContent='Confirmadas '+ok+' de '+groups.length+'. '+done.join(', ')+'. '+e.message+' Confira Contas a Pagar antes de repetir.';}finally{batchSent=true;batchFreeze(false);}};
async function batchLoadZip(){if(window.JSZip)return window.JSZip;await paymentPdfScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');if(!window.JSZip)throw Error('Biblioteca ZIP indisponível.');return window.JSZip;}
$('pay-batch-pdfs').onclick=async()=>{if(batchBusy)return;const error=$('pay-batch-error');let groups;try{groups=batchItems();if(!groups.length)throw Error('Selecione rotas.');}catch(e){error.textContent=e.message;return;}const date=$('pay-batch-paydate').value;if(!date){error.textContent='Informe a previsão de pagamento.';return;}const snapshots=groups.map(g=>({driver:g.driver,selectedItems:g.items.map(item=>{const r=paymentCandidates.find(x=>Number(x.routeId)===item.route_id);return {r:{...r},st:payRowState(r),amount:item.amount};})}));batchFreeze(true);try{if(!await paymentPdfReady())throw Error('Bibliotecas PDF indisponíveis.');const JSZip=await batchLoadZip(),zip=new JSZip();for(const [i,g] of snapshots.entries()){const {doc,filename}=buildPaymentPdf({api:window.jspdf,...g,paymentMode:batchKind,paymentDate:date});zip.file(String(i+1).padStart(3,'0')+'_'+filename,doc.output('arraybuffer'));}const blob=await zip.generateAsync({type:'blob'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='INNOVA_'+batchKind+'_'+date+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);}catch(e){error.textContent=e.message;}finally{batchFreeze(false);}};
let payCurrentRequest=null;
const payFmt=n=>payCurrency(Number(n)||0);
function payKpis(root,labels){root.innerHTML=labels.map(([k,v])=>`<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('');}
async function payLoadReceipts(id){return await rpc('pcd_finance_payment_list',{p_request_id:Number(id)});}
async function payReceiptOpen(req){$('pay-receipt-save').disabled=false;
 payCurrentRequest=req;$('pay-receipt-modal').classList.remove('hidden');$('pay-receipt-error').textContent='';$('pay-receipt-date').value=today();$('pay-receipt-file').value='';$('pay-receipt-later').checked=false;
 $('pay-receipt-subtitle').textContent=`Solicitação nº ${req.id} · ${req.driver_name}`;
 await payReceiptRefresh();
}
async function payReceiptRefresh(){
 const req=payCurrentRequest;if(!req)return;
 const payments=await payLoadReceipts(req.id);const paid=payments.filter(x=>!x.voided_at).reduce((n,x)=>n+Number(x.amount),0);
 const balance=Math.max(0,Number(req.total_amount)-paid);
 payKpis($('pay-receipt-balances'),[['Solicitado',payFmt(req.total_amount)],['Pago',payFmt(paid)],['Saldo',payFmt(balance)]]);
 $('pay-receipt-amount').value=balance>0?balance.toFixed(2):'';
 $('pay-receipt-save').disabled=balance<.01||req.status!=='PENDING';
 const t=document.createElement('table');t.className='payment-table';t.innerHTML='<thead><tr><th>Data</th><th>Valor</th><th>Forma</th><th>Situação</th><th>Comprovante</th></tr></thead>';
 const tb=document.createElement('tbody');
 for(const x of payments){const tr=document.createElement('tr');for(const v of [billingBR(x.paid_on),payFmt(x.amount),x.method,x.voided_at?'Estornado':'Confirmado']){const td=document.createElement('td');td.textContent=v;tr.append(td);}
 const td=document.createElement('td');const b=document.createElement('button');b.className='secondary';
 if(x.receipt_path){b.textContent='Visualizar';b.onclick=async()=>{try{const {data,error}=await db.storage.from('pcd-payment-receipts').createSignedUrl(x.receipt_path,60);if(error)throw error;window.open(data.signedUrl,'_blank','noopener');}catch(e){$('pay-receipt-error').textContent=e.message;}};}
 else{b.textContent='Anexar comprovante';b.onclick=async()=>{const fileInput=document.createElement('input');fileInput.type='file';fileInput.accept='.pdf,.jpg,.jpeg,.png';fileInput.onchange=async()=>{const file=fileInput.files?.[0];if(!file)return;try{if(file.size>10*1024*1024||!['application/pdf','image/jpeg','image/png'].includes(file.type))throw Error('Arquivo inválido (máximo 10 MB).');const {data:auth}=await db.auth.getUser();if(!auth?.user?.id)throw Error('Sessão expirada.');const ext=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg';const path=`${auth.user.id}/${req.id}/${crypto.randomUUID()}.${ext}`;const upload=await db.storage.from('pcd-payment-receipts').upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;try{await rpc('pcd_finance_payment_attach_receipt',{p_payment_id:Number(x.id),p_receipt_path:path});}catch(e){await db.storage.from('pcd-payment-receipts').remove([path]);throw e;}await payReceiptRefresh();}catch(e){$('pay-receipt-error').textContent='Não foi possível anexar: '+e.message;}};fileInput.click();};}
 td.append(b);tr.append(td);tb.append(tr);}
 t.append(tb);$('pay-receipt-history').replaceChildren(t);
}
$('pay-receipt-later').onchange=()=>{$('pay-receipt-file').disabled=$('pay-receipt-later').checked;$('pay-receipt-file-label').textContent=$('pay-receipt-later').checked?'Comprovante poderá ser anexado posteriormente':'Comprovante (PDF, JPG, PNG; até 10 MB)';};
$('pay-receipt-close').onclick=()=>$('pay-receipt-modal').classList.add('hidden');
$('pay-receipt-save').onclick=async()=>{
 const req=payCurrentRequest,btn=$('pay-receipt-save'),err=$('pay-receipt-error');err.textContent='';
 const amount=Number($('pay-receipt-amount').value),date=$('pay-receipt-date').value,file=$('pay-receipt-file').files[0],later=$('pay-receipt-later').checked;
 if(!date||!Number.isFinite(amount)||amount<=0){err.textContent='Informe data e valor válido.';return;}
 if(!later&&(!file||file.size>10*1024*1024||!['application/pdf','image/jpeg','image/png'].includes(file.type))){err.textContent='Anexe um PDF, JPG ou PNG de até 10 MB, ou marque Adicionar comprovante depois.';return;}
 if(!confirm(`Confirmar baixa de ${payFmt(amount)} na solicitação nº ${req.id}?`))return;
 btn.disabled=true;let path=null;let uploaded=false;let recorded=false;
 try{
  const {data:auth}=await db.auth.getUser();if(!auth?.user?.id)throw Error('Sessão expirada.');
  if(!later){const ext=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg';
  path=`${auth.user.id}/${req.id}/${crypto.randomUUID()}.${ext}`;
  const upload=await db.storage.from('pcd-payment-receipts').upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;uploaded=true;}
  await rpc('pcd_finance_payment_record',{p_request_id:Number(req.id),p_amount:amount,p_paid_on:date,p_method:$('pay-receipt-method').value,p_reference:$('pay-receipt-reference').value||null,p_receipt_path:path});recorded=true;
  message(later?'Pagamento registrado; comprovante pendente.':'Pagamento registrado com comprovante.');try{await loadBilling();await payReceiptRefresh();await payQueueOpen();}catch(refreshError){err.textContent='Pagamento registrado. Falha ao atualizar a consulta: '+refreshError.message;btn.disabled=true;return;}
 }catch(e){
  let cleanup='';
  if(uploaded&&!recorded){
   try{const removed=await db.storage.from('pcd-payment-receipts').remove([path]);cleanup=removed.error?' · Comprovante possivelmente armazenado; confira o Storage antes de tentar novamente.':' · Comprovante desta tentativa removido.';}
   catch(_){cleanup=' · Confira o Storage antes de tentar novamente.';}
  }
  err.textContent=(recorded?'Pagamento registrado; falha na atualização: ':'Baixa não concluída: ')+e.message+cleanup;
 }
 finally{btn.disabled=recorded;}
};
let cpData=[],cpTotals=new Map(),cpReady=false,cpGeneration=0;
const cpLabels={waiting:'Pendente',partial:'Pagamento parcial',paid:'Solicitação liquidada',cancelled:'Cancelada',other:'Outra situação'};
function cpDisplayStatus(req,paid){const state=cpState(req,paid);if(req.kind==='ADVANCE'&&paid>0&&state!=='cancelled')return 'Adiantamento';return cpLabels[state];}
function cpState(req,paid){if(req.status==='CANCELLED')return 'cancelled';if(req.status==='PAID'||Number(req.total_amount)-paid<.01)return 'paid';if(req.status==='PENDING')return paid>0?'partial':'waiting';return 'other';}
let cpSort=0,cpAsc=false,cpBusy=false;const cpSelected=new Set();
function cpRender(){
 if(!cpReady||cpBusy)return;
 const root=$('pay-queue-table'),totals=cpTotals;
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const q=norm($('cp-search').value),kind=$('cp-kind').value,statusFilter=$('cp-status').value,branch=$('cp-branch').value,from=$('cp-from').value,to=$('cp-to').value;
 const filtered=cpData.filter(req=>{const status=cpState(req,totals.get(Number(req.id))||0),date=String(req.expected_on||'').slice(0,10);return (!branch||req.branch_code===branch)&&(!q||norm(req.driver_name).includes(q)||String(req.id).includes(q))&&(!kind||(kind==='ADVANCE'?req.kind==='ADVANCE':req.kind!=='ADVANCE'))&&(!statusFilter||(statusFilter==='open'?['waiting','partial'].includes(status):status===statusFilter))&&(!from||date&&date>=from)&&(!to||date&&date<=to);});
 const active=filtered.filter(x=>x.status==='PENDING'),paid=x=>totals.get(Number(x.id))||0;
 payKpis($('pay-queue-summary'),[['Solicitações ativas',String(active.length)],['Total pago (filtro)',payFmt(filtered.reduce((n,x)=>n+paid(x),0))],['Saldo pendente (filtro)',payFmt(active.reduce((n,x)=>n+Math.max(0,Number(x.total_amount)-paid(x)),0))]]);
 $('cp-count').textContent=`${filtered.length} de ${cpData.length} solicitações · totais conforme filtros`;
 root.replaceChildren();if(!filtered.length){root.textContent='Nenhuma solicitação para os filtros selecionados.';return;}
 const branchLabel=r=>({SUMARE:'Sumaré',LONDRINA:'Londrina',MISTA:'Mista (histórico)',SEM_FILIAL:'Sem filial'})[r.branch_code]||'Sem filial';
 const labels=['Nº','Motorista','Filial','Tipo','Previsto','Rotas','Solicitado','Valor pago','Saldo da solicitação','Situação da solicitação'];const value=r=>[Number(r.id),r.driver_name,branchLabel(r),r.kind==='ADVANCE'?'Adiantamento':'Fechamento',r.expected_on,Number(r.route_count),Number(r.total_amount),paid(r),r.status==='CANCELLED'?null:Math.max(0,Number(r.total_amount)-paid(r)),cpDisplayStatus(r,paid(r))][cpSort];
 filtered.sort((a,b)=>{const x=value(a),y=value(b);if(x==null)return y==null?0:1;if(y==null)return -1;return (cpAsc?1:-1)*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'pt-BR',{numeric:true}));});
  const t=document.createElement('table');t.className='payment-table';t.innerHTML='<thead><tr><th>Nº</th><th>Motorista</th><th>Filial</th><th>Tipo</th><th>Previsto</th><th>Rotas</th><th>Solicitado</th><th>Valor pago</th><th>Saldo da solicitação</th><th>Situação da solicitação</th><th>Ação</th></tr></thead>';
  const body=document.createElement('tbody');
  const eligible=filtered.filter(r=>r.status==='PENDING'&&Number(r.total_amount)-paid(r)>=.01);const allowed=new Set(eligible.map(r=>Number(r.id)));for(const id of cpSelected)if(!allowed.has(id))cpSelected.delete(id);
  for(const req of filtered){
   const paid=totals.get(Number(req.id))||0,balance=Math.max(0,Number(req.total_amount)-paid);
   const status=cpDisplayStatus(req,paid);
   const tr=document.createElement('tr');
   for(const v of [req.id,req.driver_name,branchLabel(req),req.kind==='ADVANCE'?'Adiantamento':'Fechamento',billingBR(req.expected_on),req.route_count,payFmt(req.total_amount),payFmt(paid),req.status==='CANCELLED'?'—':payFmt(balance),status]){const td=document.createElement('td');td.textContent=String(v??'');tr.append(td);}
   const td=document.createElement('td');td.className='pay-row-actions';
   const view=document.createElement('button');view.type='button';view.className='secondary';view.textContent=balance>.001&&req.status==='PENDING'?'Baixar / Histórico':'Histórico';view.onclick=()=>payReceiptOpen(req).catch(e=>$('pay-queue-error').textContent=e.message);td.append(view);
   if(req.status==='PENDING'&&paid<.001){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Cancelar';b.onclick=async()=>{if(!confirm('Cancelar solicitação nº '+req.id+'?'))return;b.disabled=true;try{await rpc('pcd_finance_request_cancel',{p_request_id:Number(req.id)});await payQueueOpen();}catch(e){$('pay-queue-error').textContent=e.message;b.disabled=false;}};td.append(b);}
   tr.append(td);const pick=tr.insertCell(0);const cb=document.createElement('input');cb.type='checkbox';cb.checked=cpSelected.has(Number(req.id));cb.disabled=!allowed.has(Number(req.id));cb.setAttribute('aria-label','Selecionar solicitação '+req.id);cb.onchange=()=>{if(cb.checked)cpSelected.add(Number(req.id));else cpSelected.delete(Number(req.id));cpRender();};pick.append(cb);tr.dataset.cpStatus=cpState(req,paid);body.append(tr);
  }
  t.append(body);
 const toolbar=document.createElement('div');toolbar.className='closing-sort-toolbar cp-sort-toolbar';const label=document.createElement('label');label.textContent='Ordenar por';const select=document.createElement('select');labels.forEach((v,i)=>select.add(new Option(v,String(i))));select.value=String(cpSort);select.onchange=()=>{cpSort=Number(select.value);cpAsc=true;cpRender();};label.append(select);const direction=document.createElement('button');direction.type='button';direction.className='secondary';direction.textContent=cpAsc?'Crescente ↑':'Decrescente ↓';direction.onclick=()=>{cpAsc=!cpAsc;cpRender();};toolbar.append(label,direction);
 Array.from(t.tHead.rows[0].cells).slice(0,labels.length).forEach((th,i)=>{const b=document.createElement('button');b.type='button';b.className='closing-sort-header';b.textContent=labels[i]+(cpSort===i?(cpAsc?' ↑':' ↓'):' ↕');th.setAttribute('aria-sort',cpSort===i?(cpAsc?'ascending':'descending'):'none');b.onclick=()=>{if(cpSort===i)cpAsc=!cpAsc;else{cpSort=i;cpAsc=true;}cpRender();};th.replaceChildren(b);});
 const pickHead=document.createElement('th');const all=document.createElement('input');all.type='checkbox';all.checked=eligible.length>0&&eligible.every(r=>cpSelected.has(Number(r.id)));all.setAttribute('aria-label','Selecionar todas as solicitações abertas');all.onchange=()=>{cpSelected.clear();if(all.checked)eligible.forEach(r=>cpSelected.add(Number(r.id)));cpRender();};pickHead.append(all);t.tHead.rows[0].prepend(pickHead);
 const chosen=eligible.filter(r=>cpSelected.has(Number(r.id)));const sum=chosen.reduce((n,r)=>n+Math.max(0,Number(r.total_amount)-paid(r)),0);
 const batch=document.createElement('button');batch.type='button';batch.textContent='Baixar selecionados ('+chosen.length+') · '+payFmt(sum);batch.disabled=!chosen.length;batch.onclick=async()=>{if(cpBusy)return;const date=prompt('Data efetiva dos pagamentos (AAAA-MM-DD)',today());if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return;const method=prompt('Forma de pagamento: PIX, TED, TRANSFERÊNCIA ou OUTRO','PIX');if(!['PIX','TED','TRANSFERÊNCIA','OUTRO'].includes(method))return;if(!confirm('Confirmar que '+chosen.length+' pagamentos já foram efetuados, total '+payFmt(sum)+'? Comprovantes serão anexados depois. Nenhuma transferência bancária será realizada.'))return;cpBusy=true;root.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);let done=0;const errors=[];try{for(const r of chosen){try{const current=await payLoadReceipts(r.id);const actual=current.filter(x=>!x.voided_at).reduce((n,x)=>n+Number(x.amount),0);const amount=Math.round((Number(r.total_amount)-actual)*100)/100;const expected=Math.round((Number(r.total_amount)-paid(r))*100)/100;if(amount!==expected||amount<=0)throw Error('Saldo alterado; confira novamente');await rpc('pcd_finance_payment_record',{p_request_id:Number(r.id),p_amount:amount,p_paid_on:date,p_method:method,p_reference:null,p_receipt_path:null});done++;cpSelected.delete(Number(r.id));}catch(e){errors.push(r.id+': '+e.message);}}}finally{cpBusy=false;await payQueueOpen();$('pay-queue-error').textContent=done+' baixa(s) registrada(s). '+errors.join(' | ');}};
 const exportBtn=document.createElement('button');exportBtn.type='button';exportBtn.className='secondary';exportBtn.textContent='Exportar CSV';exportBtn.onclick=()=>{const quote=v=>'"'+String(v??'').replace(/"/g,'""').replace(/^[=+@-]/,m=>"'"+m)+'"';const lines=[labels,...filtered.map(r=>[r.id,r.driver_name,branchLabel(r),r.kind,billingBR(r.expected_on),r.route_count,Number(r.total_amount).toFixed(2).replace('.',','),paid(r).toFixed(2).replace('.',','),r.status==='CANCELLED'?'':Math.max(0,Number(r.total_amount)-paid(r)).toFixed(2).replace('.',','),cpDisplayStatus(r,paid(r))])];const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(x=>x.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='contas-a-pagar.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};toolbar.append(batch,exportBtn);root.append(toolbar,t);
}
async function payQueueOpen(){
 requireFinanceOwner();const queue=$('pay-queue-modal');const standalone=tab==='accounts-payable';queue.classList.toggle('cp-standalone',standalone);if(standalone)$('panel-accounts-payable').append(queue);else $('main').append(queue);queue.classList.remove('hidden');$('pay-queue-error').textContent='';
 const generation=++cpGeneration,root=$('pay-queue-table');cpReady=false;root.textContent='Carregando solicitações…';$('pay-queue-summary').replaceChildren();$('cp-count').textContent='';
 try{const [data,payments]=await Promise.all([rpc('pcd_finance_request_list'),rpc('pcd_finance_payment_totals')]);if(generation!==cpGeneration)return;cpData=data||[];cpTotals=new Map((payments||[]).map(x=>[Number(x.request_id),Number(x.paid_amount)]));cpReady=true;cpRender();}
 catch(e){if(generation!==cpGeneration)return;root.textContent='';$('pay-queue-error').textContent=e.message;}
}
for(const id of ['cp-search','cp-branch','cp-kind','cp-status','cp-from','cp-to'])$(id).addEventListener(id==='cp-search'?'input':'change',cpRender);
$('cp-clear').onclick=()=>{for(const id of ['cp-search','cp-branch','cp-kind','cp-status','cp-from','cp-to'])$(id).value='';cpRender();};
$('cp-refresh').onclick=payQueueOpen;
$('pay-queue-open').onclick=payQueueOpen;
$('pay-queue-close').onclick=()=>{$('pay-queue-modal').classList.add('hidden');if(tab==='accounts-payable'){showTab('billing');return;}loadBilling().catch(e=>message('Falha ao atualizar faturamento: '+e.message,true));};
let billingSortIndex=null,billingSortAsc=true;
let billingSnapshot=null,billingInFlight=null,billingWrites=0;
async function loadBilling(local=false){requireFinanceOwner();if($('billing-branch-wrap'))renderBranchButtons('billing');if(!$('billing-quick-search')){const wrap=homeNode('div','');wrap.style.cssText='display:grid;gap:8px;margin:10px 0';const input=homeNode('input','');input.id='billing-quick-search';input.placeholder='Buscar agregado, placa ou plano';input.setAttribute('aria-label',input.placeholder);const open=homeNode('button','secondary','Em aberto');open.type='button';const all=homeNode('button','secondary','Todos');all.type='button';const row=homeNode('div','row');row.append(open,all);wrap.append(input,row);$('billing-branch-wrap').after(wrap);const apply=()=>{billingPage=0;if(billingSnapshot&&!billingWrites&&!billingInFlight)renderBillingSnapshot(billingSnapshot);};input.oninput=apply;const sel=$('billing-payment-status');if(!sel.querySelector('[value=open]'))sel.add(new Option('Em aberto','open'));open.onclick=()=>{sel.value='open';apply();};all.onclick=()=>{sel.value='';apply();};}
 if(billingWrites)throw Error('Aguarde o salvamento do adicional e tente novamente.');
 if(billingInFlight){await billingInFlight;return loadBilling(local);}
 if(local===true&&billingSnapshot&&Date.now()-billingSnapshot.at<30000){renderBillingSnapshot(billingSnapshot);return;}
 billingSnapshot=null;
 billingInFlight=buildBillingSnapshot();
 try{await billingInFlight;}finally{billingInFlight=null;}
}
async function buildBillingSnapshot(){requireFinanceOwner();
 const dateFrom=$('billing-date-from')?.value||'',dateTo=$('billing-date-to')?.value||'';if(dateFrom&&dateTo&&dateFrom>dateTo)throw Error('A data inicial deve ser anterior ou igual à data final.');
 const search='',date=null; // Filtros financeiros aplicados após consolidação.
 // Consolidar o conjunto filtrado inteiro, não somente a página visível.
 const [data,continuityResult]=await Promise.all([v13FetchAll(search),db.from('pcd_route_continuities').select('route_id,responsibility,action').limit(10000),financeGetParams(),billingGetCosts(),billingLoadAdditions(),payLoadRecords()]);
 billingTotal=data.length;
 const {data:continuityRows,error:continuityError}=continuityResult;
 if(continuityError)throw Error('Não foi possível consultar as regras financeiras da continuidade: '+continuityError.message);
 const continuityByRoute=new Map((continuityRows||[]).map(x=>[Number(x.route_id),x]));
 const missingContinuities=data.filter(x=>x.parent_route_id!=null&&['CONTINUIDADE','TRANSFERENCIA'].includes(String(x.duplicate_kind||'').toUpperCase())&&!continuityByRoute.has(Number(x.id)));
 if(missingContinuities.length)throw Error('Há rotas derivadas sem classificação financeira. Faturamento bloqueado para evitar duplicidade.');

 const billingTotalEl=$('billing-total');if(billingTotalEl)billingTotalEl.textContent=billingTotal;
 const readRates=async(table,columns)=>{const rows=[];for(let offset=0;;offset+=1000){const {data,error}=await db.from(table).select(columns).range(offset,offset+999);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)return rows;}};
 const [notes,driverProfiles,cityRates,tollRates]=await Promise.all([billingInvoices(data.map(r=>r.plan_number)),billingDriverProfiles(date||data[0]?.route_date||data[0]?.loading_on),readRates('pcd_billing_city_rates','city,band,vehicle_profile,freight_payable,revenue_reference,distance_km'),readRates('pcd_billing_tolls','city,amount')]);
 const invoiceValues=new Map(),invoiceKeys=new Map();
 for(const n of notes){
  const plan=String(n.plan_number||'');
  if(!invoiceKeys.has(plan))invoiceKeys.set(plan,new Set());
  const key=String(n.customer_code||'')+'|'+String(n.invoice_number||'');
  if(invoiceKeys.get(plan).has(key))continue;
  invoiceKeys.get(plan).add(key);
  const value=n.invoice_value==null?null:Number(n.invoice_value);
  if(value!==null&&Number.isFinite(value)){const previous=invoiceValues.get(plan)||{sum:0,count:0};previous.sum+=value;previous.count++;invoiceValues.set(plan,previous);}
 }
 const invoiceCities=new Map();for(const n of notes){const k=String(n.plan_number||'');if(!invoiceCities.has(k))invoiceCities.set(k,new Set());if(n.city)invoiceCities.get(k).add(billingNorm(n.city));}
 const cities=[...new Set([...notes.map(n=>billingNorm(n.city)),...data.map(r=>billingNorm(r.city))].filter(Boolean))];
 
 const driversByPlate=new Map(driverProfiles.filter(x=>x.plate).map(x=>[billingNorm(x.plate).replace(/[^A-Z0-9]/g,''),x]));
 const driversByName=new Map(driverProfiles.filter(x=>x.name).map(x=>[billingNorm(x.name),x]));
 const exceptions=[];
 const rateIndex=new Map(),tollIndex=new Map();
 for(const x of cityRates){const k=billingCityKey(x.city)+'|'+billingNorm(x.vehicle_profile);if(!rateIndex.has(k))rateIndex.set(k,[]);rateIndex.get(k).push(x);}
 for(const x of tollRates){const k=billingCityKey(x.city);if(!tollIndex.has(k))tollIndex.set(k,[]);tollIndex.get(k).push(x);}
 const supplier='';if(supplier){const {data:ee,error}=await db.from('pcd_billing_supplier_rates').select('supplier_name,vehicle_profile,band,amount,effective_from,effective_until').eq('supplier_name',supplier).limit(500);if(error)throw error;exceptions.push(...(ee||[]));}
 $('billing-rates-status').textContent=cityRates.length?'Disponível':'Sem correspondência';$('billing-tolls-status').textContent=tollRates.length?'Disponível':'Sem correspondência';
 const londrinaRows=data.some(r=>r.branch_code==='LONDRINA')?await rpc('pcd_core_londrina_finance_list'):[];
 const londrinaTerms=new Map((londrinaRows||[]).map(x=>[String(x.route_id),x]));
 let londrinaTariffs=[];if(londrinaRows.length){try{londrinaTariffs=(await rpc('pcd_core_londrina_tariff_preview')).rows||[];}catch(e){console.warn('Prévia de Londrina indisponível',e.message);}}
 const grouped=new Map();for(const r of data){const key=r.parent_route_id!=null?'CONTINUIDADE|'+String(r.id):String(r.branch_code||'SUMARE')+'|'+String(r.plan_number)+'|'+String(r.route_date||r.loading_on||'')+'|'+String(r.vehicle_profile||'');if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r);}
 const result=[],metadata=[],summaryRows=[],filterFacts=[];for(const group of grouped.values()){
  const r=group[0],plan=String(r.plan_number),noteCities=[...(invoiceCities.get(plan)||[])],cityList=noteCities.length?noteCities:[...new Set(group.map(x=>billingNorm(x.city)).filter(Boolean))];
  const contractedProfile=billingNorm(r.vehicle_profile);
  const driver=driversByPlate.get(billingNorm(r.plate).replace(/[^A-Z0-9]/g,''))||driversByName.get(billingNorm(r.driver_name));
  const embarkedProfile=driver?.profile?billingNorm(driver.profile):null;
  const prof=embarkedProfile||contractedProfile;
  if(r.branch_code==='LONDRINA'){
   const id=String(r.id),dateKey=r.route_date||r.loading_on||'',terms=londrinaTerms.get(id)||{},tariffMatches=londrinaTariffs.filter(t=>String(t.plan_number)===plan&&String(t.loading_date).slice(0,10)===String(r.loading_on).slice(0,10)),tariff=tariffMatches.length===1?tariffMatches[0]:null;
   const weight=Number(r.gross_weight||0),deliveries=Number(r.delivery_count||0),goods=invoiceValues.get(plan)?.sum??null;
   const groupedSecondary=terms.group_secondary===true;
   const freight=terms.freight==null?null:Number(terms.freight),toll=terms.toll==null?null:Number(terms.toll),comp=terms.complement==null?null:Number(terms.complement),total=terms.payable==null?null:Number(terms.payable),advance=total==null?null:Math.round(((freight+comp)*.5+toll)*100)/100;
   const routeStatus=routeDisplayStatus(r),revenue=null,margin=null,revenuePreview=tariff?.status==='PREVIA_CALCULADA'&&tariff.tariff_reference!=null?Number(tariff.tariff_reference):null;
   result.push([plan,billingBR(dateKey),cityList.length,r.city||'—',tariff?.band??'—',billingKg(weight),billingMoney(goods),deliveries,r.driver_name||'—',r.plate||'—',embarkedProfile||'Não identificado',groupedSecondary?'Vinculado a '+terms.owner_plan:freight==null?'Negociar':billingMoney(freight),groupedSecondary?'Incluído no principal':toll==null?'Cadastrar pedágio':billingMoney(toll),billingMoney(comp),billingMoney(advance),billingMoney(0),billingMoney(total),tariff?.tariff_reference!=null?'Prévia '+billingMoney(tariff.tariff_reference):'Tarifa pendente','Pendente','Pendente','Pendente','—','—','—','—','Pendente','Pendente']);
   metadata.push({id,plan,branch:'LONDRINA',route:r,groupId:terms.group_id,groupedSecondary,ownerPlan:terms.owner_plan,freight,toll,city:r.city,details:cityList.map(city=>({city,band:null,distance:null})),revenue:null});
   filterFacts.push({driver:String(r.driver_name||''),year:Number(String(dateKey).slice(0,4)),month:Number(String(dateKey).slice(5,7)),day:Number(String(dateKey).slice(8,10)),profile:prof,margin,branch:'LONDRINA'});
   summaryRows.push({id,plan,branch:'LONDRINA',groupId:terms.group_id,groupedSecondary,ownerPlan:terms.owner_plan,routeStatus,city:r.city||'',routeId:r.id,date:dateKey,driver:String(r.driver_name||''),plate:String(r.plate||''),cpf:null,cityCount:cityList.length,weight,operationalWeight:r.gross_weight==null?null:weight,referenceKm:null,deliveries,goods,freight,toll,comp,advance,total,revenue,revenuePreview,icms:null,otherTaxes:null,totalTaxes:null,aver:null,adminCost:null,operatingCost:null,cteCost:null,margin});continue;
  }
  const matched=cityList.flatMap(city=>(rateIndex.get(billingCityKey(city)+'|'+contractedProfile)||[]).map(x=>({...x,routeCity:city})));
  const payRates=cityList.flatMap(city=>(rateIndex.get(billingCityKey(city)+'|'+prof)||[]).map(x=>({...x,routeCity:city}))); 
  matched.sort((x,y)=>Number(y.distance_km||0)-Number(x.distance_km||0)||Number(y.band)-Number(x.band));const decisive=matched[0];
  const dateKey=r.route_date||r.loading_on||'';
  const payableRate=decisive?payRates.filter(x=>Number(x.band)===Number(decisive.band)).sort((a,b)=>Number(b.distance_km||0)-Number(a.distance_km||0))[0]:null;
  const override=decisive?exceptions.filter(x=>billingNorm(x.vehicle_profile)===prof&&Number(x.band)===Number(decisive.band)&&(!dateKey||x.effective_from<=dateKey)&&(!x.effective_until||x.effective_until>=dateKey)).sort((a,b)=>String(b.effective_from).localeCompare(String(a.effective_from)))[0]:null;
  const cityTolls=decisive?(tollIndex.get(billingCityKey(decisive.routeCity))||[]):[];
  const toll=cityTolls.length?Number(cityTolls[0].amount)*billingTollMultiplier(prof):null;
  const freight=override?Number(override.amount):payableRate?Number(payableRate.freight_payable):null;
  const revenueBase=decisive?.revenue_reference==null?null:Number(decisive.revenue_reference);
  let revenue=revenueBase;
  const continuation=continuityByRoute.get(Number(r.id));
  if(continuation?.responsibility==='TRANSPORTADORA')revenue=0;
  const id=String(r.id||plan+'|'+dateKey),comp=billingComplements.get(id)||{amount:0,reason:''};
  const note=!noteCities.length?'Sem notas vinculadas — cidade operacional':matched.length!==cityList.length?'Cidade/perfil sem tabela':!decisive?'Cidade/perfil sem tabela':cityTolls.length>1&&new Set(cityTolls.map(x=>Number(x.amount))).size>1?'Pedágios divergentes':!cityTolls.length?'Pedágio sem referência':override?'Exceção fornecedor':'Tabela padrão';
  const details=cityList.map(city=>{const candidates=matched.filter(x=>x.routeCity===city).sort((a,b)=>Number(b.distance_km||0)-Number(a.distance_km||0)||Number(b.band)-Number(a.band));return {city,band:candidates[0]?.band??null,distance:candidates[0]?.distance_km??null};}).sort((a,b)=>Number(b.distance||0)-Number(a.distance||0)||Number(b.band||0)-Number(a.band||0));
  const weight=group.reduce((sum,x)=>sum+(Number(x.gross_weight)||0),0);
  const deliveries=group.reduce((sum,x)=>sum+(Number(x.delivery_count)||0),0);
  const icmsRate=financeRate('ICMS',dateKey);
  const averRate=financeRate('AVERBACAO',dateKey);
  const otherTaxRate=financeRate('OUTROS_TRIBUTOS',dateKey);
  const adminRate=billingCostRate('DESP_ADMIN',dateKey);
  const cteUnit=billingCostRate('EMISSAO_CTE',dateKey);
  const operatingRate=billingCostRate('DESP_OPER',dateKey);
  const goods=invoiceValues.get(plan)?.sum??null;
  // ICMS por dentro: tabela negociada representa frete líquido de ICMS.
  if(revenue!==null&&icmsRate!==null){if(icmsRate<0||icmsRate>=100)throw Error('Alíquota ICMS inválida para '+plan);revenue=Math.round(revenue/(1-icmsRate/100)*100)/100;}
  const icms=revenue==null||icmsRate==null?null:Math.round(revenue*icmsRate)/100;
  const aver=continuation?0:(goods==null||averRate==null?null:goods*averRate/100);
  const otherTaxes=revenue==null||otherTaxRate==null?null:revenue*otherTaxRate/100;
  const totalTaxes=icms==null||otherTaxes==null?null:icms+otherTaxes;
  const adminCost=revenue==null||adminRate==null?null:revenue*adminRate/100;
  const invoiceCount=invoiceKeys.get(plan)?.size??0;
  const cteCost=continuation?0:(cteUnit==null||!invoiceCount?null:cteUnit*invoiceCount);
  const operatingCost=revenue==null||operatingRate==null?null:revenue*operatingRate/100;
  const advance=freight==null||toll==null?null:(freight+Number(comp.amount||0))*0.5+toll;
  const total=freight==null||toll==null?null:freight+toll+Number(comp.amount||0);
  const margin=revenue==null||total==null||totalTaxes==null||aver==null||adminCost==null||operatingCost==null||cteCost==null?null:revenue-total-totalTaxes-aver-adminCost-operatingCost-cteCost;
  const marginPct=margin==null||revenue===0?null:margin/revenue*100;
  result.push([plan,billingBR(dateKey),cityList.length,decisive?.routeCity||'—',decisive?.band??'—',billingKg(weight),billingMoney(invoiceValues.get(plan)?.sum??null),deliveries,r.driver_name||'—',r.plate||'—',embarkedProfile||'Não identificado',billingMoney(freight),toll==null?'Cadastrar pedágio':billingMoney(toll),billingMoney(comp.amount),billingMoney(advance),billingMoney(0),billingMoney(total),billingMoney(revenue),billingMoney(icms),billingMoney(otherTaxes),billingMoney(totalTaxes),billingMoney(aver),billingMoney(operatingCost),billingMoney(adminCost),billingMoney(cteCost),billingMoney(margin),marginPct==null?'Pendente':marginPct.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%']);
  const profileDifference=embarkedProfile&&embarkedProfile!==contractedProfile&&freight!=null&&decisive?.freight_payable!=null?Math.max(0,Math.round((Number(decisive.freight_payable)-freight)*100)/100):0;
  metadata.push({id,freight,toll,plan,profileDifference,city:decisive?.routeCity||'',details,contractedProfile,embarkedProfile,revenue,totalTaxes,aver,adminCost,operatingCost,cteCost});
  filterFacts.push({driver:String(r.driver_name||''),year:Number(String(dateKey).slice(0,4)),month:Number(String(dateKey).slice(5,7)),day:Number(String(dateKey).slice(8,10)),profile:prof,margin});
  summaryRows.push({id,plan,routeStatus:routeDisplayStatus(r),city:decisive?.routeCity||'',routeId:r.id,date:dateKey,driver:String(r.driver_name||''),plate:String(r.plate||''),cpf:null,cityCount:continuation?(deliveries===1?1:null):cityList.length,weight,operationalWeight:group.every(x=>x.gross_weight!=null)?weight:null,referenceKm:continuation?null:(decisive?.distance_km??null),deliveries,goods,freight,toll,comp:Number(comp.amount||0),advance,total,revenue,icms,otherTaxes,totalTaxes,aver,adminCost,operatingCost,cteCost,margin});
 }
 // Preencher opções usando todas as rotas importadas, preservando seleções.
 const updateOptions=(id,values,format)=>{const el=$(id),selected=el.value;const previous=[...el.options].slice(0,1).map(o=>({value:o.value,text:o.textContent}));el.replaceChildren();for(const o of previous){const opt=document.createElement('option');opt.value=o.value;opt.textContent=o.text;el.append(opt);}for(const v of values){const opt=document.createElement('option');opt.value=String(v);opt.textContent=format?format(v):String(v);el.append(opt);}el.value=[...el.options].some(o=>o.value===selected)?selected:'';};
 updateOptions('billing-driver',[...new Set(filterFacts.map(x=>x.driver).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')));
 updateOptions('billing-year',[...new Set(filterFacts.map(x=>x.year).filter(Boolean))].sort((a,b)=>b-a));
 updateOptions('billing-profile',[...new Set(filterFacts.map(x=>x.profile).filter(Boolean))].sort());
 billingSnapshot={result,metadata,summaryRows,filterFacts,at:Date.now()};
 renderBillingSnapshot(billingSnapshot);
}

// Financial Experience 1.0 — contribuição direta preliminar, sem alterar pagamentos.
function londrinaDirectGroups(rows,allRows){
 const groups=new Map();
 const key=r=>r.groupId?'group:'+r.groupId:'route:'+r.id;
 for(const r of rows.filter(r=>r.branch==='LONDRINA')){
  const k=key(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
 }
 return [...groups].map(([k,items])=>{
  const all=allRows.filter(r=>r.branch==='LONDRINA'&&key(r)===k);
  const owners=all.filter(r=>!r.groupedSecondary);
  const owner=owners.length===1?owners[0]:null;
  const complete=all.length===items.length&&all.every(r=>items.some(i=>i.id===r.id));
  const valid=v=>v!=null&&Number.isFinite(Number(v))&&Number(v)>=0;
  const revenue=complete&&items.every(r=>valid(r.revenuePreview)&&Number(r.revenuePreview)>0)?items.reduce((n,r)=>n+Number(r.revenuePreview),0):null;
  const cost=complete&&owner&&valid(owner.total)?Number(owner.total):null;
  const contribution=revenue!=null&&cost!=null?Math.round((revenue-cost)*100)/100:null;
  return {plans:items.map(r=>r.plan).join(' + '),driver:owner?.driver||items[0].driver,date:owner?.date||items[0].date,revenue,cost,contribution,complete};
 });
}
function renderLondrinaDirectPanel(host,rows,allRows){
 const id=host.id+'-londrina-direct';let panel=$(id);
 const groups=londrinaDirectGroups(rows,allRows);
 if(!groups.length){panel?.remove();return;}
 if(!panel){panel=document.createElement('section');panel.id=id;host.after(panel);}
 panel.style.cssText='margin:12px 0;padding:14px;border:1px solid #dbe5ee;border-radius:12px;background:#fff;overflow:auto';
 const known=groups.filter(g=>g.contribution!=null);
 const sum=(arr,k)=>arr.length?arr.reduce((n,g)=>n+Number(g[k]),0):null;
 const cost=sum(groups.filter(g=>g.cost!=null),'cost'),rev=sum(known,'revenue'),contribution=sum(known,'contribution');
 const pct=rev>0?managementPct(contribution/rev*100):'—';
 const money=v=>v==null?'—':managementMoney(v);
 panel.innerHTML='<h3>Financial Experience 1.0 · Londrina</h3><p class="muted">Contribuição direta preliminar, antes de tributos e despesas. Grupos parcialmente filtrados não entram no cálculo.</p><div class="management-kpi-grid">'+[['Operações no filtro',groups.length],['Custos negociados',money(cost)],['Receita tarifária comparável',money(rev)],['Contribuição direta',money(contribution)],['Margem direta',pct],['Operações pendentes',groups.length-known.length]].map(([label,value])=>'<article class="management-kpi"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></article>').join('')+'</div><div style="overflow:auto">'+table(['Planos','Motorista','Data','Receita preliminar','Custo único','Contribuição direta','Margem direta'],groups.map(g=>[g.plans,g.driver,billingBR(g.date),money(g.revenue),money(g.cost),money(g.contribution),g.contribution==null?'Pendente':managementPct(g.contribution/g.revenue*100)]))+'</div>';
}

function renderBillingSnapshot(snapshot){
 const {result,metadata,summaryRows,filterFacts}=snapshot;
 const dateFrom=$('billing-date-from')?.value||'',dateTo=$('billing-date-to')?.value||'';
 if(dateFrom&&dateTo&&dateFrom>dateTo)throw Error('A data inicial deve ser anterior ou igual à data final.');
 const criteria={branch:$('billing-branch').value,paymentStatus:$('billing-payment-status').value,driver:$('billing-driver').value,year:$('billing-year').value,month:$('billing-month').value,fortnight:$('billing-fortnight').value,profile:$('billing-profile').value,margin:$('billing-margin').value};
 const quick=String($('billing-quick-search')?.value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
 const keep=filterFacts.map((x,i)=>(!quick||[summaryRows[i].driver,summaryRows[i].plate,summaryRows[i].plan].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().includes(quick))&&(!criteria.branch||(x.branch||'SUMARE')===criteria.branch)&&(!dateFrom||String(summaryRows[i].date||'').slice(0,10)>=dateFrom)&&(!dateTo||(summaryRows[i].date&&String(summaryRows[i].date).slice(0,10)<=dateTo))&&(!criteria.paymentStatus||(criteria.paymentStatus==='open'?['pending','partial'].includes(payStatus(summaryRows[i])):payStatus(summaryRows[i])===criteria.paymentStatus))&&(!criteria.driver||x.driver===criteria.driver)&&(!criteria.year||x.year===Number(criteria.year))&&(!criteria.month||x.month===Number(criteria.month))&&(!criteria.fortnight||(criteria.fortnight==='1'?x.day>=1&&x.day<=15:x.day>=16))&&(!criteria.profile||x.profile===criteria.profile)&&(!criteria.margin||(criteria.margin==='positive'?x.margin!=null&&x.margin>0:criteria.margin==='negative'?x.margin!=null&&x.margin<0:criteria.margin==='zero'?x.margin===0:x.margin==null)));
 const indices=keep.map((v,i)=>v?i:-1).filter(i=>i>=0);
 const sortValue=i=>{const r=summaryRows[i],st=payRowState(r),v=result[i];switch(billingSortIndex){case 0:return payStatus(r);case 1:return r.plan;case 2:return r.date;case 3:return r.cityCount;case 4:return r.city;case 6:return r.operationalWeight;case 8:return r.deliveries;case 9:return r.driver;case 12:return r.freight;case 13:return r.toll;case 14:return r.comp;case 15:return r.advance;case 16:return st.paid;case 17:return st.due;case 28:return st.settled;case 29:return st.balance;case 30:return r.referenceKm;default:{const x=v[billingSortIndex-1];if(typeof x==='number')return x;if(typeof x==='string'&&(/R\$|%/.test(x)))return Number(x.replace(/[^0-9,.-]/g,'').replace(/\./g,'').replace(',','.'));return x;}}};
 if(billingSortIndex!==null)indices.sort((i,j)=>{const x=sortValue(i),y=sortValue(j);if(x==null)return y==null?0:1;if(y==null)return -1;return (billingSortAsc?1:-1)*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'pt-BR',{numeric:true}));});
 const filteredResult=indices.map(i=>result[i]),filteredMeta=indices.map(i=>metadata[i]),filteredSummary=indices.map(i=>summaryRows[i]);
 $('londrina-finance-note').classList.toggle('hidden',!filteredSummary.some(r=>r.branch==='LONDRINA'));
 const sumKnown=k=>filteredSummary.some(r=>r[k]!=null)?billingMoney(filteredSummary.reduce((n,r)=>n+Number(r[k]||0),0)):'—';
 topKpiUpdate('billing',[topNum(filteredSummary.length),sumKnown('revenue'),sumKnown('total'),sumKnown('margin'),topNum(filteredSummary.filter(x=>payStatus(x)==='pending').length),topNum(filteredSummary.filter(x=>payStatus(x)==='settled').length)]);
 paymentCandidates=filteredSummary.filter(r=>!payNoBoard(r)&&(r.branch!=='LONDRINA'||(r.driver&&r.total!=null&&r.total>0)));
 billingSummaryRender(filteredSummary);
 renderLondrinaDirectPanel($('billing-stats'),filteredSummary,summaryRows);
 managementBillingCache=summaryRows.map((x,i)=>({...x,profile:filterFacts[i]?.profile||''}));
 billingPage=Math.min(Math.max(0,billingPage),Math.max(0,Math.ceil(filteredResult.length/50)-1));
 const pageStart=billingPage*50;const visibleResult=filteredResult.slice(pageStart,pageStart+50);const visibleMetadata=filteredMeta.slice(pageStart,pageStart+50);
 for(let i=0;i<filteredResult.length;i++){filteredResult[i][15]=billingMoney(payRowState(filteredSummary[i]).paid);filteredResult[i][2]=filteredSummary[i].cityCount??'—';filteredResult[i][5]=filteredSummary[i].operationalWeight==null?'—':billingKg(filteredSummary[i].operationalWeight);}
 $('billing-table').innerHTML=table(['Plano','Data rota','Qtd. cidades','Cidade determinante','Faixa','Peso','Valor mercadoria','Qtd. entregas','Motorista','Placa','Perfil embarcado','Frete a pagar','Pedágio','Adicional','Total adiantamento','Adiantamento pago','Total a pagar','Receita bruta','ICMS','Demais tributos (provisão)','Total impostos','Averbação','Desp. operacionais','Desp. administrativas','Emissão CT-e','Margem R$ (estimada)','Margem % (estimada)'],visibleResult);
 $('billing-table').querySelectorAll('tbody tr').forEach((tr,i)=>{const meta=visibleMetadata[i],c=billingComplements.get(meta.id)||{amount:0,reason:''};
  if(meta.branch==='LONDRINA'){const label=document.createElement('small');label.textContent=' · Londrina';tr.children[0].append(label);const b=document.createElement('button');b.type='button';b.className='secondary small';b.textContent=meta.groupedSecondary?'Consultar grupo':'Negociar frete';b.onclick=()=>openLondrinaNegotiation(meta.route).catch(e=>message(e.message,true));const g=document.createElement('button');g.type='button';g.className='secondary small';g.textContent=meta.groupId?'Ver grupo':'Combinar planos';g.onclick=()=>openLondrinaGroup(meta.route).catch(e=>message(e.message,true));tr.children[11].append(document.createElement('br'),b,g);const city=document.createElement('button');city.type='button';city.className='billing-city-link';city.textContent=meta.city||'Cidades';city.onclick=()=>openProgrammingCities(meta.route);tr.children[3].replaceChildren(city);return;}
  const amount=document.createElement('input');amount.type='text';amount.inputMode='decimal';amount.autocomplete='off';amount.className='billing-comp-input';amount.value=Number(c.amount)>0?Number(c.amount).toFixed(2).replace('.',','):'';amount.placeholder='0,00';amount.title='Edite e pressione Enter ou saia da célula para salvar; apague para excluir';
  const defaultReason='ADICIONAL DE FRETE';
  const reason=document.createElement('select');reason.className='billing-reason-input';
  for(const [value,label] of [[defaultReason,'Motivo padrão'],...billingReasonOptions.map(x=>[x,x])]){const option=document.createElement('option');option.value=value;option.textContent=label;reason.append(option);}
  reason.value=billingReasonOptions.includes(c.reason)?c.reason:defaultReason;
  reason.title='Motivo opcional: se não escolhido, será utilizado ADICIONAL DE FRETE';reason.disabled=!(Number(c.amount)>0);
  // V13.56: guardar referências ANTES de inserir STATUS no início da linha.
  // Índices numéricos deixam de ser válidos após insertBefore().
  const advanceCell=tr.children[14], totalPayCell=tr.children[16], marginCell=tr.children[25], marginPctCell=tr.children[26];
  const update=()=>{const raw=amount.value.trim();const normalized=raw.replace(/\s/g,'').replace(/^R\$/i,'').replace(/\./g,'').replace(',','.');const val=raw===''?0:Number(normalized);if(!Number.isFinite(val)||val<0||!/^\d*(?:[.,]\d{0,2})?$/.test(raw.replace(/\s/g,'').replace(/^R\$/i,''))){amount.setCustomValidity('Informe valor válido (ex.: 540,00)');amount.reportValidity();return;}amount.setCustomValidity('');reason.disabled=val<=0;if(val<=0)reason.value='';const sr=summaryRows.find(x=>x.id===meta.id);if(sr){sr.comp=val;sr.advance=sr.freight==null||sr.toll==null?null:(sr.freight+val)*0.5+sr.toll;sr.total=sr.freight==null||sr.toll==null?null:sr.freight+sr.toll+val;sr.margin=sr.revenue==null||sr.total==null||sr.totalTaxes==null||sr.aver==null||sr.adminCost==null||sr.operatingCost==null||sr.cteCost==null?null:sr.revenue-sr.total-sr.totalTaxes-sr.aver-sr.adminCost-sr.operatingCost-sr.cteCost;billingSummaryRender(filteredSummary);billingPaymentFooter(filteredSummary,pageStart);billingApplyView();}advanceCell.textContent=meta.freight==null||meta.toll==null?'Pendente':billingMoney((meta.freight+val)*0.5+meta.toll);totalPayCell.textContent=meta.freight==null||meta.toll==null?'Pendente':billingMoney(meta.freight+meta.toll+val);
   const totalCost=meta.freight==null||meta.toll==null?null:meta.freight+meta.toll+val;
   const margin=meta.revenue==null||totalCost==null||meta.totalTaxes==null||meta.aver==null||meta.adminCost==null||meta.operatingCost==null||meta.cteCost==null?null:meta.revenue-totalCost-meta.totalTaxes-meta.aver-meta.adminCost-meta.operatingCost-meta.cteCost;
   marginCell.textContent=billingMoney(margin);marginPctCell.textContent=margin==null||!meta.revenue?'Pendente':(margin/meta.revenue*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
   billingStyleMargin(tr,margin,meta.revenue);
  };
  let busy=false;
  const restoreComp=()=>{const saved=billingComplements.get(meta.id)||{amount:0,reason:''};amount.value=Number(saved.amount)>0?Number(saved.amount).toFixed(2).replace('.',','):'';reason.value=billingReasonOptions.includes(saved.reason)?saved.reason:defaultReason;reason.disabled=!(Number(saved.amount)>0);amount.setCustomValidity('');};
  const commitComp=async()=>{
   if(busy)return;
   const cleaned=amount.value.trim().replace(/\s/g,'').replace(/^R\$/i,'');
   if(cleaned&&!/^(?:\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/.test(cleaned)){message('Valor inválido. Exemplo: 540,00',true);restoreComp();return;}
   const value=cleaned?Number(cleaned.includes(',')?cleaned.replace(/\./g,'').replace(',','.'):cleaned):0;
   if(!Number.isFinite(value)||value<0||value>1000000){message('Valor do adicional inválido.',true);restoreComp();return;}
   const selectedReason=value>0?(reason.value||defaultReason):'';
   const previous=billingComplements.get(meta.id)||{amount:0,reason:''};
   if(Math.abs(Number(previous.amount||0)-value)<0.005&&(value===0||(previous.reason||defaultReason)===selectedReason)){amount.value=value>0?value.toFixed(2).replace('.',','):'';return;}
   busy=true;billingWrites++;billingSnapshot=null;amount.disabled=true;reason.disabled=true;amount.classList.add('billing-saving');
   try{
    await billingSaveAddition(meta.id,value,selectedReason);
    billingComplements.set(meta.id,{amount:value,reason:selectedReason});
    amount.value=value>0?value.toFixed(2).replace('.',','):'';
    reason.value=billingReasonOptions.includes(selectedReason)?selectedReason:defaultReason;
    update();
    amount.title='Adicional salvo no Supabase';
   }catch(e){message(e.message,true);restoreComp();}
   finally{busy=false;billingWrites--;billingSnapshot=null;amount.disabled=false;reason.disabled=value<=0;amount.classList.remove('billing-saving');}
  };
  amount.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();amount.blur();}if(e.key==='Escape'){e.preventDefault();restoreComp();amount.blur();}});
  amount.addEventListener('blur',()=>{void commitComp();});
  reason.addEventListener('change',()=>{void commitComp();});
  tr.children[13].textContent='';const compInline=document.createElement('div');compInline.className='billing-comp-inline';compInline.append(amount,reason);tr.children[13].append(compInline);
  if(meta.profileDifference>0&&!payNoBoard(filteredSummary[pageStart+i])&&!payRowState(filteredSummary[pageStart+i]).locked){
   const suggest=document.createElement('button');suggest.type='button';suggest.className='secondary billing-profile-suggestion';suggest.textContent='Diferença '+billingMoney(meta.profileDifference);suggest.style.cssText='display:block;margin-top:4px;white-space:normal;font-size:11px';suggest.title=meta.embarkedProfile+' → '+meta.contractedProfile+' · diferença de frete, sem pedágio';
   suggest.onclick=async()=>{if(busy)return;const existing=Number(billingComplements.get(meta.id)?.amount||0);if(existing>0){alert('Já existe um adicional nesta rota. Confira o valor e ajuste manualmente para evitar substituir ou duplicar o lançamento.');return;}if(!confirm('Aplicar '+billingMoney(meta.profileDifference)+' de diferença tarifária '+meta.embarkedProfile+' → '+meta.contractedProfile+' ao plano '+meta.plan+'?'))return;amount.value=meta.profileDifference.toFixed(2).replace('.',',');reason.disabled=false;reason.value='DIFERENÇA TARIFÁRIA DE PERFIL';await commitComp();};tr.children[13].append(suggest);
  }
  if(meta.city){const cell=tr.children[3];cell.textContent='';const cityButton=document.createElement('button');cityButton.type='button';cityButton.className='billing-city-link';cityButton.textContent=meta.city;cityButton.title='Consultar cidades, distâncias e faixas do plano';cityButton.onclick=()=>{document.querySelector('#programming-city-summary').textContent='';billingCityDetails(meta.plan,meta.details);};cell.append(cityButton);}
  if(meta.toll==null&&meta.city){const td=tr.children[12];td.textContent='';const btn=document.createElement('button');btn.type='button';btn.className='billing-register-toll';btn.textContent='+ Cadastrar pedágio';btn.onclick=()=>billingOpenToll(meta.city,meta.plan);td.append(btn);}
  const initialMargin=meta.revenue==null||meta.freight==null||meta.toll==null||meta.totalTaxes==null||meta.aver==null||meta.adminCost==null||meta.operatingCost==null||meta.cteCost==null?null:meta.revenue-meta.freight-meta.toll-Number(c.amount||0)-meta.totalTaxes-meta.aver-meta.adminCost-meta.operatingCost-meta.cteCost;
  billingStyleMargin(tr,initialMargin,meta.revenue);
  const profileCell=tr.children[10];profileCell.title='Perfil contratado: '+meta.contractedProfile+' · Perfil embarcado: '+(meta.embarkedProfile||'não identificado');

 });
 // Status financeiro inserido depois dos vínculos dos campos, preservando os índices internos existentes.
 const bt=$('billing-table').querySelector('table');
 if(bt){const header=bt.querySelector('thead tr');if(header){const th=document.createElement('th');th.textContent='STATUS';header.insertBefore(th,header.firstChild);}
  bt.querySelectorAll('tbody tr').forEach((tr,i)=>{const state=payStatus(filteredSummary[pageStart+i]);const td=document.createElement('td');td.className='billing-payment-status';const dot=document.createElement('span');dot.className='payment-status-dot payment-status-'+state;const label={settled:'Pago',partial:'Adiantamento',pending:'Pendente',notboarded:'Não embarcou — sem frete',grouped:'Frete vinculado ao plano principal'}[state];dot.title=label;dot.setAttribute('role','img');dot.setAttribute('aria-label',label);td.append(dot,document.createTextNode(' '+label));tr.insertBefore(td,tr.firstChild);});
 }
 billingPaymentFooter(filteredSummary,pageStart);billingApplyView();
 const heads=Array.from(bt?.tHead?.rows[0]?.cells||[]);heads.forEach((th,i)=>{const label=th.textContent;const b=document.createElement('button');b.type='button';b.className='closing-sort-header';b.textContent=label+(billingSortIndex===i?(billingSortAsc?' ↑':' ↓'):' ↕');th.setAttribute('aria-sort',billingSortIndex===i?(billingSortAsc?'ascending':'descending'):'none');th.replaceChildren(b);b.onclick=async()=>{if(billingSortIndex===i)billingSortAsc=!billingSortAsc;else{billingSortIndex=i;billingSortAsc=true;}billingPage=0;try{await loadBilling(true);}catch(e){message(e.message,true);}};});
 $('billing-page').textContent=`${filteredResult.length} rotas filtradas (${result.length} consolidadas no banco) · página ${billingPage+1}`;
 $('billing-prev').disabled=billingPage===0;$('billing-next').disabled=(billingPage+1)*50>=filteredResult.length;
}

function billingApplyView(){const view=$('billing-view');if(!view.querySelector('[value=operational]'))view.add(new Option('Operacional + Financeira','operational'),1);const root=$('billing-table');root.classList.toggle('billing-financial-view',view.value==='financial');root.classList.toggle('billing-operational-view',view.value==='operational');}
$('billing-view').onchange=billingApplyView;
function billingPaymentFooter(rows,start){
 const t=$('billing-table').querySelector('table');if(!t)return;
 const header=t.querySelector('thead tr');if(!header)return;
 if(!header.querySelector('.billing-balance-col')){for(const name of ['Quitações pagas','Saldo a pagar','KM referência']){const th=document.createElement('th');th.className='billing-balance-col';th.textContent=name;header.append(th);}}
 t.querySelectorAll('tbody tr').forEach((tr,i)=>{const st=payRowState(rows[start+i]);tr.querySelectorAll('.billing-balance-col').forEach(x=>x.remove());for(const v of [payCurrency(st.settled),payCurrency(st.balance),rows[start+i].referenceKm==null?'—':Number(rows[start+i].referenceKm).toLocaleString('pt-BR')]){const td=tr.insertCell();td.className='billing-balance-col';td.textContent=v;}});
 t.querySelectorAll('tbody tr').forEach((tr,i)=>{
  tr.classList.add('billing-mobile-row');const r=rows[start+i];const st=payRowState(r);if(r.driver&&!st.locked&&st.balance!=null&&st.balance>0){const actions=document.createElement('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-top:8px';for(const [label,mode] of [['Registrar pagamento','SETTLEMENT'],['Adiantamento','ADVANCE']]){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{requireFinanceOwner();await loadBilling();const fresh=paymentCandidates.find(x=>payKey(x)===payKey(r));if(!fresh||payRowState(fresh).locked||!(payRowState(fresh).balance>0))throw Error('Rota sem saldo disponível nos filtros atuais.');payOpen(mode,payKey(fresh));$('payment-title').textContent=label+' · Plano '+fresh.plan;}catch(e){message(e.message,true);}finally{b.disabled=false;}};actions.append(b);}tr.cells[0].append(actions);}
  Array.from(tr.cells).forEach((td,i)=>{td.dataset.billingLabel=(header.cells[i]?.textContent||'').replace(/ [↑↓↕]$/,'');});
  if(!tr.querySelector('.billing-mobile-details')){
   const btn=document.createElement('button');btn.type='button';btn.className='billing-mobile-details secondary';btn.textContent='Detalhes ▾';btn.setAttribute('aria-expanded','false');
   btn.onclick=()=>{const expanded=tr.classList.toggle('billing-mobile-expanded');btn.textContent=expanded?'Recolher ▴':'Detalhes ▾';btn.setAttribute('aria-expanded',String(expanded));};
   tr.cells[0].append(btn);
  }
 });
 if(t.tFoot)t.tFoot.remove();const tr=t.createTFoot().insertRow();const a=payAggregate(rows);const sum=k=>rows.reduce((n,r)=>n+Number(r[k]||0),0);const values={3:sum('cityCount'),6:billingKg(sum('operationalWeight')),7:billingMoney(sum('goods')),8:sum('deliveries'),12:billingMoney(a.freight),13:billingMoney(a.toll),14:billingMoney(a.comp),15:billingMoney(sum('advance')),16:billingMoney(a.paid),17:billingMoney(sum('total')),18:billingMoney(sum('revenue')),19:billingMoney(sum('icms')),20:billingMoney(sum('otherTaxes')),21:billingMoney(sum('totalTaxes')),22:billingMoney(sum('aver')),23:billingMoney(sum('operatingCost')),24:billingMoney(sum('adminCost')),25:billingMoney(sum('cteCost')),26:billingMoney(sum('margin')),28:billingMoney(a.settled),29:billingMoney(a.balance)};
 for(let i=0;i<header.cells.length;i++){const td=tr.insertCell();td.textContent=i===1?'TOTAL FILTRADO':String(values[i]??'');td.title='Todas as rotas filtradas; valores ausentes não somados.';}
}

// V13.61 — Painel gerencial: reutiliza a consolidação financeira já validada pelo faturamento.
// Os indicadores são estimativas, não comprovantes de recebimento ou entregas concluídas.
let managementBillingCache=null;
const managementMoney=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const managementKnown=(rows,key)=>{const known=rows.filter(r=>r[key]!=null&&Number.isFinite(Number(r[key])));return known.length?known.reduce((n,r)=>n+Number(r[key]),0):null;};
const managementComplete=rows=>rows.filter(r=>[r.revenue,r.icms,r.total,r.margin].every(v=>v!=null&&Number.isFinite(Number(v))));
function managementDailyTotals(rows,numeric){const complete=managementComplete(rows),g={count:rows.length,pending:rows.length-complete.length};for(const k of numeric)g[k]=managementKnown(k==='margin'?complete:rows,k);const comparisonRevenue=managementKnown(complete,'revenue');g.pct=comparisonRevenue&&g.margin!=null?100*g.margin/comparisonRevenue:null;return g;}
function managementScope(rows){const complete=managementComplete(rows),revenue=managementKnown(complete,'revenue'),icms=managementKnown(complete,'icms'),cost=managementKnown(rows,'total'),margin=managementKnown(complete,'margin'),preview=managementKnown(rows.filter(r=>r.branch==='LONDRINA'),'revenuePreview');return {complete,revenue,icms,cost,margin,preview,net:revenue==null||icms==null?null:revenue-icms};}
const managementPct=v=>Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';

// Dashboard presentation only: use the existing financial scope for every card.
// Missing legacy branch follows the same Sumaré fallback as the original filter.
function managementBranchComparison(rows){
 const groups=new Map([['SUMARE',[]],['LONDRINA',[]]]);
 for(const row of rows){const code=row.branch||'SUMARE';if(!groups.has(code))groups.set(code,[]);groups.get(code).push(row);}
 return [...groups].map(([code,items])=>{
  const scope=managementScope(items),count=items.length,complete=scope.complete.length;
  return {code,count,complete,pending:count-complete,coverage:count?100*complete/count:null,revenue:scope.revenue,net:scope.net,cost:scope.cost,margin:scope.margin,pct:scope.net&&scope.margin!=null?100*scope.margin/scope.net:null,preview:scope.preview};
 });
}
function managementTone(value){return value==null?'neutral':value<0?'negative':value>0?'positive':'neutral';}
// Period shortcuts change only the presentation filter, not financial calculations.
function managementPeriodBounds(key,now){
 if(key==='today')return [now,now];
 if(key==='month'){const [y,m]=now.split('-').map(Number);return [now.slice(0,7)+'-01',new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)];}
 if(key==='all')return ['',''];
 if(key==='previous'){
  const [year,month]=now.split('-').map(Number);
  const last=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
  return [last.slice(0,7)+'-01',last];
 }
 return null;
}
let managementPeriodExplicit=false,managementSelectedPeriod=null;
function syncManagementPeriod(){
 const from=$('management-from').value,to=$('management-to').value,now=today();
 const buttons=[...document.querySelectorAll('#management-filters [data-period]')];
 const matches=buttons.filter(btn=>{const bounds=managementPeriodBounds(btn.dataset.period,now);return !!bounds&&from===bounds[0]&&to===bounds[1];}).map(btn=>btn.dataset.period);
 managementSelectedPeriod=matches.includes(managementSelectedPeriod)?managementSelectedPeriod:matches.includes('month')?'month':matches[0]||null;
 for(const btn of buttons)btn.setAttribute('aria-pressed',String(btn.dataset.period===managementSelectedPeriod));
 for(const id of ['management-from','management-to']){
  const input=$(id),display=input.parentElement.querySelector('.management-date-display');
  if(display)display.textContent=input.value?input.value.split('-').reverse().join('/'):'DD/MM/AAAA';
 }
}
// Seven most recent dated groups in the filtered period, independent of table ordering.
// All missing margins remain unavailable; no pending revenue is treated as zero.
function managementMarginTrend(rows){
 const groups=new Map();
 for(const r of rows){
  const date=String(r.date||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
  if(!groups.has(date))groups.set(date,[]);groups.get(date).push(r);
 }
 return [...groups.keys()].sort().slice(-7).map(date=>{
  const items=groups.get(date),complete=managementComplete(items);
  const margin=managementKnown(complete,'margin');
  return {date,margin:margin!=null&&Number.isFinite(margin)?margin:null,pending:items.length-complete.length};
 });
}
function managementMarginTrendHtml(rows){
 const days=managementMarginTrend(rows);
 const max=Math.max(0,...days.map(d=>d.margin==null?0:Math.abs(d.margin)));
 if(!days.length)return '';
 const dated=days.map(d=>{
  const label=d.date.split('-').reverse().join('/');
  const known=d.margin!=null,negative=known&&d.margin<0,tone=managementTone(d.margin);
  const width=known&&max?50*Math.abs(d.margin)/max:0;
  const left=negative?50-width:50;
  return `<li class="management-trend-row" data-tone="${tone}"><div class="management-trend-date"><time datetime="${esc(d.date)}">${esc(label)}</time>${d.pending?`<small>${d.pending.toLocaleString('pt-BR')} pend.</small>`:''}</div><div class="management-trend-track" aria-hidden="true">${known?`<i class="management-trend-bar" style="left:${left.toFixed(3)}%;width:${width.toFixed(3)}%"></i>`:''}</div><strong>${esc(managementMoney(d.margin))}</strong></li>`;
 }).join('');
 return `<section class="management-trend" aria-labelledby="management-trend-title"><div class="management-trend-head"><h2 id="management-trend-title">Evolução da margem estimada</h2><span>${days.length} ${days.length===1?'data mais recente':'datas mais recentes'} do filtro</span></div><div class="management-trend-legend"><span>Negativa</span><span>0</span><span>Positiva</span></div><ul class="management-trend-list">${dated}</ul><p class="management-method-note">Margem em R$ das rotas com cálculo completo. Pend. = rotas pendentes; — = sem margem disponível.</p></section>`;
}
function renderManagementSummary(rows,branch,scope,neg){
 const {complete,revenue,net,cost,margin,preview}=scope;
 const incomplete=rows.length-complete.length,pct=net&&margin!=null?margin/net*100:null;
 const count=n=>Number(n).toLocaleString('pt-BR'),percent=v=>v==null?'—':managementPct(v);
 const card=(label,value,detail='',tone='neutral')=>`<article class="management-kpi" data-tone="${tone}"><span class="management-kpi-label">${esc(label)}</span><strong>${esc(value)}</strong>${detail?`<small>${esc(detail)}</small>`:''}</article>`;
 const metric=(label,value,tone='neutral')=>`<div class="management-branch-metric" data-tone="${tone}"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
 const direct=londrinaDirectGroups(rows,managementBillingCache||rows),validDirect=direct.filter(g=>g.contribution!=null),directRevenue=validDirect.length?validDirect.reduce((n,g)=>n+g.revenue,0):null,directMargin=validDirect.length?validDirect.reduce((n,g)=>n+g.contribution,0):null,directPct=directRevenue>0?directMargin/directRevenue*100:null;
 const primary=branch==='LONDRINA'?[card('Receita tarifária',managementMoney(preview),'Referência preliminar'),card('Frete, pedágios e adicionais',managementMoney(cost),'Valores conhecidos'),card('Contribuição direta',managementMoney(directMargin),'Antes de tributos e despesas',managementTone(directMargin)),card('Margem direta',percent(directPct),'Operações com receita e custo',managementTone(directPct))].join(''):[
  card('Receita bruta',managementMoney(revenue),'Rotas com cálculo completo'),
  card('Frete, pedágios e adicionais',managementMoney(cost),'Valores conhecidos'),
  card('Margem estimada',managementMoney(margin),'Rotas com cálculo completo',managementTone(margin)),
  card('Margem sobre receita líquida',percent(pct),'Após ICMS',managementTone(pct))
 ].join('');
 const secondary=[
  card(branch==='LONDRINA'?'Planos no período':'Rotas no período',count(rows.length)),
  card('Receita após ICMS',managementMoney(net)),
  branch==='LONDRINA'?card('Operações de transporte',count(direct.length)):card('Rotas com margem negativa',count(neg.length),'',neg.length?'negative':'neutral'),
  branch==='LONDRINA'?card('Operações com contribuição pendente',count(direct.length-validDirect.length)):card('Rotas sem cálculo completo',count(incomplete),'',incomplete?'warning':'neutral')
 ].join('');
 const hasLondrina=rows.some(r=>r.branch==='LONDRINA');
 const comparison=!branch?managementBranchComparison(rows).map(g=>{
  const label=coreBranchName(g.code);
  if(g.code==='LONDRINA'&&g.count){
   const ops=londrinaDirectGroups(rows,managementBillingCache||rows),known=ops.filter(o=>o.contribution!=null);
   const rev=known.length?known.reduce((n,o)=>n+o.revenue,0):null,margin=known.length?known.reduce((n,o)=>n+o.contribution,0):null,pct=rev>0?100*margin/rev:null,coverage=ops.length?100*known.length/ops.length:0;
   return `<article class="management-branch-card" data-branch="LONDRINA"><div class="management-branch-head"><h3>${esc(label)}</h3><span>${count(g.count)} planos · ${count(ops.length)} operações</span></div><div class="management-coverage"><div class="management-coverage-track" role="meter" aria-label="Operações com contribuição calculada" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${coverage.toFixed(1)}"><i style="width:${coverage.toFixed(1)}%"></i></div><span>${count(known.length)} de ${count(ops.length)} com contribuição calculada · ${count(ops.length-known.length)} pendente(s)</span></div><div class="management-branch-grid">${metric('Receita tarifária preliminar',managementMoney(g.preview))}${metric('Custo de transporte conhecido',managementMoney(g.cost))}${metric('Contribuição direta',managementMoney(margin),managementTone(margin))}${metric('Margem direta',percent(pct),managementTone(pct))}</div><p class="management-method-note">Tributos e demais despesas pendentes de validação. Margem direta não comparável à margem após impostos de Sumaré.</p></article>`;
  }
  const coverage=g.count?`<div class="management-coverage"><div class="management-coverage-track" role="meter" aria-label="Rotas com cálculo completo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${g.coverage.toFixed(1)}" aria-valuetext="${g.complete} de ${g.count} rotas"><i style="width:${g.coverage.toFixed(1)}%"></i></div><span>${count(g.complete)} de ${count(g.count)} com cálculo completo${g.pending?' · '+count(g.pending)+' pendente(s)':''}</span></div>`:'<p class="management-branch-empty">Nenhuma rota no filtro.</p>';
  return `<article class="management-branch-card" data-branch="${esc(g.code)}"><div class="management-branch-head"><h3>${esc(label)}</h3><span>${count(g.count)} rota(s)</span></div>${coverage}<div class="management-branch-grid">${metric('Receita bruta (cálculo completo)',managementMoney(g.revenue))}${metric('Frete, pedágios e adicionais conhecidos',managementMoney(g.cost))}${metric('Margem estimada',managementMoney(g.margin),managementTone(g.margin))}${metric('Margem / receita líquida',percent(g.pct),managementTone(g.pct))}</div>${g.code==='LONDRINA'&&g.count?`<div class="management-branch-preview"><span>Receita em prévia · não contabilizada</span><strong>${esc(managementMoney(g.preview))}</strong></div>`:''}</article>`;
 }).join(''):'';
 $('management-cards').innerHTML=`${executiveFinanceHtml(rows,managementBillingCache||rows,branch)}<section aria-label="Resumo financeiro"><div class="management-summary-heading"><h2>Resumo financeiro</h2><span>${esc(branch?coreBranchName(branch):'Todas as filiais')}</span></div><div class="management-kpi-grid management-kpi-primary">${primary}</div><div class="management-kpi-grid management-kpi-secondary">${secondary}</div>${hasLondrina&&branch?`<div class="management-preview-note"><div><strong>Receita em prévia · Londrina</strong><span>Referência provisória, não contabilizada.</span></div><b>${esc(managementMoney(preview))}</b></div>`:''}<p class="management-method-note">Receita líquida e margem consideram somente cálculos completos. Custos conhecidos incluem rotas com receita pendente. — indica valor indisponível.</p></section>${comparison?`<section class="management-branch-comparison" aria-label="Comparativo por filial"><h2>Comparativo por filial</h2><div class="management-branch-cards">${comparison}</div></section>`:''}${managementMarginTrendHtml(rows)}`;
}
function syncManagementFilters(){
 syncBranchButtons('management');
 const toggle=$('management-filter-toggle'),filters=$('management-filters');
 const expanded=filters.classList.contains('management-filters-expanded');
 const active=['management-driver','management-profile','management-city'].filter(id=>$(id).value).length;
 toggle.setAttribute('aria-expanded',String(expanded));
 toggle.textContent=expanded?'Recolher filtros':'Filtros adicionais'+(active?' ('+active+')':'');
}
async function loadManagement(){
 requireFinanceOwner();
 const info=$('management-info');info.textContent='Atualizando consolidação financeira…';
 // Evita duplicar regras de cálculo de ICMS, pedágios, adicionais e continuidade.
 // A rotina existente monta a consolidação completa, independentemente da paginação.
 await loadBilling();
 const data=managementBillingCache||[];
 const drivers=[...new Set(data.map(x=>x.driver).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const profiles=[...new Set(data.map(x=>x.profile).filter(Boolean))].sort();
 const cities=[...new Set(data.map(x=>x.city).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 for(const [id,items] of [['management-driver',drivers],['management-profile',profiles],['management-city',cities]]){
  const el=$(id),old=el.value;el.replaceChildren(new Option('Todos', ''));
  for(const v of items)el.add(new Option(v,v));el.value=items.includes(old)?old:'';
 }
 if(!managementPeriodExplicit&&!$('management-from').value&&!$('management-to').value){
  const [start,end]=managementPeriodBounds('month',today());$('management-from').value=start;$('management-to').value=end;
 }
 renderManagement();
 void loadManagementIBGE();
}

let dailySort='date',dailyAsc=false;
// 5.2.6.1 — Mobile Profitability Experience (same aggregates as desktop).
function renderDailyMobile(panel,days,total,fields,fmt,expanded,rerender){
 if(!$('management-daily-mobile-css')){
  const style=document.createElement('style');style.id='management-daily-mobile-css';
  style.textContent=`
   #management-daily .daily-mobile{display:none}
   @media(max-width:740px){
    #management-daily{min-width:0;max-width:100%;padding:10px!important}
    #management-daily .daily-desktop{display:none!important}
    #management-daily .daily-mobile{display:grid;gap:10px;min-width:0}
    #management-daily .daily-mobile *{min-width:0;box-sizing:border-box}
    #management-daily .daily-mobile-card{border:1px solid #dbe5ee;border-radius:12px;background:#fff;padding:11px;display:grid;gap:9px}
    #management-daily .daily-mobile-total{background:#eef5fb;border-color:#c8dcea}
    #management-daily .daily-mobile-header{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
    #management-daily .daily-mobile-date{font-weight:700;color:#183353;font-size:13px}
    #management-daily .daily-mobile-pct{font-weight:750;font-size:17px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    #management-daily .daily-mobile-status{font-size:11px;font-weight:650;overflow-wrap:anywhere}
    #management-daily .daily-mobile-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px}
    #management-daily .daily-mobile-metric{display:grid;gap:3px;align-content:start}
    #management-daily .daily-mobile-metric span{font-size:11px;color:#526b82;overflow-wrap:anywhere}
    #management-daily .daily-mobile-metric strong{font-size:13px;font-weight:650;color:#183353;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    #management-daily .daily-mobile-track{height:5px;border-radius:5px;background:#e3eaf0;overflow:hidden}
    #management-daily .daily-mobile-track i{display:block;height:100%;border-radius:5px}
    #management-daily .daily-mobile-ref{display:flex;justify-content:space-between;gap:5px;font-size:10px;color:#526b82;flex-wrap:wrap}
    #management-daily .daily-mobile-pending{font-size:11px;color:#875000;font-weight:650}
    #management-daily .daily-mobile details{border-top:1px solid #e1e8f0}
    #management-daily .daily-mobile summary{display:flex;justify-content:space-between;align-items:center;gap:6px;min-height:44px;color:#0c427d;font-size:12px;font-weight:650;cursor:pointer;list-style:none}
    #management-daily .daily-mobile summary::-webkit-details-marker{display:none}
    #management-daily .daily-mobile summary::after{content:'+';font-size:18px}
    #management-daily .daily-mobile details[open]>summary::after{content:'−'}
    #management-daily .daily-mobile details .daily-mobile-grid{padding-bottom:5px}
    #management-daily .daily-mobile-sort{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:7px}
    #management-daily .daily-mobile-sort label{display:block;font-size:11px;color:#526b82;margin-bottom:4px}
    #management-daily .daily-mobile-sort select,#management-daily .daily-mobile-sort button{width:100%;min-height:44px;font-size:16px;padding:8px}
    #management-daily .daily-mobile-sort button{width:auto;font-size:13px;white-space:nowrap}
    #management-daily>button.secondary{width:100%;min-height:44px;margin-top:10px}
   }
  `;document.head.append(style);
 }
 const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
 const view=el('div','daily-mobile');
 const controls=el('div','daily-mobile-sort'),field=el('div'),label=el('label',null,'Ordenar dias por'),select=el('select');
 label.htmlFor='daily-mobile-sort';select.id='daily-mobile-sort';
 for(const [k,name] of fields){const option=el('option',null,name);option.value=k;select.append(option);}
 select.value=dailySort;select.onchange=()=>{dailySort=select.value;dailyAsc=false;rerender();};
 field.append(label,select);
 const direction=el('button','secondary',dailyAsc?'↑ Cresc.':'↓ Decresc.');direction.type='button';direction.setAttribute('aria-label',dailyAsc?'Ordem crescente; alterar para decrescente':'Ordem decrescente; alterar para crescente');direction.onclick=()=>{dailyAsc=!dailyAsc;rerender();};
 controls.append(field,direction);
 const priority=[['revenue','Receita bruta'],['margin','Margem R$'],['count','Rotas'],['total','Total a pagar']];
 const grid=(entries,g)=>{const n=el('div','daily-mobile-grid');for(const [k,name] of entries){const box=el('div','daily-mobile-metric');box.append(el('span',null,name),el('strong',null,fmt(k,g[k])));n.append(box);}return n;};
 const card=(g,isTotal=false)=>{
  const pct=g.pct,known=pct!=null&&Number.isFinite(pct),color=!known?'#526b82':pct<10?'#b91c1c':pct<20?'#9a6700':'#15803d';
  const state=!known?'Sem margem calculada':pct<0?'Margem negativa':pct<10?'Margem baixa':pct<20?'Abaixo de 20%':'20% ou mais';
  const n=el('article','daily-mobile-card'+(isTotal?' daily-mobile-total':''));
  const h=el('div','daily-mobile-header');const date=el('span','daily-mobile-date',isTotal?'Total do período':fmt('date',g.date));const p=el('strong','daily-mobile-pct',fmt('pct',pct));p.style.color=color;p.setAttribute('aria-label','Margem percentual: '+fmt('pct',pct));h.append(date,p);n.append(h);
  const st=el('div','daily-mobile-status',state);st.style.color=color;n.append(st);
  if(known){const track=el('div','daily-mobile-track'),bar=el('i');track.setAttribute('aria-hidden','true');bar.style.width=Math.max(0,Math.min(100,pct/20*100))+'%';bar.style.background=color;track.append(bar);const ref=el('div','daily-mobile-ref');ref.append(el('span',null,'Margem sobre receita bruta'),el('span',null,'Ref. 20%'));n.append(track,ref);}
  n.append(grid(priority,g));
  if(g.pending)n.append(el('div','daily-mobile-pending',fmt('pending',g.pending)+' rota(s) com pendências · valores parciais'));
  const detail=el('details');detail.dataset.dailyKey=isTotal?'total':'day:'+g.date;detail.open=expanded.has(detail.dataset.dailyKey);
  detail.append(el('summary',null,'Ver demais indicadores'),grid(fields.filter(([k])=>!['date','pct',...priority.map(x=>x[0])].includes(k)),g));n.append(detail);
  return n;
 };
 view.append(card(total,true),controls);
 if(!days.length)view.append(el('p','muted','Nenhuma rota no período selecionado.'));
 else for(const g of days)view.append(card(g));
 panel.append(view);
}
function renderDailyProfitability(rows){
 const fields=[['date','Data'],['count','Rotas'],['revenue','Receita bruta'],['margin','Margem R$'],['pct','Margem %'],['deliveries','Entregas'],['weight','Peso (kg)'],['freight','Frete a pagar'],['toll','Pedágios'],['comp','Adicionais'],['total','Total a pagar'],['operatingCost','Desp. operacionais'],['adminCost','Desp. administrativas'],['icms','ICMS'],['aver','Averbação'],['cteCost','Emissão CT-e'],['goods','Valor mercadoria'],['pending','Pendências']];
 const numeric=fields.slice(1).map(x=>x[0]).filter(k=>!['count','pct','pending'].includes(k));
 const aggregate=arr=>managementDailyTotals(arr,numeric);
 const groups=new Map();for(const r of rows){const d=String(r.date||'').slice(0,10);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(r);}
 const days=[...groups].map(([date,arr])=>({date,...aggregate(arr)}));
 days.sort((a,b)=>{const x=a[dailySort],y=b[dailySort];if(x==null)return y==null?0:1;if(y==null)return -1;return (dailyAsc?1:-1)*(typeof x==='number'?x-y:String(x).localeCompare(String(y)));});
 const host=$('management-cards');let panel=$('management-daily');if(!panel){panel=document.createElement('section');panel.id='management-daily';host.after(panel);}
 panel.style.cssText='margin:16px 0;padding:12px;border:1px solid #dbe5ee;border-radius:10px;background:white';
 const expanded=new Set([...panel.querySelectorAll('.daily-mobile details[open]')].map(n=>n.dataset.dailyKey));
 panel.replaceChildren();const title=document.createElement('h3');title.textContent='Rentabilidade diária · Data da rota';panel.append(title);
 const note=document.createElement('p');note.className='muted';note.textContent='Custos negociados incluem rotas com receita pendente. Margem e percentual usam apenas rotas com cálculo completo; — indica valor indisponível.';panel.append(note);
 const fmt=(k,v)=>k==='date'?(v?String(v).split('-').reverse().join('/'):'Sem data'):v==null?'—':k==='pct'?managementPct(v):['count','deliveries','weight','pending'].includes(k)?Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2}):managementMoney(v);
 const wrap=document.createElement('div');wrap.className='daily-desktop';wrap.style.cssText='overflow:auto;max-height:65vh';const t=document.createElement('table');t.style.cssText='min-width:1900px;width:100%;white-space:nowrap;border-collapse:separate;border-spacing:0;font-size:12px';
 const head=t.createTHead().insertRow();fields.forEach(([k,label],i)=>{const th=document.createElement('th');th.style.cssText='position:sticky;top:0;background:#e8f1f7;z-index:2;padding:8px';const b=document.createElement('button');b.type='button';b.className='closing-sort-header';b.textContent=label+(dailySort===k?(dailyAsc?' ↑':' ↓'):' ↕');b.onclick=()=>{dailyAsc=dailySort===k?!dailyAsc:k!=='date';dailySort=k;renderDailyProfitability(rows);};th.append(b);head.append(th);});
 const body=t.createTBody();const add=(parent,g,label)=>{const tr=parent.insertRow();fields.forEach(([k],i)=>{const td=tr.insertCell();td.textContent=k==='date'&&label?label:fmt(k,g[k]);td.style.cssText='padding:8px;border-bottom:1px solid #e5eaf0;text-align:'+(i?'right':'left');if(i===0){td.style.position='sticky';td.style.left='0';td.style.background='#f4f8fb';td.style.zIndex='1';}if(k==='pct'&&g.pct!=null){td.style.color=g.pct<10?'#b91c1c':g.pct<20?'#9a6700':'#15803d';td.style.fontWeight='700';}if(i<5)td.style.fontWeight='700';});};
 days.forEach(g=>add(body,g));const foot=t.createTFoot();add(foot,aggregate(rows),'TOTAL');wrap.append(t);panel.append(wrap);
 renderDailyMobile(panel,days,aggregate(rows),fields,fmt,expanded,()=>renderDailyProfitability(rows));
 const exp=document.createElement('button');exp.type='button';exp.className='secondary';exp.textContent='Exportar CSV';exp.onclick=()=>{const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const lines=[fields.map(x=>x[1]),...days.map(g=>fields.map(([k])=>fmt(k,g[k]))),fields.map(([k])=>k==='date'?'TOTAL':fmt(k,aggregate(rows)[k]))];const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(l=>l.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='rentabilidade-diaria.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};panel.append(exp);
}
// V7.6 — presentation of the existing calculated scope, never an additional financial calculation rule.
function renderFinancialIntelligence(rows,complete){
 const host=$('management-financial-intelligence');if(!host||!financeOwner)return;
 const evidence=financialEvidence(rows,complete),fmt=managementMoney;
 const items=[['Planos com cálculo completo',evidence.complete+' / '+evidence.total],['Custo agregado por entrega*',fmt(evidence.costPerDelivery)],['Receita líquida por entrega*',fmt(evidence.netPerDelivery)],['Margem estimada por entrega*',fmt(evidence.marginPerDelivery)]];
 host.innerHTML=`<h2>Inteligência financeira</h2><p class="muted">Cobertura dos cálculos e indicadores unitários do mesmo recorte.</p><div class="fin-v76-grid">${items.map(([label,value])=>`<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('')}</div><p class="muted">* Apenas planos com cálculo completo e quantidade de entregas válida. Base: ${evidence.deliveries==null?'indisponível':topNum(evidence.deliveries)+' entregas previstas'}. Não representa resultado realizado ou comprovante de pagamento.</p><details><summary>${evidence.pending.length} plano(s) com cálculo pendente</summary><label for="fin-v76-search">Pesquisar pendências por plano ou motorista</label><input type="search" id="fin-v76-search" placeholder="Plano ou motorista"/><div id="fin-v76-list" class="fin-v76-list"></div><button id="fin-v76-more" type="button" class="secondary hidden">Mostrar mais</button></details>${evidence.linked.length?`<p class="muted">${evidence.linked.length} plano(s) secundário(s) vinculado(s) a outro plano: conferir a operação combinada, não somar o custo duas vezes.</p>`:''}`;
 let limit=25;const search=$('fin-v76-search'),list=$('fin-v76-list'),more=$('fin-v76-more');
 const redraw=()=>{const q=norm(search.value),matches=evidence.pending.filter(({row:r})=>!q||norm(r.plan+' '+r.driver+' '+r.city).includes(q));list.innerHTML=matches.length?matches.slice(0,limit).map(({row:r,missing})=>`<div class="fin-v76-item"><strong>Plano ${esc(r.plan||'—')} · ${esc(coreBranchName(r.branch||'SUMARE'))}</strong><small>${esc(r.driver||'Sem motorista')} · ${esc(r.date?brDate(r.date):'Sem data')}</small><span>${esc(missing.join(' · '))}</span></div>`).join(''):'<p class="muted">Nenhuma pendência encontrada.</p>';more.classList.toggle('hidden',matches.length<=limit);};
 search.oninput=()=>{limit=25;redraw();};more.onclick=()=>{limit+=25;redraw();};redraw();
}

// V8.3 — compare equal calendar-day periods using the existing complete-finance scope.
function renderManagementComparison(rows,data,filters){
 const host=$('management-period-comparison');if(!host||!financeOwner)return;
 host.replaceChildren();
 const node=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!=null)el.textContent=value;return el;};
 host.append(node('h2','','Evolução financeira'));
 const prior=previousPeriod(filters.from,filters.to);
 if(!prior){host.append(node('p','fin83-note','Selecione datas inicial e final para comparar com um período anterior de mesma duração.'));return;}
 const previousRows=data.filter(r=>(!filters.branch||(r.branch||'SUMARE')===filters.branch)&&r.date>=prior.start&&r.date<=prior.end&&(!filters.driver||r.driver===filters.driver)&&(!filters.profile||r.profile===filters.profile)&&(!filters.city||r.city===filters.city));
 const summary=items=>{const scope=managementScope(items);return {total:items.length,complete:scope.complete.length,net:scope.net,margin:scope.margin,cost:managementKnown(scope.complete,'total'),marginPct:scope.net>0&&scope.margin!=null?100*scope.margin/scope.net:null};};
 const current=summary(rows),previous=summary(previousRows);
 const periods=node('div','fin83-periods');
 for(const [label,start,end,group] of [['Atual',filters.from,filters.to,current],['Anterior',prior.start,prior.end,previous]]){
  const period=node('div','fin83-period');period.append(node('small','',label),node('strong','',brDate(start)+' – '+brDate(end)),node('small','',topNum(group.complete)+' de '+topNum(group.total)+' com cálculo completo'));periods.append(period);
 }
 host.append(periods);
 const defs={net:'Receita após ICMS',margin:'Margem estimada',cost:'Frete, pedágios e adicionais',marginPct:'Margem / receita líquida'};
 const fmt=(key,value)=>value==null?'—':key==='marginPct'?managementPct(value):managementMoney(value);
 const grid=node('div','fin83-grid');
 for(const m of financialComparison(current,previous)){
  const card=node('article','fin83-metric');
  card.append(node('h3','',defs[m.key]),node('strong','',fmt(m.key,m.current)),node('small','','Anterior: '+fmt(m.key,m.previous)));
  let text='Variação indisponível';if(m.delta!=null)text=(m.delta>0?'+':'')+(m.key==='marginPct'?m.delta.toLocaleString('pt-BR',{maximumFractionDigits:1})+' p.p.':managementMoney(m.delta))+(m.relative==null?'':' · '+(m.relative>0?'+':'')+managementPct(m.relative));
  const delta=node('span','fin83-delta',text);delta.dataset.tone=m.delta===null||m.delta===0||m.key==='cost'||m.key==='net'?'neutral':m.delta>0?'positive':'negative';card.append(delta);
  const bars=node('div','fin83-bars');bars.setAttribute('aria-hidden','true');
  for(const [series,value] of [['current',m.current],['previous',m.previous]]){
   const bar=node('div','fin83-bar');bar.dataset.series=series;
   if(value!=null){const fill=node('i');fill.dataset.negative=String(value<0);const width=50*Math.abs(value)/m.scale;fill.style.width=width+'%';fill.style.left=(value<0?50-width:50)+'%';bar.append(fill);}
   bars.append(bar);
  }
  card.append(bars);grid.append(card);
 }
 host.append(grid,node('p','fin83-note','Barras: azul = atual, cinza = anterior, vermelho = valor negativo. Comparação de valores estimados somente com cálculo completo; não representa caixa realizado. Custos conhecidos sem receita completa e contribuição direta preliminar de Londrina permanecem nas seções próprias. As coberturas podem diferir entre períodos.'));
}

function renderManagement(){
 requireFinanceOwner();
 const data=managementBillingCache||[];
 syncManagementFilters();
 syncManagementPeriod();
 const from=$('management-from').value,to=$('management-to').value;
 if(from&&to&&from>to){$('management-info').textContent='A data inicial não pode ser posterior à data final. Os indicadores abaixo mantêm a última consulta válida.';$('management-info').classList.add('management-info-error');return;}
 $('management-info').classList.remove('management-info-error');
 const driver=$('management-driver').value,profile=$('management-profile').value,city=$('management-city').value;
 const branch=$('management-branch').value;
 const rows=data.filter(r=>(!branch||(r.branch||'SUMARE')===branch)&&(!from||r.date>=from)&&(!to||r.date<=to)&&(!driver||r.driver===driver)&&(!profile||r.profile===profile)&&(!city||r.city===city));
 renderDailyProfitability(rows);
 const scope=managementScope(rows),{complete,revenue,cost,margin,net}=scope;
 const incomplete=rows.length-complete.length;
 renderFinancialIntelligence(rows,complete);
 renderManagementComparison(rows,data,{from,to,driver,profile,city,branch});
 const neg=complete.filter(r=>r.margin<0);
 const kpis=[rows.length,managementMoney(revenue),managementMoney(net),managementMoney(cost),managementMoney(margin),neg.length];
 topKpiUpdate('management',kpis);
 renderManagementSummary(rows,branch,scope,neg);
 renderLondrinaDirectPanel($('management-cards'),rows,data);
 const directPanel=$('management-cards-londrina-direct');if(directPanel){const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Detalhar operações e contribuição direta · Londrina';summary.style.cssText='cursor:pointer;font-weight:650;padding:8px 0';details.append(summary,...Array.from(directPanel.childNodes));directPanel.append(details);}
 const directGroups=branch==='LONDRINA'?londrinaDirectGroups(rows,data):null;
 $('management-info').textContent=directGroups?`${rows.length} plano(s) · ${directGroups.length} operação(ões) · ${directGroups.filter(g=>g.contribution!=null).length} com contribuição direta calculada. Tributos pendentes de validação.`:`${rows.length} rota(s) no filtro · ${complete.length} com cálculo financeiro completo · ${incomplete} pendente(s).`;
 const metric=$('management-rank-metric').value;
 const minRoutes=Math.max(1,Math.min(1000,Number($('management-min-routes').value)||1));
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
 const ranking=(id,getKey,limit=0,reverse=false)=>{
  const groups=new Map();
  for(const r of complete){const key=getKey(r);if(!key)continue;
   if(!groups.has(key))groups.set(key,{key,margin:0,net:0,revenue:0,cost:0,routes:0});
   const g=groups.get(key);g.margin+=Number(r.margin);g.revenue+=Number(r.revenue);g.net+=Number(r.revenue)-Number(r.icms);g.cost+=Number(r.total);g.routes++;
  }
  const arr=[...groups.values()].filter(g=>g.routes>=minRoutes).map(g=>({...g,pct:g.net?100*g.margin/g.net:null}));
  arr.sort((x,y)=>{const av=metric==='percent'?(x.pct??-Infinity):x.margin,bv=metric==='percent'?(y.pct??-Infinity):y.margin;return (reverse?av-bv:bv-av)||y.routes-x.routes||x.key.localeCompare(y.key,'pt-BR');});
  const out=limit?arr.slice(0,limit):arr;
  const holder=$(id);
  if(!out.length){holder.innerHTML='<p class="muted">Nenhum grupo com dados completos e volume mínimo neste período.</p>';return;}
  const labels=['#','Grupo','Rotas','Receita líquida','Margem R$','Margem %'];
  holder.innerHTML=table(labels,out.map((g,i)=>[String(i+1),g.key,String(g.routes),managementMoney(g.net),managementMoney(g.margin),g.pct===null?'—':managementPct(g.pct)]));
  holder.querySelector('table').setAttribute('role','table');
  holder.querySelectorAll('thead,tbody').forEach(el=>el.setAttribute('role','rowgroup'));
  holder.querySelectorAll('thead tr').forEach(tr=>tr.setAttribute('role','row'));
  holder.querySelectorAll('th').forEach(th=>th.setAttribute('role','columnheader'));
  holder.querySelectorAll('tbody tr').forEach((tr,i)=>{
   tr.classList.add('management-ranking-row');tr.setAttribute('role','row');
   if(out[i].margin<0)tr.classList.add('management-negative');
   Array.from(tr.children).forEach((td,j)=>{td.dataset.managementLabel=labels[j];td.setAttribute('role','cell');});
  });
 };
 ranking('management-rank-drivers',r=>r.driver||'Sem motorista');
 ranking('management-rank-cities-best',r=>r.city&&r.city!=='—'?r.city:'',10);
 ranking('management-rank-cities-worst',r=>r.city&&r.city!=='—'?r.city:'',10,true);
 ranking('management-rank-profiles',r=>r.profile||'Perfil não identificado');
 let unmatched=0;
 ranking('management-rank-meso',r=>{if(r.branch==='LONDRINA')return '';const k=norm(r.city);if(!k||k==='—')return '';const found=managementMesoMap.get(k);if(!found)unmatched++;return found||'';});
 $('management-meso-info').textContent=`Mesorregiões IBGE: ${managementMesoMap.size} municípios mapeados pela base oficial · ${unmatched} rota(s) sem correspondência (não atribuídas). A classificação atual cobre somente municípios de SP; Londrina permanece sem classificação regional nesta visão.`;
 ranking('management-rank-combinations',r=>r.city&&r.city!=='—'?(r.profile||'Sem perfil')+' × '+r.city:'',20);

}
// V13.63 — Integração automática da classificação histórica de mesorregiões IBGE.
let managementMesoMap=new Map();
let managementIBGELoading=null;
const managementIBGECacheKey='innova_ibge_sp_mesorregioes_v1';
function managementIBGENormalize(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
}
function managementIBGEParse(items){
 if(!Array.isArray(items))throw Error('Formato inesperado da resposta do IBGE.');
 const map=new Map();
 for(const city of items){
  const name=managementIBGENormalize(city.nome);
  const meso=city.microrregiao?.mesorregiao?.nome;
  const uf=city.microrregiao?.mesorregiao?.UF?.sigla;
  if(name&&meso&&uf==='SP')map.set(name,meso);
 }
 if(map.size<600)throw Error('Base IBGE incompleta: '+map.size+' municípios de SP.');
 return map;
}
async function loadManagementIBGE(){
 if(managementIBGELoading)return managementIBGELoading;
 managementIBGELoading=(async()=>{
  const info=$('management-meso-info');
  try{
   const cached=JSON.parse(localStorage.getItem(managementIBGECacheKey)||'null');
   if(cached?.items){managementMesoMap=managementIBGEParse(cached.items);renderManagement();}
  }catch(err){console.warn('Cache IBGE indisponível:',err);}
  if(!managementMesoMap.size)info.textContent='Consultando municípios e mesorregiões na API oficial do IBGE…';
  try{
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),15000);
   let response;
   try{response=await fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios',{signal:controller.signal,headers:{Accept:'application/json'}});}
   finally{clearTimeout(timeout);}
   if(!response.ok)throw Error('HTTP '+response.status);
   const items=await response.json();
   managementMesoMap=managementIBGEParse(items);
   try{localStorage.setItem(managementIBGECacheKey,JSON.stringify({items,savedAt:new Date().toISOString()}));}catch(_){}
   renderManagement();
  }catch(err){
   if(!managementMesoMap.size)info.textContent='Base IBGE indisponível ('+err.message+'). Clique em Atualizar dados para tentar novamente; as regiões não serão estimadas.';
   else info.textContent+=' · Fonte: cache local; atualização IBGE indisponível.';
  }
 })().finally(()=>{managementIBGELoading=null;});
 return managementIBGELoading;
}
for(const id of ['management-rank-metric','management-min-routes'])$(id).addEventListener('change',renderManagement);
renderBranchButtons('management');
$('management-filter-toggle').onclick=()=>{$('management-filters').classList.toggle('management-filters-expanded');syncManagementFilters();};
for(const id of ['management-from','management-to']){
 const input=$(id),wrap=document.createElement('div'),display=document.createElement('span');
 wrap.className='management-date-wrap';display.className='management-date-display';display.setAttribute('aria-hidden','true');
 input.before(wrap);wrap.append(input,display);display.textContent='DD/MM/AAAA';
 input.addEventListener('input',()=>{managementPeriodExplicit=true;syncManagementPeriod();});
}
for(const btn of document.querySelectorAll('#management-filters [data-period]'))btn.onclick=()=>{
 const bounds=managementPeriodBounds(btn.dataset.period,today());if(!bounds)return;
 managementPeriodExplicit=true;managementSelectedPeriod=btn.dataset.period;[$('management-from').value,$('management-to').value]=bounds;renderManagement();
};
for(const id of ['management-branch','management-from','management-to','management-driver','management-profile','management-city'])$(id).addEventListener('change',()=>{if(id==='management-from'||id==='management-to')managementPeriodExplicit=true;renderManagement();});
$('management-refresh').onclick=()=>loadManagement().catch(e=>message(e.message,true));
$('management-clear').onclick=()=>{managementPeriodExplicit=true;for(const id of ['management-branch','management-from','management-to','management-driver','management-profile','management-city'])$(id).value='';renderManagement();};
$('billing-branch').onchange=()=>{billingPage=0;loadBilling(true).catch(e=>message(e.message,true));};
$('billing-filter').onclick=()=>{billingPage=0;loadBilling(true).catch(e=>message(e.message,true));};
$('billing-clear').onclick=()=>{for(const id of ['billing-quick-search','billing-driver','billing-year','billing-month','billing-fortnight','billing-profile','billing-margin','billing-payment-status','billing-date-from','billing-date-to']){if($(id))$(id).value='';};billingPage=0;loadBilling(true).catch(e=>message(e.message,true));};
$('billing-refresh').onclick=()=>loadBilling().catch(e=>message(e.message,true));
$('billing-prev').onclick=()=>{billingPage=Math.max(0,billingPage-1);loadBilling(true).catch(e=>message(e.message,true));};
$('billing-next').onclick=()=>{billingPage++;loadBilling(true).catch(e=>message(e.message,true));};

$('finance-refresh').onclick=()=>loadFinanceParams().catch(e=>message(e.message,true));

// Plano de embarque - PDF de todas as rotas filtradas na programação.
async function exportProgramPDF(){
 const btn=$('program-pdf');btn.disabled=true;setProgramToolbarLabel(btn,'Gerando PDF...','Gerando…');
 try{
  const items=[...v13Filtered];if(!items.length)throw Error('Nenhuma rota para exportar com os filtros selecionados.');
  for(let i=0;i<items.length;i+=100){const states=await rpc('pcd_v10_loading_states',{p_route_ids:items.slice(i,i+100).map(r=>Number(r.id))});for(const st of states||[])if(st.is_loaded)v13Loaded.add(Number(st.route_id));}
  if(!await paymentPdfReady())throw Error('Biblioteca PDF indisponível. Verifique sua conexão.');
  const timeKey=r=>String(r.loading_time||'99:99:99').padStart(8,'0');
  items.sort((a,b)=>String(a.loading_on||'9999-99-99').localeCompare(String(b.loading_on||'9999-99-99'))||timeKey(a).localeCompare(timeKey(b))||String(a.plan_number||'').localeCompare(String(b.plan_number||'')));
  const doc=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
  const navy=[7,43,82],blue=[15,72,122],ink=[34,55,75],muted=[91,109,128],green=[27,112,72];
  const loaded=window.innovaVisibleLoadedIds||new Set();
  const count=items.length,weight=items.reduce((n,r)=>n+(Number(r.gross_weight)||0),0),deliveries=items.reduce((n,r)=>n+(Number(r.delivery_count)||0),0);
  const dt=new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
  const head=()=>{
   doc.setFillColor(...navy);doc.rect(0,0,297,27,'F');doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('INNOVA  |  PLANO DE EMBARQUE',10,12);
   doc.setFont('helvetica','normal');doc.setFontSize(8);doc.text('3 Corações  ·  Sumaré/SP',10,19);doc.text('Emitido: '+dt,286,19,{align:'right'});
   doc.setTextColor(...ink);doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text('VEÍCULOS  '+count,10,34);doc.text('PESO  '+weight.toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg',78,34);doc.text('ENTREGAS  '+deliveries,163,34);
   doc.setFont('helvetica','normal');doc.setFontSize(7.5);doc.setTextColor(...muted);doc.text('Data: '+('Rota '+brDate($('route-date').value)+' · Solicitação '+brDate($('route-request-date').value))+'   ·   Perfil: '+($('route-profile').value||'Todos')+'   ·   Status: '+(selectedRouteStatuses().join(', ')||'Todos')+'   ·   Ordem: carregamento crescente',10,40);
  };
  head();
  const body=items.map((r,i)=>[String(i+1),brDate(r.loading_on),String(r.loading_time||'—'),String(r.plan_number||''),String(r.city||''),String(r.vehicle_profile||''),Number(r.gross_weight||0).toLocaleString('pt-BR',{maximumFractionDigits:2}),String(r.delivery_count||0),String(r.driver_name||'—'),String(r.plate||'—'),loaded.has(Number(r.id))?'CARREGADO':'PENDENTE']);
  doc.autoTable({startY:44,head:[['#','DATA CAR.','HORA','PLANO','CIDADE / REGIÃO','PERFIL','PESO (kg)','ENTREGAS','MOTORISTA','PLACA','CARREGAMENTO']],body,theme:'grid',showHead:'everyPage',
   styles:{font:'helvetica',fontSize:8,cellPadding:2.3,overflow:'linebreak',valign:'middle',textColor:ink,lineColor:[224,233,242],lineWidth:.15},
   headStyles:{fillColor:blue,textColor:[255,255,255],fontStyle:'bold',fontSize:7.2},alternateRowStyles:{fillColor:[246,249,252]},
   columnStyles:{0:{cellWidth:8},1:{cellWidth:24},2:{cellWidth:18},3:{cellWidth:25},4:{cellWidth:49},5:{cellWidth:20},6:{cellWidth:23},7:{cellWidth:18},8:{cellWidth:47},9:{cellWidth:24},10:{cellWidth:23}},
   margin:{left:9,right:9,top:44,bottom:15},
   didParseCell:data=>{if(data.section==='body'&&data.column.index===10&&data.cell.raw==='CARREGADO'){data.cell.styles.textColor=green;data.cell.styles.fontStyle='bold';data.cell.styles.fillColor=[229,246,235];}},
   didDrawPage:()=>{const page=doc.internal.getCurrentPageInfo().pageNumber;if(page>1)head();doc.setFontSize(7);doc.setTextColor(...muted);doc.text('INNOVA  ·  Plano de embarque  ·  Página '+page,287,202,{align:'right'});}
  });
  const name='INNOVA_PLANO_EMBARQUE_'+($('route-date').value||today()).replace(/\//g,'-')+'.pdf';doc.save(name);
 }catch(e){message(e.message,true);}finally{btn.disabled=false;setProgramToolbarLabel(btn,'Baixar PDF da programação','PDF');}
}
$('program-pdf').onclick=exportProgramPDF;

// Calendário operacional — fonte central pcd_calendar_nonbusiness_days.
const CAL_SCOPE='INNOVA_3C';
let calendarRows=[];
async function loadCalendar(){
 const year=Number($('calendar-year').value);
 const {data,error}=await db.from('pcd_calendar_nonbusiness_days').select('day,description,scope').eq('scope',CAL_SCOPE).gte('day',`${year}-01-01`).lte('day',`${year}-12-31`).order('day');
 if(error){$('calendar-feedback').textContent='Não foi possível consultar o calendário: '+error.message;return;}
 calendarRows=data||[];$('calendar-feedback').textContent=`${calendarRows.length} data(s) não operacional(is) cadastrada(s) em ${year}.`;
 const byMonth=Array.from({length:12},(_,i)=>calendarRows.filter(r=>Number(r.day.slice(5,7))===i+1));
 const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
 $('calendar-months').innerHTML=byMonth.map((items,i)=>`<div class="calendar-month"><div class="calendar-month-title">${monthNames[i]} <span>${items.length}</span></div>${items.length?items.map(r=>`<div class="calendar-event"><span class="calendar-date">${r.day.slice(8,10)}</span><span>${esc(r.description||'Dia não operacional')}</span></div>`).join(''):'<div class="calendar-empty">Sem feriados cadastrados</div>'}</div>`).join('');
 $('calendar-table').innerHTML='<table><thead><tr><th>Data</th><th>Descrição</th><th>Escopo</th></tr></thead><tbody>'+calendarRows.map(r=>`<tr><td>${r.day.slice(8,10)}/${r.day.slice(5,7)}/${r.day.slice(0,4)}</td><td>${esc(r.description||'—')}</td><td>${esc(r.scope)}</td></tr>`).join('')+'</tbody></table>';
}
$('calendar-year').onchange=loadCalendar;
$('calendar-refresh').onclick=loadCalendar;
$('calendar-add').onclick=async()=>{
 const day=$('calendar-day').value,description=$('calendar-description').value.trim();
 if(!day||!description){$('calendar-feedback').textContent='Informe a data e a descrição.';return;}
 if(calendarRows.some(r=>r.day===day)){$('calendar-feedback').textContent='Esta data já está cadastrada para INNOVA_3C.';return;}
 if(!confirm(`Cadastrar ${day.split('-').reverse().join('/')} como dia não operacional da INNOVA_3C?`))return;
 const btn=$('calendar-add');btn.disabled=true;
 try{
  const {error}=await db.from('pcd_calendar_nonbusiness_days').insert({day,description,scope:CAL_SCOPE});
  if(error)throw error;
  $('calendar-year').value=day.slice(0,4);
  if(!$('calendar-year').value){$('calendar-year').add(new Option(day.slice(0,4),day.slice(0,4)));$('calendar-year').value=day.slice(0,4);}
  $('calendar-description').value='';await loadCalendar();
 }catch(e){$('calendar-feedback').textContent='Não foi possível salvar: '+e.message+' (verifique as políticas de acesso/RLS).';}
 finally{btn.disabled=false;}
};

 // Mobile financeiro: controles originais permanecem ativos.
 {
 const panel=$('panel-billing'),filters=panel.querySelector('.billing-filter-grid');
 const toggle=document.createElement('button');toggle.type='button';toggle.className='billing-mobile-filter-toggle secondary';toggle.textContent='Filtros adicionais ▾';toggle.setAttribute('aria-expanded','false');
 toggle.onclick=()=>{const expanded=filters.classList.toggle('billing-filters-expanded');toggle.textContent=expanded?'Recolher filtros':'Filtros adicionais ▾';toggle.setAttribute('aria-expanded',String(expanded));};
 panel.querySelector('.head').append(toggle);
 }

/* Financial Mobile 4.0.6 — label existing payment cells without replacing controls */
{
 const ids=['pay-batch-drivers','payment-rows','payment-overview-table','pay-queue-table','pay-statement-table','pay-receipt-history'];
 for(const id of ids){
  const root=$(id);if(!root)continue;
  const label=()=>{for(const t of root.querySelectorAll('table')){
   const headers=Array.from(t.querySelectorAll('thead tr:last-child th'));
   if(!headers.length)continue;
   for(const tr of t.querySelectorAll('tbody tr')){
    if(tr.cells.length!==headers.length||Array.from(tr.cells).some(td=>td.colSpan!==1))continue;
    tr.classList.add('finance-mobile-record');
    Array.from(tr.cells).forEach((td,i)=>{td.dataset.financeLabel=headers[i].textContent.trim();});
   }
  }};
  new MutationObserver(label).observe(root,{childList:true,subtree:true});label();
 }
}
