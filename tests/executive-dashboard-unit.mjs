import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const s=read('app.js'),html=read('index.html'),css=read('visual-v6.css');
const code=s.slice(s.indexOf('const managementMoney='),s.indexOf('function renderManagementSummary('));
const buttons=['today','month','previous','all'].map(period=>({dataset:{period},setAttribute(k,v){this[k]=v;}}));
const inputs=Object.fromEntries(['management-from','management-to'].map(id=>[id,{value:'',parentElement:{querySelector(){return null;}}}]));
const ctx={esc:v=>String(v??'').replace(/[<>&"]/g,'?'),today:()=> '2027-01-01',document:{querySelectorAll:()=>buttons},$:id=>inputs[id]};
const api=vm.runInNewContext(code+'\n({managementPeriodBounds,managementMarginTrend,managementMarginTrendHtml,syncManagementPeriod,setSelected:p=>managementSelectedPeriod=p})',ctx);
const j=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(j(api.managementPeriodBounds('today','2026-12-25')),['2026-12-25','2026-12-25']);
assert.deepEqual(j(api.managementPeriodBounds('month','2026-12-25')),['2026-12-01','2026-12-31']);
assert.deepEqual(j(api.managementPeriodBounds('previous','2027-01-01')),['2026-12-01','2026-12-31']);
assert.deepEqual(j(api.managementPeriodBounds('previous','2028-03-01')),['2028-02-01','2028-02-29']);
assert.deepEqual(j(api.managementPeriodBounds('all','2026-12-25')),['','']);
assert.equal(api.managementPeriodBounds('unknown','2026-12-25'),null);
inputs['management-from'].value=inputs['management-to'].value='2027-01-01';
api.syncManagementPeriod();assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.period),['today']);
inputs['management-to'].value='2027-01-31';api.syncManagementPeriod();assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.period),['month']);
inputs['management-to'].value='2027-01-01';
api.setSelected('today');api.syncManagementPeriod();assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.period),['today']);
inputs['management-from'].value='2026-12-05';api.syncManagementPeriod();assert.equal(buttons.filter(b=>b['aria-pressed']==='true').length,0);
const complete=(date,margin)=>({date,branch:'SUMARE',revenue:1000,icms:100,total:600,margin});
const pending={date:'2026-12-25',branch:'LONDRINA',revenue:null,revenuePreview:1056,icms:null,total:640,margin:null};
const rows=[complete('2026-12-26',-50),complete('2026-12-25',100),pending,complete('2026-12-25',75),{...pending,date:'2026-12-27'},complete('2026-12-28',0),complete('',9999)];
assert.deepEqual(j(api.managementMarginTrend(rows)),[
 {date:'2026-12-25',margin:175,pending:1},
 {date:'2026-12-26',margin:-50,pending:0},
 {date:'2026-12-27',margin:null,pending:1},
 {date:'2026-12-28',margin:0,pending:0}
]);
const trend=api.managementMarginTrendHtml(rows);
assert.match(trend,/data-tone="negative"/);
assert.match(trend,/data-tone="positive"/);
assert.match(trend,/1 pend\./);
assert.match(trend,/left:50\.000%;width:50\.000%/);
assert.match(trend,/left:35\.714%;width:14\.286%/);
assert.match(trend,/—/);
assert.doesNotMatch(trend,/1\.056|NaN|Infinity/);
assert.equal(api.managementMarginTrendHtml([]),'');
const many=Array.from({length:10},(_,i)=>complete('2026-12-'+String(i+1).padStart(2,'0'),i));
assert.equal(api.managementMarginTrend(many).length,7);
assert.equal(api.managementMarginTrend(many)[0].date,'2026-12-04');
for(const key of ['today','month','previous','all'])assert.match(html,new RegExp('data-period="'+key+'" aria-pressed="false"'));
assert.match(s,/if\(!managementPeriodExplicit&&!\$\('management-from'\)\.value&&!\$\('management-to'\)\.value\)/);
assert.match(s,/managementPeriodExplicit=true;managementSelectedPeriod=btn\.dataset\.period/);
assert.match(css,/grid-template-columns:132px 132px minmax\(175px,1\.6fr\)/);
assert.match(css,/#panel-management #management-extra-filters \[data-management-field="driver"\]/);
assert.match(css,/#panel-management \.management-date-filter\{max-width:132px\}/);
assert.match(html,/app\.js\?v=5\.2\.9\.9/);
console.log('Executive dashboard OK: shortcuts including leap years, single selection, no pending revenue in trend, signed scale, zero/unknown distinction and latest seven dates.');
