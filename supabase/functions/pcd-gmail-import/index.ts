// INNOVA OC — Gmail import preview only. Never writes to database.
import { createClient } from "jsr:@supabase/supabase-js@2";
import XLSX from "npm:xlsx@0.18.5";
const get=(k:string)=>{const v=Deno.env.get(k);if(!v)throw Error(`Configuração ausente: ${k}`);return v};
const reply=(o:unknown,status=200)=>new Response(JSON.stringify(o),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const norm=(v:unknown)=>String(v??"").normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]/g,'').toLowerCase();
const fields=['Nº Nota fiscal','Dt. Faturamento','Cliente','Descrição Cliente','Ordem de Frete','Cidade','Peso Bruto','Valor da NFe'];
function number(v:unknown):number|null{if(v===null||v===undefined||String(v).trim()==='')return null;if(typeof v==='number')return Number.isFinite(v)?v:null;let s=String(v).replace(/R\$|kg|\s/gi,'');if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');else if(s.includes(','))s=s.replace(',','.');const n=Number(s);if(!Number.isFinite(n))throw Error('Número inválido');return n;}
function date(v:unknown):string|null{if(v===null||v===undefined||v==='')return null;let y:number,m:number,d:number;if(typeof v==='number'){const x=XLSX.SSF.parse_date_code(v);if(!x)throw Error('Data inválida');({y,m,d}=x)}else{const s=String(v).trim();let a=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(a){y=+a[1];m=+a[2];d=+a[3]}else{a=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(!a)throw Error('Data inválida');d=+a[1];m=+a[2];y=+a[3]}}const dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)throw Error('Data inválida');return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
type Invoice={invoice_number:string;invoiced_on:string|null;customer_code:string;customer_name:string;plan_number:string;city:string;gross_weight:number|null;invoice_value:number|null};
function parse(data:Uint8Array,warnings:string[]):Invoice[]{const wb=XLSX.read(data,{type:'array',cellDates:false});for(const sheet of wb.SheetNames){const grid=XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet],{header:1,raw:true,defval:''});const head=grid[0]?.map(norm)||[];if(!fields.every(f=>head.includes(norm(f))))continue;const val=(r:unknown[],f:string)=>r[head.indexOf(norm(f))];const rows:Invoice[]=[];for(let i=1;i<grid.length;i++){const r=grid[i];if(!r.some(x=>String(x??'').trim()))continue;const invoice_number=String(val(r,fields[0])??'').trim(),customer_code=String(val(r,fields[2])??'').trim(),plan_number=String(val(r,fields[4])??'').trim();if(!invoice_number||!customer_code||!plan_number){warnings.push(`Linha ${i+1}: ${!invoice_number?'sem NF':!customer_code?'sem cliente':'sem plano'}`);continue;}rows.push({invoice_number,invoiced_on:date(val(r,fields[1])),customer_code,customer_name:String(val(r,fields[3])??'').trim(),plan_number,city:String(val(r,fields[5])??'').trim(),gross_weight:number(val(r,fields[6])),invoice_value:number(val(r,fields[7]))})}return rows}throw Error('Cabeçalho de oito colunas não encontrado');}
function decode64url(s:string):Uint8Array{const b=s.replace(/-/g,'+').replace(/_/g,'/');const raw=atob(b+'='.repeat((4-b.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
async function refreshToken(cipher:string):Promise<string>{const parts=cipher.split(':');if(parts.length!==3||parts[0]!=='v1')throw Error('Formato do token armazenado inválido');const raw=Uint8Array.from(atob(get('GMAIL_TOKEN_ENCRYPTION_KEY')),c=>c.charCodeAt(0));if(raw.length!==32)throw Error('Chave AES inválida');const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(atob(parts[1]),c=>c.charCodeAt(0))},key,Uint8Array.from(atob(parts[2]),c=>c.charCodeAt(0))));}
function walk(p:any,items:any[]){if(p?.filename&&p?.body?.attachmentId)items.push(p);for(const child of p?.parts||[])walk(child,items)}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return reply({error:'Somente POST'},405);
 try{
  const expected=get('PCD_GMAIL_CRON_SECRET');if(expected.length<32)throw Error('Secret de execução deve ter pelo menos 32 caracteres');
  if(req.headers.get('x-cron-secret')!==expected)return reply({error:'Não autorizado'},401);
  const sb=createClient(get('SUPABASE_URL'),get('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:connections,error:connErr}=await sb.from('pcd_gmail_connections').select('google_email,encrypted_refresh_token').eq('status','ATIVO').limit(2);
  if(connErr)throw Error('Falha ao consultar conexão');if(!connections?.length)throw Error('Nenhuma conta Gmail ativa');if(connections.length!==1)throw Error('Mais de uma conexão ativa: selecionar conta explicitamente');
  const connection=connections[0];const refresh=await refreshToken(connection.encrypted_refresh_token);
  const oauth=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:get('GOOGLE_GMAIL_CLIENT_ID'),client_secret:get('GOOGLE_GMAIL_CLIENT_SECRET'),refresh_token:refresh,grant_type:'refresh_token'})});
  const tokens=await oauth.json();if(!oauth.ok||!tokens.access_token)throw Error('Não foi possível renovar acesso ao Gmail');
  const gmail=async(path:string)=>{const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{headers:{authorization:`Bearer ${tokens.access_token}`}});const j=await r.json();if(!r.ok)throw Error('Falha na Gmail API');return j};
  const body=await req.json().catch(()=>({}));
  const applying=body?.mode==='APLICAR';
  if(applying && body?.confirm!=='IMPORTAR_NOTAS_3C')return reply({error:'Confirmação explícita obrigatória'},400);
  if(body?.mode && !['SIMULAR','APLICAR'].includes(body.mode))return reply({error:'Modo inválido'},400);
  const q='subject:programação has:attachment newer_than:14d';
  const listing=await gmail('messages?'+new URLSearchParams({q,maxResults:'40'}));
  const result={mode:'SIMULACAO_SEM_GRAVACAO',account:connection.google_email,query:q,messages_scanned:0,files_matched:0,rows_total:0,new_rows:0,existing_rows:0,changed_fiscal_rows:0,unchanged_fiscal_rows:0,duplicate_rows_in_files:0,issues:[] as string[],files:[] as unknown[]};
  const unique=new Map<string,Invoice>();
  const attachments:{source_key:string;filename:string;rows:Invoice[]}[]=[];
  for(const entry of listing.messages||[]){result.messages_scanned++;const msg=await gmail(`messages/${encodeURIComponent(entry.id)}?format=full`);const subject=msg.payload?.headers?.find((h:any)=>h.name?.toLowerCase()==='subject')?.value||'';if(!norm(subject).includes('programacao'))continue;const parts:any[]=[];walk(msg.payload,parts);
   for(const part of parts){const name=String(part.filename||'');if(!/relat[oó]rio de status do pedido/i.test(name.normalize('NFC'))||!/\.xlsx$/i.test(name))continue;result.files_matched++;try{if(part.body.size>12*1024*1024)throw Error('Anexo maior que 12MB');const att=await gmail(`messages/${encodeURIComponent(entry.id)}/attachments/${encodeURIComponent(part.body.attachmentId)}`);const bytes=decode64url(att.data);if(bytes.length>12*1024*1024)throw Error('Anexo maior que 12MB');const warnings:string[]=[];const rows=parse(bytes,warnings);result.issues.push(...warnings.map(w=>`${name}: ${w}`));if(!rows.length)throw Error('Anexo sem notas');attachments.push({source_key:`${entry.id}:${part.body.attachmentId}`,filename:name,rows});result.rows_total+=rows.length;for(const row of rows){const k=JSON.stringify([row.plan_number,row.customer_code,row.invoice_number]);if(unique.has(k))result.duplicate_rows_in_files++;unique.set(k,row)}result.files.push({message_id:entry.id,filename:name,rows:rows.length})}catch(e){result.issues.push(`${name}: ${e instanceof Error?e.message:'erro desconhecido'}`)}}
  }
  const rows=[...unique.values()];const plans=[...new Set(rows.map(x=>x.plan_number))];const existing=new Map<string,any>();
  for(let i=0;i<plans.length;i+=80){const {data,error}=await sb.from('pcd_v8_invoices').select('plan_number,customer_code,invoice_number,invoiced_on,customer_name,city,gross_weight,invoice_value').in('plan_number',plans.slice(i,i+80));if(error)throw Error('Consulta de notas existentes falhou');for(const r of data||[])existing.set(JSON.stringify([r.plan_number,r.customer_code,r.invoice_number]),r)}
  for(const row of rows){const old=existing.get(JSON.stringify([row.plan_number,row.customer_code,row.invoice_number]));if(!old){result.new_rows++;continue}result.existing_rows++;const differs=['invoiced_on','customer_name','city','gross_weight','invoice_value'].some(k=>String(old[k]??'')!==String((row as any)[k]??''));if(differs)result.changed_fiscal_rows++;else result.unchanged_fiscal_rows++}
  if(!applying)return reply(result);
  // Nunca inicia gravação se qualquer arquivo falhou na leitura/validação.
  if(!attachments.length)return reply({...result,error:'Nenhum anexo válido para importar'},422);
  const actor=get('GMAIL_ALLOWED_USER_ID');
  const applied={mode:'APLICACAO_CONTROLADA',account:connection.google_email,files_total:attachments.length,
    files_processed:0,files_skipped:0,inserted:0,updated:0,unchanged:0,
    results:[] as unknown[],errors:[] as string[],issues:result.issues};
  // Cada anexo é transacional; reexecuções ignoram os anexos já concluídos.
  // Falhas em anexos posteriores NÃO revertem anexos anteriores.
  for(const a of attachments){
    // Elimina repetição dentro do mesmo anexo preservando a última ocorrência.
    const local=new Map<string,Invoice>();
    for(const row of a.rows)local.set(JSON.stringify([row.plan_number,row.customer_code,row.invoice_number]),row);
    const {data,error}=await sb.rpc('pcd_gmail_apply_attachment',{
      p_source_key:a.source_key,p_gmail_account:connection.google_email,
      p_filename:a.filename,p_actor:actor,p_rows:[...local.values()]});
    if(error){applied.errors.push(`${a.filename}: ${error.message}`);continue;}
    applied.results.push({filename:a.filename,...data});
    if(data?.status==='JA_PROCESSADO'){applied.files_skipped++;continue;}
    applied.files_processed++;
    applied.inserted+=Number(data?.inserted||0);
    applied.updated+=Number(data?.updated||0);
    applied.unchanged+=Number(data?.unchanged||0);
  }
  return reply(applied,applied.errors.length?207:200);
 }catch(e){console.error('Gmail preview:',e instanceof Error?e.message:'unknown');return reply({error:e instanceof Error?e.message:'Falha interna',mode:'SIMULACAO_SEM_GRAVACAO'},500)}
});
