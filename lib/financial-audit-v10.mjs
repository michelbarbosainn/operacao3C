// V10: pure financial audit. No writes, no change to payment rules.
export function auditRoutePayments(rows, stateOf, keyOf = r => String(r.routeId)) {
 const issues=[], seen=new Set();
 for(const r of rows){
  if(r.groupedSecondary) continue;
  const key=keyOf(r), s=stateOf(r);
  const add=code=>issues.push({routeId:key,branch:r.branch??null,code});
  if(seen.has(key)){add('DUPLICATE_ROUTE');continue;}
  seen.add(key);
  if(!r.branch)add('MISSING_BRANCH');
  if(s.due==null){add('UNKNOWN_COST');continue;}
  const values=[s.due,s.paid,s.settled,s.balance];
  if(values.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0)){add('INVALID_AMOUNT');continue;}
  const cents=v=>Math.round(v*100);
  if(cents(s.paid)+cents(s.settled)>cents(s.due))add('PAYMENT_EXCEEDS_COST');
  if(cents(s.balance)!==Math.max(0,cents(s.due)-cents(s.paid)-cents(s.settled)))add('BALANCE_MISMATCH');
  if(s.locked&&s.balance>0)add('LOCKED_WITH_BALANCE');
 }
 return issues;
}
