import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const html=read('index.html'),css=read('design-v7.css'),people=read('pessoas.html'),source=read('navigation-v7.js');
class Element {
 constructor(tag='button'){this.tag=tag;this.attrs={};this.children=[];this.hidden=false;this.disabled=false;this.style={};this.classes=new Set();this.classList={contains:c=>this.classes.has(c)};this.clicks=0;}
 setAttribute(k,v){this.attrs[k]=v;} getAttribute(k){return this.attrs[k]??null;} removeAttribute(k){delete this.attrs[k];}
 append(...items){this.children.push(...items);}
 addEventListener(name,fn){this[name+'_handler']=fn;}
 click(){this.clicks++;this.click_handler?.();}
 querySelector(q){if(q==='svg')return null;return this.sources?.[q.match(/"([^"]+)"/)?.[1]]??null;}
}
const main=new Element('main');main.classes.add('hidden');
const sidebar=new Element('aside'),menu=new Element(),body=new Element('body');
const tabs=['home','routes','sac','protocols','operational-summary'];sidebar.sources=Object.fromEntries(tabs.map(t=>[t,new Element()]));
let observers=[];
class MutationObserver {constructor(fn){observers.push(fn);}observe(){}}
const document={body,createElement:tag=>new Element(tag),getElementById:id=>({'main':main,'main-sidebar':sidebar,'mobile-menu-toggle':menu}[id])};
vm.runInNewContext(source,{document,MutationObserver});
const nav=body.children[0], [home,routes,sac,protocols,summary,more]=nav.children;
const refresh=()=>observers.forEach(fn=>fn());
assert.equal(nav.hidden,true);
routes.click();assert.equal(sidebar.sources.routes.clicks,0,'login cannot activate navigation');
main.classes.delete('hidden');sidebar.sources.routes.classes.add('active');refresh();
assert.equal(nav.hidden,false);home.click();assert.equal(sidebar.sources.home.clicks,1);assert.equal(routes.getAttribute('aria-current'),'page');
routes.click();assert.equal(sidebar.sources.routes.clicks,1);
sidebar.sources.sac.classes.add('hidden');refresh();assert.equal(sac.hidden,true);sac.click();assert.equal(sidebar.sources.sac.clicks,0);
sidebar.sources.sac.classes.delete('hidden');sidebar.sources.sac.disabled=true;refresh();assert.equal(sac.hidden,true);sac.click();assert.equal(sidebar.sources.sac.clicks,0);
sidebar.sources.routes.classes.delete('active');sidebar.sources.protocols.classes.add('active');refresh();assert.equal(routes.getAttribute('aria-current'),null);assert.equal(protocols.getAttribute('aria-current'),'page');
protocols.click();summary.click();assert.equal(sidebar.sources.protocols.clicks,1);assert.equal(sidebar.sources['operational-summary'].clicks,1);
sidebar.sources.protocols.classes.delete('active');refresh();assert.equal(more.getAttribute('aria-current'),'page');
more.click();assert.equal(menu.clicks,1);menu.setAttribute('aria-expanded','true');refresh();assert.equal(more.getAttribute('aria-expanded'),'true');
main.classes.add('hidden');refresh();more.click();assert.equal(menu.clicks,1);
assert.match(html,/design-v7\.css\?v=7\.0\.0/);assert.match(html,/navigation-v7\.js\?v=8\.1\.0/);
assert.match(people,/design-v7\.css\?v=7\.0\.0/);assert.match(people,/v7-people/);
for(const panel of ['routes','sac','protocols','occurrences','operational-summary','management','billing','accounts-payable']) {
 assert.match(html,new RegExp('id="panel-'+panel+'"'));
 assert.ok(css.includes('#panel-'+panel));
}
assert.match(css,/env\(safe-area-inset-bottom/);assert.match(css,/max-width:740px/);assert.match(css,/prefers-reduced-motion/);
assert.doesNotMatch(source,/\b(?:fetch|rpc|createClient|localStorage)\s*\(/);
console.log('V7: navigation authorization, login state, active status, menu forwarding, module coverage and mobile rules OK.');
