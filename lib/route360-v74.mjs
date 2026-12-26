export function route360Evidence(route,status,loading,invoiceEvidence,occurrenceEvidence){
 const known=value=>value!==null&&value!==undefined&&String(value).trim()!=='';
 const result=[
  {label:'Plano recebido',state:known(route.plan_number)?'registered':'unknown',detail:known(route.plan_number)?String(route.plan_number):'Identificador ausente'},
  {label:'Programação',state:known(route.driver_name)||known(route.driver_id)?'registered':'pending',detail:route.driver_name||'Sem nome de motorista informado'},
  {label:'Carregamento',state:loading==null?'unknown':loading?'registered':'pending',detail:loading==null?'Não foi possível confirmar':loading?'Carregamento registrado':'Sem marcação de carregamento'},
  {label:'Execução e SAC',state:status==='CONCLUÍDO'?'registered':status==='NÃO EMBARCOU'?'attention':'current',detail:status||'Status não informado'},
  {label:'Notas vinculadas',state:invoiceEvidence==null?'unknown':invoiceEvidence>0?'registered':'pending',detail:invoiceEvidence==null?'Consulta indisponível':invoiceEvidence+' nota(s) encontradas'},
  {label:'Ocorrências',state:occurrenceEvidence==null?'unknown':occurrenceEvidence.open>0?'attention':'current',detail:occurrenceEvidence==null?'Consulta indisponível':occurrenceEvidence.open+' em aberto · '+occurrenceEvidence.total+' registradas'}
 ];
 return result;
}
export function uniqueEvidence(rows,key){
 const map=new Map();
 for(const row of rows){const id=key(row);if(id!=null&&id!=='')map.set(String(id),row);}
 return [...map.values()];
}
