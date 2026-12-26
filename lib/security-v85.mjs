const email=value=>String(value??'').trim().toLowerCase();
export function sessionTransition(active,event,session){
 if(!active?.id)return false;
 if(event==='SIGNED_OUT')return true;
 if(!['SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(event))return false;
 const next=session?.user;
 return !!next&&(String(next.id)!==String(active.id)||email(next.email)!==email(active.email));
}
export function assuranceLabel(level){
 if(level==='aal2')return 'Autenticação multifator verificada nesta sessão';
 if(level==='aal1')return 'Sessão com autenticação convencional';
 return 'Nível de autenticação indisponível';
}
