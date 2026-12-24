import {createClient} from "npm:@supabase/supabase-js@2.49.8";
import XLSX from "npm:xlsx@0.18.5";
import AdmZip from "npm:adm-zip@0.5.16";
import {XMLParser,XMLValidator} from "npm:fast-xml-parser@4.5.3";
import {Buffer} from "node:buffer";
import {parseLondrinaWorkbook} from "./londrina-import.mjs";
const get=(k:string)=>{const v=Deno.env.get(k);if(!v)throw Error("Configuração ausente: "+k);return v};
function decode64url(s:string):Uint8Array{const b=s.replace(/-/g,'+').replace(/_/g,'/');const raw=atob(b+'='.repeat((4-b.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
async function refreshToken(cipher:string):Promise<string>{const parts=cipher.split(':');if(parts.length!==3||parts[0]!=='v1')throw Error('Formato do token armazenado inválido');const raw=Uint8Array.from(atob(get('GMAIL_TOKEN_ENCRYPTION_KEY')),c=>c.charCodeAt(0));if(raw.length!==32)throw Error('Chave AES inválida');const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(atob(parts[1]),c=>c.charCodeAt(0))},key,Uint8Array.from(atob(parts[2]),c=>c.charCodeAt(0))));}
function walk(p:any,items:any[]){if(p?.filename&&p?.body?.attachmentId)items.push(p);for(const child of p?.parts||[])walk(child,items)}

const ACCOUNT="michelbarbosa@innovasl.com.br", SENDER="tatianaknapp@3coracoes.com.br", BUCKET="innova-londrina-mail", ORIGIN="https://operacao3c.vercel.app";
const cors={"access-control-allow-origin":ORIGIN,"access-control-allow-headers":"authorization, apikey, x-client-info, content-type","access-control-allow-methods":"POST, OPTIONS","content-type":"application/json","cache-control":"no-store"};
const reply=(obj:any,status=200)=>new Response(JSON.stringify(obj),{status,headers:cors});
const normalize=(x:any)=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/gi,"").toLowerCase();
const cents=(v:any)=>{const n=Number(v);if(v===null||v===""||!Number.isFinite(n)||n<0)throw Error("Valor fiscal inválido");return Math.round(n*100)};
const safe=(x:string)=>x.replace(/[^a-zA-Z0-9_.-]/g,"_").slice(-150);
const hash=async(b:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
function dateFromSubject(subject:string,received:string){
 const m=subject.match(/^Carregamento\s+(Capital|Interior)\s+(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?\s*-\s*Innova\s*$/i);
 if(!m)throw Error("Assunto não corresponde ao padrão de Londrina.");
 const y=Number(m[4]||new Date(received).toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"}).slice(0,4));
 const v=y+"-"+m[3].padStart(2,"0")+"-"+m[2].padStart(2,"0");
 const ms=Date.parse(v+"T12:00:00Z");
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==v||Math.abs(ms-Date.parse(received))>10*86400000)throw Error("Data de carregamento ambígua ou distante do e-mail.");
 return {kind:m[1].toUpperCase(),date:v};
}
function zipEntries(bytes:Uint8Array,max=150*1024*1024){
 const zip=new AdmZip(Buffer.from(bytes));const entries=zip.getEntries().filter(e=>!e.isDirectory);
 if(!entries.length||entries.length>2500||entries.reduce((a,e)=>a+e.header.size,0)>max||entries.some(e=>e.header.size>24*1024*1024||e.entryName.includes("../")||e.entryName.startsWith("/")||e.entryName.includes("\\")))throw Error("ZIP fora dos limites de segurança.");
 return entries;
}
function xmlRecords(bytes:Uint8Array,path:string){
 const entries=zipEntries(bytes,60*1024*1024);const out:any[]=[];
 const parser=new XMLParser({ignoreAttributes:false,removeNSPrefix:true,parseTagValue:false,processEntities:false});
 for(const e of entries){if(!/\.xml$/i.test(e.entryName))throw Error("Arquivo inesperado dentro do ZIP fiscal.");
  const xml=e.getData().toString("utf8");if(xml.length>2*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw Error("XML fiscal inválido ou não seguro.");
  const root=parser.parse(xml);const inf=(root.nfeProc?.NFe??root.NFe)?.infNFe;if(!inf)throw Error("XML sem NF-e.");
  const key=String(inf["@_Id"]??"").replace(/^NFe/,"");const nf=String(inf.ide?.nNF??"").replace(/^0+(?=\d)/,"");
  if(!/^\d{44}$/.test(key)||!/^\d{1,12}$/.test(nf)||String(Number(key.slice(25,34)))!==nf||!inf.dest?.enderDest?.xMun)throw Error("Chave ou identificação NF-e inválida.");
  const v=inf.total?.ICMSTot?.vNF;if(v==null)throw Error("XML sem total da nota.");
  out.push({invoice_number:nf,access_key:key,merchandise_value:cents(v)/100,city:String(inf.dest.enderDest.xMun),package_path:path,xml_filename:e.entryName});
 }
 if(new Set(out.map(x=>x.access_key)).size!==out.length||new Set(out.map(x=>x.invoice_number)).size!==out.length)throw Error("Chave NF-e ou numeração ambígua no ZIP.");
 return out;
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return reply({error:"Somente POST"},405);
 try{
 const sb=createClient(get("SUPABASE_URL"),get("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
 const secret=req.headers.get("x-innova-cron");
 if(secret){const r=await sb.rpc("innova_mf_mail_authorize_cron",{p_secret:secret});if(r.error||r.data!==true)return reply({error:"Não autorizado"},401);}
 else{
  const token=req.headers.get("authorization")?.replace(/^Bearer\s+/i,"");if(!token)return reply({error:"Não autorizado"},401);
  const {data,error}=await sb.auth.getUser(token);if(error||!data.user)return reply({error:"Não autorizado"},401);
  const a=await sb.from("innova_mf_access").select("role,active,branch_code").eq("user_id",data.user.id).maybeSingle();
  if(a.error||!a.data?.active||a.data.role!=="ADMIN")return reply({error:"Acesso restrito a administradores"},403);
 }
 const c=await sb.from("pcd_gmail_connections").select("google_email,encrypted_refresh_token,authorized_by").eq("status","ATIVO").eq("google_email",ACCOUNT).limit(2);
 if(c.error||c.data?.length!==1)throw Error("Conexão Gmail autorizada indisponível.");
 const connection=c.data[0], refresh=await refreshToken(connection.encrypted_refresh_token);
 const oauth=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:get("GOOGLE_GMAIL_CLIENT_ID"),client_secret:get("GOOGLE_GMAIL_CLIENT_SECRET"),refresh_token:refresh,grant_type:"refresh_token"})});
 const tokens=await oauth.json();if(!oauth.ok||!tokens.access_token)throw Error("Não foi possível renovar acesso ao Gmail.");
 const gmail=async(path:string)=>{const r=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/"+path,{headers:{authorization:"Bearer "+tokens.access_token}});if(!r.ok)throw Error("Falha na Gmail API: "+r.status);return await r.json()};
 const stats={scanned:0,imported:0,divergences:0,errors:0,skipped:0};
 // Fixed start avoids silently dropping unprocessed messages after an outage. Gmail pagination is bounded.
 const entries:any[]=[];let page="";
 do{const q=new URLSearchParams({q:"from:"+SENDER+" subject:Carregamento has:attachment after:2026/12/21 -in:spam -in:trash",maxResults:"100"});if(page)q.set("pageToken",page);const l=await gmail("messages?"+q);entries.push(...(l.messages??[]));page=l.nextPageToken||"";}while(page&&entries.length<500);
 if(page)throw Error("Volume de mensagens acima do limite; solicite revisão administrativa.");
 for(const entry of entries.reverse()){
  if(stats.scanned>=12)break;
  const existing=await sb.from("innova_mf_mail_batches").select("status,updated_at,attempt_id").eq("message_id",entry.id).maybeSingle();if(existing.error)throw Error("Falha na leitura do histórico.");
  if(existing.data&&(["IMPORTADO","DIVERGENCIA"].includes(existing.data.status)||Date.now()-Date.parse(existing.data.updated_at)<30*60000)){stats.skipped++;continue;}
  const msg=await gmail("messages/"+encodeURIComponent(entry.id)+"?format=full");
  const head=(name:string)=>String(msg.payload?.headers?.find((h:any)=>h.name.toLowerCase()===name)?.value??"");
  const from=head("from");const addr=(from.match(/<([^<>]+)>$/)?.[1]??from).trim().toLowerCase();if(addr!==SENDER){stats.skipped++;continue}
  const subject=head("subject"),received=new Date(Number(msg.internalDate)).toISOString(),attempt=crypto.randomUUID();
  const claim={message_id:entry.id,subject:subject.slice(0,300),received_at:received,status:"PROCESSANDO",attempt_id:attempt,updated_at:new Date().toISOString()};
  let claimed;
  if(existing.data)claimed=await sb.from("innova_mf_mail_batches").update(claim).eq("message_id",entry.id).eq("attempt_id",existing.data.attempt_id).select("message_id");
  else claimed=await sb.from("innova_mf_mail_batches").upsert(claim,{onConflict:"message_id",ignoreDuplicates:true}).select("message_id");
  if(claimed.error||!claimed.data?.length){stats.skipped++;continue}
  stats.scanned++;
  const files:any[]=[];let routes=0,nfs=0,xmlCount=0,kind=null,date=null;
  const finish=async(status:string,detail:string)=>{const r=await sb.from("innova_mf_mail_batches").update({status,detail:detail.slice(0,1200),files,routes_count:routes,invoices_count:nfs,xml_count:xmlCount,kind,loading_date:date,updated_at:new Date().toISOString()}).eq("message_id",entry.id).eq("attempt_id",attempt).eq("status","PROCESSANDO");if(r.error)throw Error("Falha ao registrar resultado.");};
  try{
   const dt=dateFromSubject(subject,received);kind=dt.kind;date=dt.date;
   const d=await sb.from("innova_mf_mail_batches").update({kind,loading_date:date}).eq("message_id",entry.id).eq("attempt_id",attempt);if(d.error)throw Error("Falha ao gravar data da mensagem.");
   const parts:any[]=[];walk(msg.payload,parts);
   const accepted=parts.filter(p=>/\.(xlsx|zip|pdf)$/i.test(p.filename));if(accepted.length>20||accepted.reduce((sum,p)=>sum+Number(p.body.size||0),0)>35*1024*1024)throw Error("Lote excede limite de anexos.");
   const xlsx=accepted.filter(p=>/\.xlsx$/i.test(p.filename)),zips=accepted.filter(p=>/\.zip$/i.test(p.filename));
   if(xlsx.length!==1||zips.length!==1)throw Error("O e-mail deve conter exatamente uma planilha e um ZIP fiscal.");
   let workbook:any,xml:any[]=[];
   for(const part of accepted){
    if(Number(part.body.size)>16*1024*1024)throw Error("Anexo acima de 16 MB.");
    const att=await gmail("messages/"+encodeURIComponent(entry.id)+"/attachments/"+encodeURIComponent(part.body.attachmentId));
    const bytes=decode64url(att.data);if(bytes.length>16*1024*1024)throw Error("Anexo acima de 16 MB.");
    const digest=await hash(bytes),path=safe(entry.id)+"/"+digest+"-"+safe(part.filename);
    const r=await sb.storage.from(BUCKET).upload(path,bytes,{contentType:/\.pdf$/i.test(part.filename)?"application/pdf":/\.zip$/i.test(part.filename)?"application/zip":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",upsert:true});
    if(r.error)throw Error("Falha ao arquivar anexo.");
    files.push({name:part.filename,path,sha256:digest,bytes:bytes.length});
    if(/\.xlsx$/i.test(part.filename)){zipEntries(bytes);workbook=XLSX.read(bytes,{type:"array",cellDates:true})}
    if(/\.zip$/i.test(part.filename))xml=xmlRecords(bytes,path);
   }
   const result=parseLondrinaWorkbook(XLSX,workbook,date,String(xlsx[0].filename));routes=result.routes.length;nfs=result.invoices.length;xmlCount=xml.length;
   const diffs=[...result.warnings,...result.blockers.map((b:any)=>"OF "+b.order_number+": resumo "+b.declared+" / NFs "+b.invoice_total+" / diferença "+b.difference)];
   if(nfs!==xmlCount)diffs.push("Quantidade de NFs e XMLs diferente.");
   const byNf=new Map(xml.map(x=>[x.invoice_number,x]));const matched:any[]=[];
   for(const i of result.invoices){const x=byNf.get(i.invoice_number);if(!x){diffs.push("NF "+i.invoice_number+" sem XML");continue}if(i.merchandise_value==null||cents(i.merchandise_value)!==cents(x.merchandise_value)||normalize(i.city)!==normalize(x.city)){diffs.push("NF "+i.invoice_number+": divergência de valor ou município");continue}matched.push({...x,order_number:i.order_number});}
   if(new Set(matched.map(x=>x.access_key)).size!==matched.length)diffs.push("Chave NF-e repetida.");
   if(diffs.length){await finish("DIVERGENCIA",diffs.join("; "));stats.divergences++;continue}
   const applied=await sb.rpc("innova_mf_mail_apply",{p_message:entry.id,p_attempt:attempt,p_routes:result.routes,p_invoices:result.invoices,p_xml:matched,p_files:files,p_actor:connection.authorized_by});
   if(applied.error){await finish(applied.error.code==="23505"?"DIVERGENCIA":"ERRO",applied.error.code==="23505"?"OF/NF já existente: conferir reenvio sem sobrescrever.":"Falha transacional na gravação: "+applied.error.code);stats.errors++;continue}
   stats.imported++;
  }catch(e){await finish("ERRO",e instanceof Error?e.message:"Falha no processamento.");stats.errors++}
 }
 return reply(stats);
 }catch(e){console.error("Londrina mail:",e instanceof Error?e.message:"Falha interna");return reply({error:"Falha na sincronização de Londrina. Verifique o histórico e logs administrativos."},500)}
});
