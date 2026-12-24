begin;
create table public.innova_mf_mail_batches(
 message_id text primary key check(length(message_id) between 1 and 128),
 branch_code text not null default 'LONDRINA' references public.innova_mf_branches(code) check(branch_code='LONDRINA'),
 subject text not null, received_at timestamptz not null, loading_date date,
 kind text check(kind in ('CAPITAL','INTERIOR')), status text not null check(status in ('PROCESSANDO','IMPORTADO','DIVERGENCIA','ERRO')),
 attempt_id uuid not null default gen_random_uuid(), updated_at timestamptz not null default now(),
 routes_count integer not null default 0, invoices_count integer not null default 0, xml_count integer not null default 0,
 detail text, files jsonb not null default '[]'::jsonb
);
create table public.innova_mf_invoice_xml(
 branch_code text not null check(branch_code='LONDRINA'), order_number text not null, invoice_number text not null,
 access_key text not null check(access_key ~ '^[0-9]{44}$'), package_path text not null, xml_filename text not null,
 message_id text not null references public.innova_mf_mail_batches(message_id), primary key(branch_code,access_key),
 unique(branch_code,order_number,invoice_number), foreign key(branch_code,order_number,invoice_number) references public.innova_mf_invoices(branch_code,order_number,invoice_number)
);
alter table public.innova_mf_mail_batches enable row level security;
alter table public.innova_mf_invoice_xml enable row level security;
revoke all on public.innova_mf_mail_batches,public.innova_mf_invoice_xml from public,anon,authenticated;
grant select on public.innova_mf_mail_batches,public.innova_mf_invoice_xml to authenticated;
grant all on public.innova_mf_mail_batches,public.innova_mf_invoice_xml to service_role;
create policy mf_mail_read on public.innova_mf_mail_batches for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
create policy mf_xml_read on public.innova_mf_invoice_xml for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
insert into storage.buckets(id,name,public,file_size_limit) values ('innova-londrina-mail','innova-londrina-mail',false,16777216);
create function public.innova_mf_mail_authorize_cron(p_secret text) returns boolean language sql security invoker set search_path='' as $$
 select coalesce(length(p_secret)=64 and exists(select 1 from vault.decrypted_secrets where name='innova_londrina_mail_cron' and decrypted_secret=p_secret),false)
$$;
revoke all on function public.innova_mf_mail_authorize_cron(text) from public,anon,authenticated;
grant execute on function public.innova_mf_mail_authorize_cron(text) to service_role;
-- Service-only transactional ingestion with source actor verified and no overwrites.
create function public.innova_mf_mail_apply(p_message text,p_attempt uuid,p_routes jsonb,p_invoices jsonb,p_xml jsonb,p_files jsonb,p_actor uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer; b public.innova_mf_mail_batches%rowtype;
begin
 select * into strict b from public.innova_mf_mail_batches where message_id=p_message for update;
 if b.status<>'PROCESSANDO' or b.attempt_id<>p_attempt then raise exception 'batch not claimed'; end if;
 if not exists(select 1 from public.innova_mf_access a join public.pcd_gmail_connections c on c.authorized_by=a.user_id and c.status='ATIVO' where a.user_id=p_actor and a.active and a.role='ADMIN' and lower(c.google_email)='michelbarbosa@innovasl.com.br') then raise insufficient_privilege; end if;
 if jsonb_typeof(p_xml) is distinct from 'array' or jsonb_array_length(p_xml)<>jsonb_array_length(p_invoices) then raise exception 'XML/matching NF count mismatch'; end if;
 if exists(select 1 from jsonb_to_recordset(p_routes) r(loading_date date) where r.loading_date is distinct from b.loading_date) then raise exception 'loading date mismatch'; end if;
 if exists(select 1 from jsonb_to_recordset(p_invoices) i(order_number text,invoice_number text,merchandise_value numeric)
 where (select count(*) from jsonb_to_recordset(p_xml) x(order_number text,invoice_number text,merchandise_value numeric) where x.order_number=i.order_number and x.invoice_number=i.invoice_number and x.merchandise_value=i.merchandise_value)<>1) then raise exception 'XML invoice reconciliation failed'; end if;
 perform set_config('request.jwt.claim.sub',p_actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'role','service_role')::text,true);
 n:=innova_mf_private.import_routes('LONDRINA',p_routes,p_invoices);
 insert into public.innova_mf_invoice_xml(branch_code,order_number,invoice_number,access_key,package_path,xml_filename,message_id)
 select 'LONDRINA',x.order_number,x.invoice_number,x.access_key,x.package_path,x.xml_filename,p_message
 from jsonb_to_recordset(p_xml) x(order_number text,invoice_number text,access_key text,package_path text,xml_filename text);
 update public.innova_mf_mail_batches set status='IMPORTADO',routes_count=n,invoices_count=jsonb_array_length(p_invoices),xml_count=jsonb_array_length(p_xml),files=p_files,updated_at=now(),detail=null where message_id=p_message;
 return n;
end $$;
revoke all on function public.innova_mf_mail_apply(text,uuid,jsonb,jsonb,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.innova_mf_mail_apply(text,uuid,jsonb,jsonb,jsonb,jsonb,uuid) to service_role;
-- service_role needs private helper access, without changing existing user permissions
grant usage on schema innova_mf_private to service_role;
grant execute on function innova_mf_private.import_routes(text,jsonb,jsonb) to service_role;
-- service_role can invoke only the dedicated secret verifier; avoid granting vault access
alter function public.innova_mf_mail_authorize_cron(text) security definer;
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'innova_londrina_mail_cron','Dedicated Londrina email scheduler credential');
commit;