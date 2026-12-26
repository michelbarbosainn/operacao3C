import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../visual-v6.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.disabled=false;this._classes=new Set();this.classList={add:(c)=>this._classes.add(c),contains:(c)=>this._classes.has(c),toggle:(c,v)=>v?this._classes.add(c):this._classes.delete(c)};this.value='';this.textContent='';}
 set className(v){this._classes=new Set(v.split(/ +/));}get className(){return [...this._classes].join(' ');}
 get firstElementChild(){return this.children[0];}get options(){return this.children;}
 append(...nodes){for(const n of nodes){n.remove?.();n.parentElement=this;this.children.push(n);}}
 prepend(n){n.remove?.();n.parentElement=this;this.children.unshift(n);}
 remove(){if(this.parentElement){const p=this.parentElement;p.children=p.children.filter(n=>n!==this);this.parentElement=null;}}
 replaceChildren(...nodes){for(const n of this.children)n.parentElement=null;this.children=[];this.append(...nodes);}
 add(n){this.append(n);}
 setAttribute(k,v){this.attributes[k]=v;}getAttribute(k){return this.attributes[k];}
 querySelectorAll(selector){return this.children.flatMap(n=>[(selector==='button'&&n.tag==='button'||selector.startsWith('.')&&n.classList.contains(selector.slice(1)))?n:null,...(n.querySelectorAll?.(selector)||[])].filter(Boolean));}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 closest(selector){return selector==='.data-panel'&&this.panel?this.panel:this.parentElement?.closest(selector)||null;}
 before(n){n.remove();const p=this.parentElement;n.parentElement=p;p.children.splice(p.children.indexOf(this),0,n);}
 dispatchEvent(e){this.onchange?.(e);}
}
class Option extends Element {constructor(text,value){super('option');this.textContent=text;this.value=value;}}
const elements={},get=id=>elements[id];
for(const prefix of ['route','sac']){
 const panel=new Element(),wrap=new Element(),filters=new Element(),select=new Element('select');
 panel.className='data-panel';filters.className='route-compact-filters';panel.append(filters,wrap);
 wrap.append(select);select.setAttribute('aria-label','Filial '+prefix);
 elements[prefix+'-branch-wrap']=wrap;elements[prefix+'-branch']=select;
 panel.panel=panel;
}
const requests=[],pages={routes:4,sac:3};let finish;
const ctx={console,$:get,document:{createElement:tag=>new Element(tag)},Option,Event:class{constructor(type){this.type=type;}},pages,loadRoutes:t=>{requests.push([t,get(t==='routes'?'route-branch':'sac-branch').value]);return new Promise(r=>finish=r);},message:e=>{throw Error(e);}};
const start=source.indexOf('const coreBranchName='),end=source.indexOf('async function loadDriverCatalog()',start);
const eventStart=source.indexOf("for(const p of ['route','sac'])$(p+'-branch').onchange="),eventEnd=source.indexOf('let sourceCatalog=',eventStart);
assert.ok(start>=0&&end>start&&eventStart>=0&&eventEnd>eventStart);
const api=vm.runInNewContext(source.slice(start,end)+'\n'+source.slice(eventStart,eventEnd)+'\n({coreBranchOptions,renderBranchButtons,syncBranchButtons,routeBranchIdentity})',ctx);
const branches=[{code:'SUMARE',name:'Sumaré',uf:'SP'},{code:'LONDRINA',name:'Londrina',uf:'PR'}];
for(const prefix of ['route','sac']){api.coreBranchOptions(get(prefix+'-branch'),branches,true);api.renderBranchButtons(prefix);}
const buttons=get('route-branch-wrap').querySelectorAll('button');
assert.equal(buttons.length,3);
assert.equal(buttons[0].getAttribute('aria-pressed'),'true');
assert.equal(buttons[2].textContent,'Londrina / PR');
assert.equal(get('route-branch-wrap').parentElement.children[0],get('route-branch-wrap'));
buttons[2].onclick();
assert.equal(get('route-branch').value,'LONDRINA');
assert.equal(get('sac-branch').value,'');
assert.deepEqual(requests,[['routes','LONDRINA']]);
assert.equal(pages.routes,0);
assert.ok(buttons.every(b=>b.disabled));
buttons[1].onclick();assert.equal(requests.length,1,'No concurrent branch change');
finish();await new Promise(r=>setImmediate(r));
assert.ok(buttons.every(b=>!b.disabled));
assert.equal(buttons[2].getAttribute('aria-pressed'),'true');
get('sac-branch-wrap').classList.add('hidden');api.renderBranchButtons('sac');assert.equal(get('sac-branch-wrap').querySelectorAll('button').length,0,'No branch controls for restricted users');
get('sac-branch-wrap').classList.toggle('hidden',false);
api.coreBranchOptions(get('sac-branch'),[{code:'LONDRINA',name:'Londrina',uf:'PR'}],false);
get('sac-branch').value='LONDRINA';api.renderBranchButtons('sac');assert.equal(get('sac-branch-wrap').querySelectorAll('button').length,1,'Only authorized branch options');
for(const branch of ['SUMARE','LONDRINA','OUTRA']){
 const row=new Element('tr'),cell=new Element('td'),card=new Element();row.append(cell);cell.append(card);
 api.routeBranchIdentity(row,card,branch);
 assert.equal(row.dataset.branch,branch);
 assert.equal(card.firstElementChild.className,'branch-label branch-label-mobile');
 assert.equal(cell.children[1].className,'branch-label branch-label-desktop');
}
const row=new Element('tr'),cell=new Element('td'),card=new Element();row.append(cell);cell.append(card);
api.routeBranchIdentity(row,card,null);assert.equal(row.dataset.branch,undefined,'Never infer branch');
api.routeBranchIdentity(row,card,'LONDRINA',false);assert.equal(cell.children.length,1,'No redundant desktop label in preview');
assert.match(css,/tr\[data-branch="SUMARE"\]\{--branch-accent:#a7b900/);
assert.match(css,/tr\[data-branch="LONDRINA"\]\{--branch-accent:#1495d1/);
assert.match(css,/\.branch-select-native\{display:none!important\}/);
assert.match(css,/min-height:44px!important/);
const cssVersion=html.match(/visual-v6\.css\?v=(\d+(?:\.\d+)+)/)?.[1];
const jsVersion=html.match(/app\.js\?v=(\d+(?:\.\d+)+)/)?.[1];
assert.ok(cssVersion,'Stylesheet version must be explicit');assert.equal(jsVersion,cssVersion,'CSS and app cache versions must match');
console.log('Multifilial design unit regression OK');
