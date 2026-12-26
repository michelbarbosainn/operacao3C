const dayMs=86400000;
const day=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return null;const d=new Date(value+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value?+d:null;};
export function previousPeriod(from,to){
 const a=day(from),b=day(to);
 if(a===null||b===null||a>b)return null;
 const span=b-a+dayMs;
 return {start:new Date(a-span).toISOString().slice(0,10),end:new Date(a-dayMs).toISOString().slice(0,10)};
}
const valid=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x));
export function financialComparison(current,previous){
 const fields=['net','margin','cost','marginPct'];
 return fields.map(key=>{
  const rawA=current?.[key],rawB=previous?.[key],a=valid(rawA)?Number(rawA):null,b=valid(rawB)?Number(rawB):null;
  const delta=a===null||b===null?null:a-b;
  const scale=Math.max(Math.abs(a??0),Math.abs(b??0),1);
  return {key,current:a,previous:b,delta,relative:delta===null||b<=0||key==='marginPct'?null:100*delta/b,scale};
 });
}
