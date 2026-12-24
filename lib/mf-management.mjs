import {attachMobileRouteCard} from './mf-mobile-route.mjs?v=5.2.6.3';
// Read-only management panel; authorization is enforced by the database RPC.
export function createManagement({db,isManager}) {
  const $=id=>document.getElementById(id);
  const names={SUMARE:'Sumaré',LONDRINA:'Londrina'};
  const cols=['Filial','Plano / OF','Data rota','Data car.','Hora car.','Rota / cidade','Peso kg','Valor NF','Entregas','Perfil','Motorista','Placa','Status rota','Carregado'];
  const date=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';
  const number=v=>v==null?'—':Number(v).toLocaleString('pt-BR');
  const money=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  let offset=0, request=0, total=0, opened=false;
  function clear(){ $('mgRows').replaceChildren();$('mgSummary').replaceChildren();$('mgVehicles').textContent='—';$('mgTotal').textContent='—';$('mgPage').textContent='—';$('mgPrev').disabled=$('mgNext').disabled=true; }
  function reset(){opened=false;request++;offset=0;clear();$('mgStatus').textContent='';}
  function form(){return {p_from:$('mgFrom').value,p_to:$('mgTo').value,p_branch:$('mgBranch').value,p_search:$('mgSearch').value,p_status:$('mgRouteStatus').value,p_loaded:$('mgLoaded').value,p_offset:offset};}
  function addRow(parent,values){const row=document.createElement('tr');values.forEach((v,i)=>{const td=document.createElement('td');td.dataset.label=cols[i];td.textContent=v==null||v===''?'—':String(v);if(i===12){const span=document.createElement('span');span.textContent=td.textContent;span.className='mf-pill '+({'EMPLACAR':'emplacar','PROGRAMADO':'programado','NÃO EMBARCOU':'no-board','EM ROTA':'loaded','CONTINUAR ROTA':'loaded'}[v]||'');td.replaceChildren(span);}row.append(td)});attachMobileRouteCard(row,{branch:values[0],plan:values[1],date:values[2],driver:values[10],meta:[values[6]+' kg',values[5]||'—',values[11]||'—'].join(' · '),status:values[12]});parent.append(row);}
  function show(d,f){total=Number(d.total||0);$('mgTotal').textContent=number(total);$('mgVehicles').textContent=number(d.vehicles);
    for(const code of ['SUMARE','LONDRINA']) {if(f.p_branch&&f.p_branch!==code)continue;const b=d.branches.find(x=>x.branch===code)||{};const k=document.createElement('div');k.className='kpi';const title=document.createElement('b');title.textContent=names[code];const v=document.createElement('strong');v.textContent=number(b.vehicles||0)+' veículos em rota';const detail=document.createElement('p');detail.textContent=number(b.routes||0)+' rotas · '+number(b.programmed||0)+' programadas · '+number(b.unassigned||0)+' a emplacar · '+number(b.completed||0)+' concluídas · '+number(b.loaded||0)+' carregadas';k.append(title,v,detail);if(b.unidentified){const note=document.createElement('p');note.textContent=b.unidentified+' rota(s) em andamento sem placa identificada';k.append(note)}$('mgSummary').append(k);}
    for(const r of d.rows)addRow($('mgRows'),[names[r.branch]||r.branch,r.plan,date(r.route_date),date(r.loading_date),r.loading_time?.slice(0,5),r.city,number(r.weight),money(r.merchandise),number(r.deliveries),r.profile,r.driver_name,r.plate,r.status,r.loaded?'SIM':'PENDENTE']);
    if(!d.rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=14;td.textContent='Nenhuma rota nos filtros.';tr.append(td);$('mgRows').append(tr);}
    $('mgPage').textContent='Página '+(Math.floor(offset/50)+1)+' de '+Math.max(1,Math.ceil(total/50));$('mgPrev').disabled=offset===0;$('mgNext').disabled=offset+50>=total;
  }
  async function load(){if(!opened||!isManager())return;const id=++request,f=form();clear();$('mgStatus').textContent='Consultando dados…';
    if(!f.p_from||!f.p_to||f.p_from>f.p_to||((Date.parse(f.p_to)-Date.parse(f.p_from))/86400000)>366){$('mgStatus').textContent='Informe um período válido de até 367 dias.';return;}
    try{const {data,error}=await db.rpc('innova_mf_management_routes_v1',f);if(id!==request||!opened||!isManager())return;if(error||!data)throw Error('Consulta indisponível');show(data,f);$('mgStatus').textContent='Dados atualizados · '+new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'});}
    catch{if(id===request&&opened){clear();$('mgStatus').textContent='Não foi possível consultar. Verifique sua sessão ou tente atualizar.';}}
  }
  function defaults(){ $('mgFrom').value=$('mgTo').value=today();for(const id of ['mgBranch','mgSearch','mgRouteStatus','mgLoaded'])$(id).value='';offset=0;}
  $('mgFilters').onsubmit=e=>{e.preventDefault();offset=0;load();};
  $('mgClear').onclick=()=>{defaults();load();};$('mgPrev').onclick=()=>{offset=Math.max(0,offset-50);load();};$('mgNext').onclick=()=>{if(offset+50<total){offset+=50;load();}};
  return {reset,open(){if(!isManager())return;opened=true;defaults();load();}};
}
