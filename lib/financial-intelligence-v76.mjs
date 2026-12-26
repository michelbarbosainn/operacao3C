const valid=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
export function financialEvidence(rows,completeRows){
 const set=new Set(completeRows);
 const reasons=[['revenue','Receita não apurada'],['icms','ICMS não apurado'],['total','Custo agregado incompleto'],['margin','Margem não apurada']];
 const pending=[],linked=[];
 for(const row of rows){
  if(row.groupedSecondary){linked.push(row);continue;}
  if(set.has(row))continue;
  const missing=reasons.filter(([key])=>!valid(row[key])).map(([,name])=>name);
  if(!missing.length)missing.push('Revisar critérios da consolidação');
  pending.push({row,missing});
 }
 const usable=completeRows.length>0&&completeRows.every(r=>valid(r.deliveries)&&Number(r.deliveries)>=0&&valid(r.total)&&valid(r.revenue)&&valid(r.icms)&&valid(r.margin));
 const deliveries=usable?completeRows.reduce((n,r)=>n+Number(r.deliveries),0):null;
 const sum=fn=>completeRows.reduce((n,r)=>n+fn(r),0);
 const per=fn=>deliveries>0?sum(fn)/deliveries:null;
 return {total:rows.length,complete:completeRows.length,pending,linked,deliveries,
  costPerDelivery:per(r=>Number(r.total)),
  netPerDelivery:per(r=>Number(r.revenue)-Number(r.icms)),
  marginPerDelivery:per(r=>Number(r.margin))};
}
