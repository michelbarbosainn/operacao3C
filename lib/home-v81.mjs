// Read-only executive summary. No estimated delivery completion or financial data.
const fold=value=>String(value??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
function shift(day,delta){
 const date=new Date(day+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()+delta);
 return date.toISOString().slice(0,10);
}
export function homePeriod(period,day){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Data de referência inválida.');
 if(period==='today')return {start:day,end:day};
 if(period==='past7')return {start:shift(day,-6),end:day};
 if(period==='next7')return {start:day,end:shift(day,6)};
 if(period==='all')return {start:'',end:''};
 throw Error('Período inválido.');
}
export function homeMetrics(entries){
 const counts={total:entries.length,scheduled:0,onRoute:0,completed:0,unassigned:0,notboarded:0,other:0};
 const keys={'PROGRAMADO':'scheduled','EM ROTA':'onRoute','CONCLUIDO':'completed','EMPLACAR':'unassigned','NAO EMBARCOU':'notboarded'};
 for(const entry of entries)counts[keys[fold(entry.status)]||'other']++;
 return {...counts,completion:counts.total?100*counts.completed/counts.total:null};
}
export function homeGreeting(email,hour){
 const name=String(email??'').split('@')[0].split(/[._-]+/)[0].replace(/[^\p{L}]/gu,'');
 const first=String(email??'').toLowerCase()==='michelbarbosa@innovasl.com.br'?'Michel':name?name[0].toLocaleUpperCase('pt-BR')+name.slice(1):'';
 const greeting=hour<12?'Bom dia':hour<18?'Boa tarde':'Boa noite';
 return first?greeting+', '+first+'.':greeting+'.';
}
