import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('app.js'),html=read('index.html'),css=read('visual-v6.css');
const start=source.indexOf('let opsSort='),end=source.indexOf("\nfor(const id of ['ops-date-start','ops-date-end']){",source.indexOf('async function loadOperationalSummary'));
assert.ok(start>0&&end>start);
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const makeControl=()=>({value:'',textContent:'',innerHTML:'',disabled:false,attrs:{},parentElement:{querySelector:()=>null},classList:{hidden:false,add(k){if(k==='hidden')this.hidden=true;},remove(k){if(k==='hidden')this.hidden=false;}},setAttribute(k,v){this.attrs[k]=v;}});
const ids=['ops-date-start','ops-date-end','ops-profile','ops-driver','ops-branch','ops-filter','ops-refresh','ops-info','ops-draft-info','ops-results','ops-detail','ops-kpis','ops-branch-comparison','ops-route-state','ops-status','ops-profiles','ops-client-ranking'];
const controls=Object.fromEntries(ids.map(id=>[id,makeControl()]));
const buttons=['today','week','month','all'].map(p=>({...makeControl(),dataset:{opsPeriod:p}}));
const route=(id,branch,plan,driver,status,date,deliveries,parent=null)=>({id,branch_code:branch,plan_number:plan,driver_name:driver==='A'?'ANA':'BRUNO',driver_id:driver,route_status:status,route_date:date,delivery_count:deliveries,parent_route_id:parent,gross_weight:100,vehicle_profile:'VAN',city:'CAMPINAS'});
const routes=[
 route(1,'SUMARE','P1','A','CONCLUÍDO','2026-12-24',3),
 route(2,'SUMARE','P2','B','CONTINUAR ROTA','2026-12-25',1,1),
 route(3,'LONDRINA','P3','A','CONCLUÍDO','2026-12-25',2),
 route(4,'LONDRINA','P4','A','PROGRAMADO','2026-12-25',2)
];
const invoices=[
 {id:1,plan_number:'P1',invoice_number:'N1',customer_code:'C1',customer_name:'Cliente 1',city:'CAMPINAS'},
 {id:2,plan_number:'P1',invoice_number:'N2',customer_code:'C2',customer_name:'Cliente 2',city:'CAMPINAS'},
 {id:3,plan_number:'P2',invoice_number:'N3',customer_code:'C1',customer_name:'Cliente 1',city:'CAMPINAS'},
 {id:4,plan_number:'P3',invoice_number:'N4',customer_code:'C3',customer_name:'Cliente 3',city:'CAMPINAS'},
 {id:5,plan_number:'P3',invoice_number:'N5',customer_code:'C4',customer_name:'Cliente 4',city:'CAMPINAS'}
];
let distanceReads=0,fail=false;
const coreContext={can_select_branch:true,branch_code:null};
const ctx={coreContext,$:id=>controls[id],norm,today:()=> '2026-12-25',brDate:d=>String(d).split('-').reverse().join('/'),coreBranchName:c=>({SUMARE:'Sumaré / SP',LONDRINA:'Londrina / PR'}[c]||c),queryBranch:()=>coreContext.can_select_branch?controls['ops-branch'].value||null:null,syncBranchButtons:()=>{},document:{querySelectorAll:()=>buttons},esc:x=>String(x??'').replace(/[&<>"]/g,'?'),routeDisplayStatus:r=>r.route_status,table:(h,r)=>JSON.stringify(r),topKpiUpdate:()=>{},topNum:x=>x,console,
 v13FetchAll:async()=>routes,
 rpc:async(name,args)=>{assert.equal(name,'pcd_v9_list_occurrences');if(fail&&args.p_plan==='P3')throw Error('SAC indisponível');return args.p_plan==='P1'?[{id:1,customer_code:'C1',status:'ENCERRADA',closing_result:'REENTREGA'}]:[];},
 mockFetch:async(name,columns,filter)=>{
  if(name==='pcd_billing_city_rates'){distanceReads++;return [{city:'CAMPINAS',distance_km:100}];}
  assert.equal(name,'pcd_v8_invoices');const q=filter({in:(key,values)=>({key,values})});return invoices.filter(x=>q.values.includes(x.plan_number));
 }
};
const api=vm.runInNewContext(source.slice(start,end)+"\nopsFetchPages=mockFetch;opsRenderDrivers=()=>{};({loadOperationalSummary,opsPeriodBounds,opsRate,opsEstimatedKm,opsSortDrivers,rows:()=>opsRows,details:()=>opsDetailRows})",ctx);
const j=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(j(api.opsPeriodBounds('week','2027-01-03')),['2026-12-28','2027-01-03']);
assert.deepEqual(j(api.opsPeriodBounds('month','2026-12-25')),['2026-12-01','2026-12-25']);
assert.equal(api.opsRate(0,0),null);
assert.equal(api.opsRate(null,10),null);
assert.equal(api.opsRate(0,10),0);
assert.equal(api.opsEstimatedKm({branch_code:'LONDRINA'},['CAMPINAS'],new Map([['CAMPINAS',100]])),null);
assert.equal(api.opsEstimatedKm({branch_code:'SUMARE'},['CAMPINAS'],new Map([['CAMPINAS',100]])),200);
assert.equal(api.opsEstimatedKm({branch_code:null},['CAMPINAS'],new Map([['CAMPINAS',100]])),null);
const sortRows=[{name:'Z',rate:null},{name:'B',rate:40},{name:'A',rate:100}];
assert.deepEqual(j(api.opsSortDrivers(sortRows,'rate',-1).map(r=>r.name)),['A','B','Z']);
assert.deepEqual(j(api.opsSortDrivers(sortRows,'rate',1).map(r=>r.name)),['B','A','Z']);
await api.loadOperationalSummary();
assert.equal(controls['ops-date-start'].value,'2026-12-01');
assert.equal(controls['ops-results'].classList.hidden,false);
assert.equal(api.rows().reduce((n,r)=>n+r.routes,0),3);
assert.equal(api.rows().reduce((n,r)=>n+r.deliveries,0),5,'continuity is not counted twice');
assert.equal(api.rows().reduce((n,r)=>n+r.completed,0),4);
assert.equal(api.rows().reduce((n,r)=>n+r.km,0),400);
assert.equal(api.rows().find(r=>r.key==='id:B').rate,null);
assert.deepEqual([...api.rows().find(r=>r.key==='id:A').branches],['SUMARE','LONDRINA']);
assert.equal(api.details().find(r=>r.branch==='LONDRINA').km,null);
assert.match(controls['ops-kpis'].innerHTML,/80%/);
assert.match(controls['ops-branch-comparison'].innerHTML,/data-branch="SUMARE"/);
assert.match(controls['ops-branch-comparison'].innerHTML,/data-branch="LONDRINA"/);
assert.match(controls['ops-route-state'].innerHTML,/Programadas<\/span><strong>1/);
assert.match(controls['ops-profiles'].innerHTML,/data-ops-label="Viagens executadas">3/);
assert.match(controls['ops-profiles'].innerHTML,/data-ops-label="Entregas únicas">5/);
assert.match(controls['ops-profiles'].innerHTML,/data-ops-label="Conclusão">80%/);
assert.equal(distanceReads,1);
controls['ops-branch'].value='LONDRINA';
await api.loadOperationalSummary();
assert.equal(api.rows().length,1);assert.equal(api.rows()[0].deliveries,2);assert.equal(api.rows()[0].kmCovered,0);
assert.equal(distanceReads,1,'Londrina does not query Sumaré distances');
assert.match(controls['ops-info'].textContent,/Londrina \/ PR/);
assert.equal(controls['ops-branch-comparison'].innerHTML,'');
coreContext.can_select_branch=false;coreContext.branch_code='SUMARE';controls['ops-branch'].value='LONDRINA';
await api.loadOperationalSummary();
assert.equal(api.rows().reduce((n,r)=>n+r.deliveries,0),3);
assert.equal(api.details().every(r=>r.branch==='SUMARE'),true,'restricted scope ignores stale selection');
coreContext.can_select_branch=true;coreContext.branch_code=null;controls['ops-branch'].value='';fail=true;
await api.loadOperationalSummary();
assert.equal(api.rows().every(r=>r.completed===null&&r.occurrences===null&&r.rate===null),true);
assert.match(controls['ops-client-ranking'].innerHTML,/consulta SAC incompleta/);
assert.match(controls['ops-kpis'].innerHTML,/Consulta SAC incompleta/);
assert.match(controls['ops-branch-comparison'].innerHTML,/—/);
assert.match(controls['ops-info'].textContent,/Consulta SAC incompleta/);
assert.equal(controls['ops-filter'].disabled,false);
assert.match(source,/\['route','sac','ops'\]/);
assert.match(html,/id="ops-branch" aria-label="Filial do Resumo Operacional"/);
assert.match(html,/id="ops-sort-select"/);
assert.match(css,/#panel-operational-summary #ops-kpis\{display:grid!important/);
assert.match(css,/grid-template-areas:"start end" "driver driver" "profile apply"/);
assert.match(html,/app\.js\?v=5\.2\.9\.9/);
console.log('Operational summary unit OK: branch authorization, period, continuity uniqueness, same-driver multifilial, KM by origin, missing SAC, null sort and responsive controls.');
