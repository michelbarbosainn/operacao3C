import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../visual-v6.css',import.meta.url),'utf8');
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const panel=html.slice(html.indexOf('id="panel-routes"'),html.indexOf('id="panel-operational-summary"'));
for(const [field,id] of [['search','route-search'],['date','route-date'],['request','route-request-date'],['driver','route-driver'],['profile','route-profile'],['status','route-status-menu'],['apply','route-filter']]){
 assert.match(panel,new RegExp('data-filter-field="'+field+'"[^>]*>[\\s\\S]*?id="'+id+'"'),'filter '+field);
 assert.equal((panel.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
}
assert.match(css,/grid-template-rows:max-content max-content!important;grid-auto-rows:max-content!important/);
assert.match(css,/grid-template-columns:minmax\(0,1fr\) clamp\(118px,30vw,132px\)!important/);
assert.match(css,/grid-template-areas:"search date" "driver request" "status profile" "apply apply"!important/);
assert.match(css,/min-width:215px;max-width:none;width:auto;white-space:normal/);
assert.match(app,/<textarea id="neg-reason" maxlength="500" rows="2">/);
assert.match(app,/p_reason:\$\('neg-reason'\)\.value/);
assert.match(app,/<details class="londrina-tariff-version">/);
assert.match(css,/#modalbg>\.modal:has\(#neg-freight\) #modal-save\{width:100%/);
assert.match(html,/visual-v6\.css\?v=5\.2\.9\.9/);
assert.match(html,/app\.js\?v=5\.2\.9\.9/);
console.log('Clean layout regression OK: compact date, larger driver, compact toolbar, source disclosure and intact save controls.');
