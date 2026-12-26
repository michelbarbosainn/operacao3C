// One alert entry per route; categories may overlap. Sync is separate from route counts.
export function notificationEntries(result,category='all'){
 if(!result||!Array.isArray(result.exceptions))return null;
 const present=result.exceptions.filter(e=>category==='all'||Object.hasOwn(e.reasons,category));
 return present;
}
export function syncNotification(status){
 if(!status||typeof status!=='object')return {tone:'unknown',label:'Sincronização indisponível',pending:null};
 const last=status.last_run;
 let label='Sem execução registrada',tone='unknown';
 if(last&&!last.finished_at){label='Sincronização em execução';tone='neutral';}
 else if(last?.finished_at&&last.ok===true){label='Última execução concluída';tone='positive';}
 else if(last?.finished_at&&last.ok===false){label='Última execução requer revisão';tone='warning';}
 else if(last?.finished_at){label='Resultado da última execução não informado';tone='unknown';}
 const pending=status.pending==null||status.pending===''?null:Number(status.pending);
 return {tone,label,pending:Number.isSafeInteger(pending)&&pending>=0?pending:null};
}
