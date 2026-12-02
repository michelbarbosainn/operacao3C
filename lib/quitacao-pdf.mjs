// Template compartilhável: não acessa DOM, banco ou sessão.
function formatDate(v){if(!v)return '—';const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]}`:String(v);}
export function buildPaymentPdf({api,driver,selectedItems,paymentMode,paymentDate,reportOnly=false,statement=false,periodFrom:requestedFrom,periodTo:requestedTo}){
 if(!selectedItems.length || selectedItems.some(x=>!Number.isFinite(x.amount)||(reportOnly?x.amount<0:x.amount<=0)||x.st.balance==null||x.amount>x.st.balance+.001))throw new Error('Revise os valores selecionados antes de emitir o extrato.');
 const rows=selectedItems.map(x=>x.r);
 const doc=new api.jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
 if(typeof doc.autoTable!=='function')throw new Error('Módulo de tabelas PDF indisponível.');
 const money=v=>Number(Number(v)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const navy=[5,48,102],light=[212,234,245],gold=[255,198,75],ink=[20,46,74];
 const sum=fn=>selectedItems.reduce((n,x)=>n+Number(fn(x)||0),0);
 const total=sum(x=>x.st.due),paid=sum(x=>x.st.paid+x.st.settled),toPay=sum(x=>x.amount),remaining=sum(x=>x.st.balance)-toPay;
 const isAdvance=paymentMode==='ADVANCE';
 const isoDates=rows.map(r=>String(r.date||'').slice(0,10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
 const dateLabel=iso=>formatDate(iso);
 const periodFrom=requestedFrom?dateLabel(requestedFrom):isoDates.length?dateLabel(isoDates[0]):'—',periodTo=requestedTo?dateLabel(requestedTo):isoDates.length?dateLabel(isoDates[isoDates.length-1]):'—';
 const fmtDate=iso=>{const d=new Date(iso+'T12:00:00');return d.toLocaleDateString('pt-BR',{month:'long',year:'numeric'}).toUpperCase();};
 const subtitle=(statement?'EXTRATO FINANCEIRO':isAdvance?'ADIANTAMENTO':'QUITAÇÃO')+' · '+(isoDates.length?fmtDate(isoDates[0]):'PERÍODO SELECIONADO');
 const txt=(v,x,y,size=8,color=ink,bold=false,align='left')=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);doc.text(String(v),x,y,{align});};
 const header=()=>{doc.setFillColor(...navy);doc.rect(0,0,297,22,'F');txt('RELATÓRIO DE TRANSPORTE',9,10,15,[255,255,255],true);txt(subtitle,9,17,9,gold,true);doc.setFillColor(...light);doc.rect(9,27,279,13,'F');txt('MOTORISTA: '+driver,12,35,9,navy,true);txt('PERÍODO: '+periodFrom+' a '+periodTo,285,35,8,navy,true,'right');};
 header();
 const body=selectedItems.map(({r,st,amount})=>[dateLabel(r.date),String(r.plan||'—'),String(r.city||'—'),Number(r.weight||r.peso||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}),money(r.freight),money(r.toll),money(r.comp),money(st.due),money(st.paid+st.settled),money(amount)]);
 doc.autoTable({startY:44,margin:{left:9,right:9,top:44,bottom:27},head:[['DATA ROTA','PLANO','CIDADE REFERÊNCIA','PESO','FRETE','PEDÁGIO','COMPLEMENTO','TOTAL','PAGAMENTOS ANTERIORES','SALDO A PAGAR']],body,theme:'plain',showHead:'everyPage',styles:{font:'helvetica',fontSize:7.1,cellPadding:2.1,textColor:ink,overflow:'ellipsize',valign:'middle'},headStyles:{fillColor:light,textColor:navy,fontStyle:'bold',fontSize:6.8},alternateRowStyles:{fillColor:[246,250,253]},columnStyles:{0:{cellWidth:23},1:{cellWidth:25},2:{cellWidth:52},3:{cellWidth:24},4:{cellWidth:24},5:{cellWidth:23},6:{cellWidth:28},7:{cellWidth:24},8:{cellWidth:29},9:{cellWidth:27}},didDrawPage:()=>{if(doc.internal.getCurrentPageInfo().pageNumber>1)header();}});
 let y=doc.lastAutoTable.finalY+2;
 if(y+45>183){doc.addPage();header();y=48;}
 doc.setFillColor(...navy);doc.rect(9,y,279,8,'F');txt('TOTAIS · '+selectedItems.length+' FRETES',12,y+5.6,8,[255,255,255],true);txt(money(total),230,y+5.6,8,[255,255,255],true,'right');txt(money(paid),257,y+5.6,8,[255,255,255],true,'right');txt(money(toPay),285,y+5.6,8,[255,255,255],true,'right');
 y+=13;const x=170,w=118;
 const summary=reportOnly?[['TOTAL BRUTO DOS FRETES',total],['(-) ADIANTAMENTOS PAGOS',sum(x=>x.st.paid)],['(-) QUITAÇÕES ANTERIORES',sum(x=>x.st.settled)],['SALDO A PAGAR',toPay]]:[['TOTAL DO FECHAMENTO',total],['PAGAMENTOS ANTERIORES',paid],['VALOR DESTE FECHAMENTO',toPay],['SALDO REMANESCENTE',remaining]];
 for(const [i,[label,value]] of summary.entries()){
  const yy=y+i*8;doc.setFillColor(...(i===3?gold:i===0?navy:[235,243,249]));doc.rect(x,yy,w,8,'F');txt(label,x+3,yy+5.6,8,i===0?[255,255,255]:navy,true);txt(money(value),x+w-3,yy+5.6,8,i===0?[255,255,255]:navy,true,'right');
 }
 const pages=doc.internal.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);txt(statement?'INNOVA SOLUÇÕES LOGÍSTICAS · EXTRATO CONSULTIVO':'INNOVA SOLUÇÕES LOGÍSTICAS · FECHAMENTO DE AGREGADOS',9,202,7,[115,135,155]);txt('Página '+i+' de '+pages,287,202,7,[115,135,155],false,'right');}
 const filename='INNOVA_'+(statement?'EXTRATO':paymentMode==='ADVANCE'?'ADIANTAMENTO':'QUITACAO')+'_'+driver.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'_')+'_'+paymentDate+'.pdf';
 return {doc,filename};
}
