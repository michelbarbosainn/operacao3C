// Read-only operational exceptions. No inferred SLA, cost or delivery success.
export const categories = [
 ['unassigned','A emplacar','warning'],
 ['overdue','Data anterior · em aberto','warning'],
 ['gm','Em rota sem GreenMile informado','warning'],
 ['notboarded','Não embarcaram','warning'],
 ['quality','Dados a conferir','danger']
];
const clean = value => String(value ?? '').trim();
const fold = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const day = value => /^\d{4}-\d{2}-\d{2}/.test(clean(value)) ? clean(value).slice(0,10) : '';
const openStatuses = new Set(['EMPLACAR','PROGRAMADO','EM ROTA']);
export function scopedRoutes(rows, context, filters) {
 if(!context || (!context.can_select_branch && !context.branch_code)) throw Error('Vínculo de filial não validado.');
 const allowed = new Set((context.branches || []).map(b=>b.code));
 const branch = context.can_select_branch ? filters.branch : context.branch_code;
 if(context.can_select_branch && branch && !allowed.has(branch)) throw Error('Filial não autorizada.');
 const start=filters.start||'',end=filters.end||'';
 if(start && end && start>end) throw Error('Data inicial posterior à final.');
 return rows.filter(r=>{
  const code=clean(r.branch_code);
  if(branch ? code!==branch : code && !allowed.has(code)) return false;
  const dt=day(r.route_date);
  if((start || end) && !dt) return false;
  return (!start || dt>=start) && (!end || dt<=end);
 });
}
export function analyzeRoutes(rows,today,statusOf) {
 const entries=rows.map(route=>{
  const status=statusOf(route), date=day(route.route_date), reasons={};
  const active=route.is_active===true;
  const open=active && openStatuses.has(status);
  if(open && status==='EMPLACAR') reasons.unassigned=['Sem motorista escalado'];
  if(open && date && date<today) reasons.overdue=['Rota em aberto com data anterior a hoje; não equivale a atraso de SLA'];
  if(active && status==='EM ROTA' && !clean(route.gm_status)) reasons.gm=['GreenMile não informado'];
  if(status==='NÃO EMBARCOU') reasons.notboarded=['Status registrado de não embarque'];
  const defects=[];
  if(!clean(route.plan_number)) defects.push('Plano não informado');
  if(!clean(route.branch_code)) defects.push('Filial não informada');
  if(!date) defects.push('Data da rota não informada');
  if(!clean(route.city)) defects.push('Cidade não informada');
  if(open && status!=='EMPLACAR' && !clean(route.plate)) defects.push('Placa não informada');
  if(route.delivery_count==null || route.delivery_count==='' || !Number.isFinite(Number(route.delivery_count)) || Number(route.delivery_count)<0) defects.push('Quantidade de entregas ausente ou inválida');
  if(defects.length) reasons.quality=defects;
  return {route,status,date,reasons};
 });
 const counts=Object.fromEntries(categories.map(([key])=>[key,entries.filter(e=>e.reasons[key]).length]));
 const exceptions=entries.filter(e=>Object.keys(e.reasons).length);
 const priority=e=>e.reasons.quality?0:e.reasons.overdue?1:e.reasons.unassigned?2:e.reasons.gm?3:4;
 exceptions.sort((a,b)=>priority(a)-priority(b)||(a.date||'9999').localeCompare(b.date||'9999')||clean(a.route.plan_number).localeCompare(clean(b.route.plan_number),'pt-BR'));
 return {entries,exceptions,counts,total:entries.length};
}
export function searchEntries(entries,query) {
 const words=fold(query).split(/\s+/).filter(Boolean);
 return entries.filter(e=>{const r=e.route;const value=fold([r.plan_number,r.city,r.driver_name,r.plate,r.branch_code].join(' '));return words.every(w=>value.includes(w));});
}
export function routeTotals(entries) {
 const sum=items=>items.reduce((s,e)=>s+(Number(e.route.delivery_count)||0),0);
 const all=sum(entries),without=sum(entries.filter(e=>e.status!=='NÃO EMBARCOU'));
 return {all,without,difference:all-without};
}
