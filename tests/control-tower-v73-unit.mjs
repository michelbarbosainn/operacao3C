import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scopedRoutes,analyzeRoutes,searchEntries,routeTotals} from '../lib/control-tower-v73.mjs';
const route=(id,branch,status,date,more={})=>({id,branch_code:branch,route_status:status,route_date:date,plan_number:'P'+id,city:'Campinas',driver_name:'João',plate:'ABC1D23',delivery_count:10,is_active:true,...more});
const rows=[
 route(1,'SUMARE','EMPLACAR','2026-12-25',{driver_name:null,plate:null}),
 route(2,'LONDRINA','EM ROTA','2026-12-26',{gm_status:null}),
 route(3,'LONDRINA','NÃO EMBARCOU','2026-12-26'),
 route(4,'SUMARE','CONCLUÍDO','2026-12-24'),
 route(5,'SUMARE','PROGRAMADO','2026-12-20',{is_active:false}),
 route(6,'SUMARE','PROGRAMADO','2026-12-27',{plate:null,delivery_count:null}),
 route(7,'SUMARE','CONTINUAR ROTA','2026-12-20'),
 route(8,'OTHER','EMPLACAR','2026-12-25'),
 route(9,'','PROGRAMADO',null),
 route(10,'LONDRINA','EM ROTA','2026-12-26',{gm_status:'ENTREGANDO'})
];
const admin={can_select_branch:true,branches:[{code:'SUMARE'},{code:'LONDRINA'}]};
const sumare={can_select_branch:false,branch_code:'SUMARE'};
const scope=scopedRoutes(rows,admin,{});
assert.equal(scope.length,9);
assert.deepEqual(scopedRoutes(rows,sumare,{branch:'LONDRINA'}).map(x=>x.id),[1,4,5,6,7]);
assert.deepEqual(scopedRoutes(rows,admin,{branch:'LONDRINA',start:'2026-12-26',end:'2026-12-26'}).map(x=>x.id),[2,3,10]);
assert.throws(()=>scopedRoutes(rows,null,{}),/filial/);
assert.throws(()=>scopedRoutes(rows,admin,{branch:'OTHER'}),/autorizada/);
assert.throws(()=>scopedRoutes(rows,admin,{start:'2026-12-27',end:'2026-12-26'}),/posterior/);
const result=analyzeRoutes(scope,'2026-12-26',r=>r.route_status);
assert.deepEqual(result.counts,{unassigned:1,overdue:1,gm:1,notboarded:1,quality:2});
assert.equal(result.exceptions.length,5);
assert.equal(result.total,9);
assert.deepEqual(result.exceptions.find(e=>e.route.id===9).reasons.quality,['Filial não informada','Data da rota não informada']);
assert.deepEqual(routeTotals(result.entries),{all:80,without:70,difference:10});
assert.equal(searchEntries(result.entries,'joao abc1d23').length,7);
assert.equal(searchEntries(result.entries,'P2')[0].route.id,2);
assert.equal(searchEntries(result.entries,'não existe').length,0);
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8'),html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),css=readFileSync(new URL('../control-tower-v73.css',import.meta.url),'utf8');
assert.match(app,/v13FetchAll\('',context\.can_select_branch/);
assert.match(app,/towerScope\(routes\.value,context,filters\)/);
assert.match(app,/generation!==towerGeneration\|\|context!==coreContext\|\|tab!==/);
assert.match(app,/tower-finance'\)\.classList\.toggle\('hidden',!financeOwner/);
assert.match(app,/if\(t==='control-tower'\)await loadControlTower/);
assert.match(html,/id="panel-control-tower"/);assert.match(html,/data-tab="control-tower"/);assert.match(css,/@media\(max-width:740px\)/);
console.log('V7.3: escopo filial, filtros, estados ativos, alertas, dados ausentes, não embarques, busca, proteção UI e responsividade OK');
