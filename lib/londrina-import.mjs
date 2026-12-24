const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const str=v=>String(v??'').trim();
const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function date(v,XLSX){if(v==null||v==='')return null;let s;if(v instanceof Date)s=v.toISOString().slice(0,10);else if(typeof v==='number'){const p=XLSX.SSF.parse_date_code(v);if(!p)throw Error('Data Excel inválida');s=[p.y,String(p.m).padStart(2,'0'),String(p.d).padStart(2,'0')].join('-')}else {s=str(v);if(/^\d{2}\/\d{2}\/\d{4}$/.test(s))s=s.split('/').reverse().join('-');else s=s.slice(0,10)}if(!validDate(s))throw Error('Data inválida: '+s);return s}
function amount(v){if(v==null||str(v)==='')return null;let s=str(v).replace(/^R\$\s*/,'').replace(/\s/g,'');if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');let n=Number(s);if(!s||!Number.isFinite(n)||n<0)throw Error('Valor inválido: '+v);return n}
const cents=x=>Math.round(x*100);
function customerCode(v){if(v==null||str(v)==='')return null;const s=str(v).replace(/\.0+$/,'').toUpperCase();if(!/^[A-Z0-9_-]{1,40}$/.test(s)||typeof v==='number'&&!Number.isSafeInteger(v))throw Error('Código de cliente inválido.');return /^\d+$/.test(s)?s.replace(/^0+(?=\d)/,''):s;}
function id(v,kind){let s=str(v).replace(/\.0+$/,'');if(!/^\d+$/.test(s)||s.length>(kind==='NF'?12:20)||kind==='OF'&&s.length<5)throw Error(kind+' inválida: '+s);return kind==='NF'?s.replace(/^0+(?=\d)/,''):s}
function sheet(XLSX,wb,name){const raw=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:null,blankrows:false});for(let k=0;k<Math.min(raw.length,20);k++){const h=raw[k].map(norm);if(h.includes('ordemdefrete')&&(h.includes('nnfe')||h.includes('nfe')||h.includes('nomedarota'))){return {name,h,rows:raw.slice(k+1).filter(r=>r.some(x=>x!==null&&str(x)!=='')),get(r,...keys){let i=keys.map(x=>h.indexOf(x)).find(x=>x>=0);return i===undefined?null:r[i]}}}}return null}
export function parseLondrinaWorkbook(XLSX,wb,loadingDate,sourceLabel){
 if(!validDate(loadingDate))throw Error('Informe a data real de carregamento.');
 const tabs=wb.SheetNames.map(n=>sheet(XLSX,wb,n)).filter(Boolean);
 const summary=tabs.find(x=>x.h.includes('nomedarota')&&x.h.includes('volumekg'));
 const raw=tabs.find(x=>norm(x.name)==='exportacaosapui5');
 const detailed=tabs.find(x=>norm(x.name)==='planilha2'&&(x.h.includes('nnfe')||x.h.includes('nfe')))||tabs.find(x=>x!==raw&&(x.h.includes('nnfe')||x.h.includes('nfe')));
 if(!detailed)throw Error('Aba de notas fiscais não localizada.');
 const invoiceMap=new Map(), routeMap=new Map(), warnings=[], blockers=[];
 for(const row of detailed.rows){const ofv=detailed.get(row,'ordemdefrete'), nfv=detailed.get(row,'nnfe','nfe');if(!str(ofv)&&!str(nfv))continue; if(norm(ofv)==='vazio'&&norm(nfv)==='vazio')continue;
  const of=id(ofv,'OF'),nf=id(nfv,'NF'),customer=str(detailed.get(row,'descricaocliente')),city=str(detailed.get(row,'cidade')),neighborhood=str(detailed.get(row,'bairro')),invoice_date=date(detailed.get(row,'datafaturamento'),XLSX),v=amount(detailed.get(row,'valordanfe'));
  if(!customer||!city||!invoice_date)throw Error('NF sem cliente, cidade ou data: '+nf);
  const key=of+'|'+nf, entry={order_number:of,invoice_number:nf,customer,customer_code:customerCode(detailed.get(row,'cliente','codigocliente','codcliente')),city,neighborhood,invoice_date,merchandise_value:v===null?null:cents(v)/100};
  if(invoiceMap.has(key)){if(JSON.stringify(invoiceMap.get(key))!==JSON.stringify(entry))throw Error('NF repetida com dados divergentes: '+nf);continue}
  invoiceMap.set(key,entry);
  if(!routeMap.has(of))routeMap.set(of,{cities:new Set(),dates:new Set(),weights:new Set(),vehicles:new Set()});const g=routeMap.get(of);g.cities.add(city);g.dates.add(invoice_date);
  const weight=amount(detailed.get(row,'peso'));if(weight!==null)g.weights.add(weight);
  const vehicle=str(detailed.get(row,'veiculo'));if(vehicle)g.vehicles.add(vehicle);
 }
 if(!invoiceMap.size)throw Error('Nenhuma nota encontrada.');
 // SAP export repeats invoice total on item rows. Only accept one consistent total per invoice, never sum it.
 if(raw){const sap=new Map(),codes=new Map();for(const row of raw.rows){const ofv=raw.get(row,'ordemdefrete'),nfv=raw.get(row,'nnfe','nfe');if(!str(ofv)||!str(nfv)||norm(ofv)==='vazio')continue;const key=id(ofv,'OF')+'|'+id(nfv,'NF');if(!invoiceMap.has(key))continue;const code=customerCode(raw.get(row,'cliente','codigocliente','codcliente'));if(code){if(codes.has(key)&&codes.get(key)!==code)throw Error('Código SAP divergente para NF '+key);codes.set(key,code)}const v=amount(raw.get(row,'valordanfe'));if(v===null)continue;const c=cents(v);if(sap.has(key)&&sap.get(key)!==c)throw Error('Valor SAP divergente para NF '+key);sap.set(key,c)}for(const [key,c] of sap){const i=invoiceMap.get(key);if(i.merchandise_value!==null&&cents(i.merchandise_value)!==c)throw Error('Valor da NF divergente entre abas: '+key);i.merchandise_value=c/100}for(const [key,code] of codes){const i=invoiceMap.get(key);if(i.customer_code&&i.customer_code!==code)throw Error('Código de cliente divergente entre abas: '+key);i.customer_code=code}}
 const summaryMap=new Map();if(summary)for(const row of summary.rows){const ofv=summary.get(row,'ordemdefrete');if(!str(ofv)||norm(ofv)==='vazio')continue;const of=id(ofv,'OF');if(summaryMap.has(of))throw Error('OF duplicada no resumo: '+of);summaryMap.set(of,{route_name:str(summary.get(row,'nomedarota')),vehicle_profile:str(summary.get(row,'veiculo')).split('-')[0]||null,delivery_count:amount(summary.get(row,'entregas')),gross_weight:amount(summary.get(row,'volumekg')),merchandise_value:amount(summary.get(row,'valorr'))})}
 const invoices=[...invoiceMap.values()];const routes=[];
 for(const [of,g] of routeMap){const i=invoices.filter(x=>x.order_number===of),known=i.every(x=>x.merchandise_value!==null),total=known?i.reduce((a,x)=>a+cents(x.merchandise_value),0)/100:null,s=summaryMap.get(of);if(summary&&!s)throw Error('OF sem resumo: '+of);if(g.weights.size>1&&!s)throw Error('Pesos de rota divergentes: '+of);if(g.vehicles.size>1&&!s)throw Error('Veículos divergentes: '+of);
  if(!known)warnings.push('OF '+of+': valor de uma ou mais NFs indisponível; conferir XML.');
  if(s?.merchandise_value!=null&&known&&Math.abs(cents(s.merchandise_value)-cents(total))>1)blockers.push({order_number:of,declared:cents(s.merchandise_value)/100,invoice_total:total,difference:(cents(total)-cents(s.merchandise_value))/100});
  if(s?.delivery_count!=null&&!Number.isInteger(s.delivery_count))throw Error('Quantidade de entregas inválida: '+of);
  routes.push({order_number:of,route_name:s?.route_name||([...g.cities].length===1?[...g.cities][0]:'OF '+of),loading_date:loadingDate,invoiced_on:g.dates.size===1?[...g.dates][0]:null,vehicle_profile:s?.vehicle_profile||[...g.vehicles][0]||null,delivery_count:i.every(x=>x.customer_code)?new Set(i.map(x=>x.customer_code)).size:null,gross_weight:s?.gross_weight??[...g.weights][0]??null,merchandise_value:s?.merchandise_value!=null?cents(s.merchandise_value)/100:total,source_label:sourceLabel})
 }
 if([...summaryMap.keys()].some(k=>!routeMap.has(k)))throw Error('Resumo contém OF sem notas.');
 return {routes,invoices,warnings,blockers};
}
