// Explainable decision rules, not predictions or generative AI.
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
const rules=[
 ['quality','Dados a conferir','Revisar cadastro e consistência antes de decidir.','danger'],
 ['overdue','Rotas abertas de data anterior','Verificar continuidade ou reprogramação; não equivale a atraso de SLA.','warning'],
 ['unassigned','Rotas a emplacar','Revisar a disponibilidade e escalar motorista.','warning'],
 ['gm','GreenMile não informado','Conferir o acompanhamento das rotas em execução.','warning'],
 ['notboarded','Não embarques registrados','Revisar motivos e encaminhar a tratativa.','warning']
];
export function operationalInsights(result){
 if(!result||!result.counts)return null;
 return rules.flatMap(([key,title,action,tone])=>validCount(result.counts[key])&&result.counts[key]>0?[{key,title,action,tone,count:result.counts[key]}]:[]);
}
export function financeInsights(evidence,negative){
 if(!evidence||!Array.isArray(evidence.pending)||!validCount(evidence.complete)||!validCount(negative))return null;
 const out=[];
 if(negative)out.push({key:'negative',title:'Margem estimada negativa',count:negative,tone:'danger',action:'Revisar frete, pedágios e adicionais das rotas com cálculo completo.'});
 if(evidence.pending.length)out.push({key:'pending',title:'Cálculo financeiro pendente',count:evidence.pending.length,tone:'warning',action:'Conferir os componentes ausentes antes de avaliar rentabilidade.'});
 return out;
}
