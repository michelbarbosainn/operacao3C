import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=read('index.html'),css=read('visual-v6.css'),app=read('app.js');
const panel=html.slice(html.indexOf('id="panel-sac"'),html.indexOf('id="sac-table"'));
for(const [field,id] of Object.entries({search:'sac-search',invoice:'sac-invoice',date:'sac-date',request:'sac-request-date',driver:'sac-driver',profile:'sac-profile',status:'sac-status-menu',apply:'sac-filter'})){
 assert.match(panel,new RegExp('data-filter-field="'+field+'"[^>]*>[\\s\\S]*?id="'+id+'"'));
 assert.equal((panel.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 assert.match(css,new RegExp('data-filter-field="'+field+'"\\]\\{grid-area:'+field+'!important'));
}
assert.match(panel,/id="sac-filter-info" class="muted" role="status" aria-live="polite"/);
assert.match(css,/grid-template-areas:"search date" "invoice apply"!important/);
assert.match(css,/grid-template-areas:"search date" "invoice request" "driver profile" "status apply"!important/);
assert.match(css,/sac-filters-expanded\)>div\[data-filter-field\]:is\(\[data-filter-field="search"\],\[data-filter-field="invoice"\],\[data-filter-field="date"\],\[data-filter-field="apply"\]\)\{display:block!important/);
assert.match(css,/#panel-sac>\.head\{display:grid!important;grid-template-columns:minmax\(0,1fr\)!important;grid-template-rows:max-content max-content!important/);
assert.match(app,/for\(const id of \['sac-date','sac-request-date'\]\)/);
assert.match(app,/if\(r\.plate\)meta\.append\(make\('sac-native-plate',r\.plate\)\)/);
const helper=app.slice(app.indexOf('function sacAppliedQueryText('),app.indexOf('function renderSacAppliedQueryInfo('));
const evaluate=runInNewContext(helper+';sacAppliedQueryText');
const base={count:2,routeDate:'2026-12-28',requestDate:'',invoice:'573904',search:'',driver:'',profile:'',statuses:'',branch:'LONDRINA',carryoverCount:1};
const args=[base.routeDate,base.requestDate,base.invoice,base.search,base.driver,base.profile,base.statuses,base.branch];
assert.equal(evaluate(base,...args).text,'2 rotas · 28/12/2026 · NF 573904 · 1 remanescente');
assert.equal(evaluate(base,...args).pending,false);
for(let i=0;i<args.length;i++){const changed=args.slice();changed[i]='mudança';assert.equal(evaluate(base,...changed).pending,true);}
const all={...base,count:1,routeDate:'',invoice:'',carryoverCount:0};
assert.equal(evaluate(all,'','','','','','','',all.branch).text,'1 rota · Todas as datas');
assert.match(app,/carryoverCount:filtered\.filter\(r=>r\.sac_carryover===true\)\.length/);
assert.match(app,/sacRouteMatchesInvoice\(r,invoice\)/);
assert.match(html,/app\.js\?v=5\.2\.9\.8/);
console.log('SAC clean unit OK: visible NF, compact dates, current applied query, carryover and unchanged route lookup.');
