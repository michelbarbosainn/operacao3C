import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const css=read('premium-v71.css'),html=read('index.html'),people=read('pessoas.html'),app=read('app.js');
for(const document of [html,people]) {
 const base=document.indexOf('design-v7.css?v=7.0.0'),premium=document.indexOf('premium-v71.css?v=7.1.0');
 assert.ok(base>=0&&premium>base,'V7.1 must load after the legacy design system');
}
const clean=css.replace(/\/\*[\s\S]*?\*\//g,'');
let depth=0;
for(const c of clean){if(c==='{')depth++;if(c==='}')depth--;assert.ok(depth>=0);}
assert.equal(depth,0,'balanced CSS blocks');
assert.match(css,/border-top:3px solid var\(--v71-kpi-tone\)!important/);
assert.match(app,/routes:\['Rotas ofertadas','Programadas','A emplacar','Não embarcaram','Peso total','Entregas totais'\]/);
assert.match(app,/sac:\['Rotas acompanhadas','Em rota','Concluídas','Não embarcaram','Entregas previstas','Ocorrências'\]/);
assert.match(css,/#panel-routes:not\(\.hidden\)[^\n]+:nth-child\(2\)/);
assert.match(css,/#panel-routes:not\(\.hidden\)[^\n]+:is\(:nth-child\(3\),:nth-child\(4\)\)/);
assert.match(css,/#panel-sac:not\(\.hidden\)[^\n]+:is\(:nth-child\(2\),:nth-child\(3\)\)/);
assert.match(css,/#panel-sac:not\(\.hidden\)[^\n]+:is\(:nth-child\(4\),:nth-child\(6\)\)/);
for(const id of ['program-pdf','londrina-sync-btn','refresh-routes','refresh-sac','route-filter','sac-filter']){
 assert.ok(html.includes('id="'+id+'"'),id);
}
assert.ok(app.includes("$(prefix+'-filter').onclick"));
assert.ok(app.includes("$('refresh-'+which).onclick"));
assert.match(css,/#program-pdf,#londrina-sync-btn,#refresh-routes,\.program-mobile-toggle\):not\(\.hidden\)/);
assert.match(css,/min-height:44px!important/);
assert.match(css,/background:transparent!important;color:#34536f/);
assert.doesNotMatch(css,/\.hidden\s*\{[^}]*display:/);
assert.match(css,/billing-summary-result\.billing-summary-expense\[data-billing-metric\]/);
assert.match(css,/#pay-queue-summary/);
assert.match(css,/#cards > article/);
console.log('V7.1: stylesheet order, explicit KPI mapping, compact mobile actions, hidden action preservation and markup contracts OK.');
