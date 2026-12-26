import {homeMetrics} from './home-v81.mjs?v=8.1.0';
export function branchBreakdown(entries,context,selected=''){
 if(!context||(!context.can_select_branch&&!context.branch_code))return null;
 const allowed=context.can_select_branch?[...new Set((context.branches||[]).map(b=>b.code).filter(Boolean))]:[context.branch_code];
 if(selected&&!allowed.includes(selected))throw Error('Filial não autorizada.');
 const codes=selected?[selected]:allowed;
 const groups=codes.map(code=>{
  const rows=entries.filter(e=>e.route.branch_code===code);
  return {code,...homeMetrics(rows),alerts:rows.filter(e=>Object.keys(e.reasons||{}).length>0).length};
 });
 const unmatched=context.can_select_branch&&!selected?entries.filter(e=>!e.route.branch_code).length:0;
 return {groups,unmatched};
}
