// Shared route card for Londrina and consolidated management; table stays intact on desktop.
export function attachMobileRouteCard(row,{plan,date,driver,meta,status,branch,edit}){
 const first=row.cells[0];if(!first)return;
 row.classList.add('mf-route-row');
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const desktop=make('span','mf-desktop-cell');while(first.firstChild)desktop.append(first.firstChild);first.append(desktop);
 const card=make('div','mf-mobile-card'),head=make('div','mf-mobile-head');
 head.append(make('span','mf-mobile-plan','PLANO '+(plan||'—')),make('span','mf-mobile-date',date||'—'));
 if(branch)card.append(make('span','mf-mobile-branch',branch));
 card.append(head,make('strong','mf-mobile-driver',driver||'Motorista não informado'),make('div','mf-mobile-meta',meta));
 const foot=make('div','mf-mobile-footer');foot.append(make('span','mf-mobile-status',status||'—'));
 if(edit){const b=make('button','secondary','Editar escala');b.type='button';b.onclick=edit;foot.append(b);}
 const details=make('button','secondary','Detalhes ▾');details.type='button';details.setAttribute('aria-expanded','false');
 details.setAttribute('aria-label','Detalhes do plano '+(plan||'—'));
 details.onclick=()=>{const open=row.classList.toggle('mf-route-expanded');details.textContent=open?'Recolher ▴':'Detalhes ▾';details.setAttribute('aria-expanded',String(open));};
 foot.append(details);card.append(foot);first.append(card);
}
