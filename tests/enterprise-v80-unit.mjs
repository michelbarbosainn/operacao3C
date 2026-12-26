import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('enterprise-v80.css');
for(const p of ['index.html','pessoas.html']){
 const html=read(p);
 assert.ok(html.indexOf('enterprise-v80.css?v=8.0.0')>html.indexOf('premium-v71.css?v=7.1.0'));
}
assert.ok(read('index.html').indexOf('enterprise-v80.css')>read('index.html').indexOf('global-search-v77.css'));
assert.doesNotMatch(css,/display\s*:|visibility\s*:|position\s*:|overflow\s*:/,'visual layer cannot change visibility/layout');
assert.doesNotMatch(css,/\.hidden|branch-label|branch-option|data-status/,'existing branch and status cues are untouched');
assert.match(css,/\.tower-kpi\[data-tone=danger\]\s*\{border-top-color:var\(--v8-danger\)/);
assert.match(css,/\[aria-current=page\]/);
assert.match(css,/prefers-reduced-motion:reduce/);
const tokens=Object.fromEntries([...css.matchAll(/--(v8-[a-z-]+):(#\w{6});/g)].map(m=>[m[1],m[2]]));
const luminance=h=>{const rgb=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
const contrast=(a,b)=>{const l=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (l[0]+.05)/(l[1]+.05);};
for(const key of ['v8-ink','v8-muted','v8-navy','v8-positive','v8-warning','v8-danger'])assert.ok(contrast(tokens[key],tokens['v8-surface'])>=4.5,key+' text contrast');
assert.ok(contrast(tokens['v8-accent'],tokens['v8-navy'])>=4.5);
console.log('V8.0: token contrast, scope, stylesheet order, semantic accents and accessible navigation OK');
