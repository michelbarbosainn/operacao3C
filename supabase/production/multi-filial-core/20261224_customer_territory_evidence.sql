-- TMS INNOVA: cadastro central de clientes, evidência fiscal e barreira territorial.
-- Dados de anexos são carregados separadamente do versionamento; nenhuma NF de produção é reclassificada.
create table innova_mf_private.core_customers (
 customer_code text primary key check (btrim(customer_code)<>''),
 customer_name text not null,
 branch_code text not null references public.innova_mf_branches(code),
 city text not null, destination_uf text not null check (destination_uf ~ '^[A-Z]{2}$'),
 destination_ibge text check (destination_ibge is null or destination_ibge ~ '^[0-9]{7}$'),
 company_cnpj text check (company_cnpj is null or company_cnpj ~ '^[0-9]{14}$'),
 provenance text not null check (provenance in ('LEGACY_DECLARED','XML_VERIFIED')),
 updated_at timestamptz not null default now()
);
alter table innova_mf_private.core_customers enable row level security;
revoke all on innova_mf_private.core_customers from public,anon,authenticated;
insert into innova_mf_private.core_customers(customer_code,customer_name,branch_code,city,destination_uf,provenance)
select distinct on(i.customer_code) i.customer_code,i.customer_name,i.branch_code,i.city,b.uf,'LEGACY_DECLARED'
from public.pcd_v8_invoices i join public.innova_mf_branches b on b.code=i.branch_code
where i.branch_code='SUMARE' and nullif(btrim(i.customer_code),'') is not null and nullif(btrim(i.city),'') is not null
order by i.customer_code,i.invoiced_on desc nulls last,i.id desc;

create table innova_mf_private.core_verified_mail_routes (
 message_id text not null references public.innova_mf_mail_batches(message_id),
 plan_number text not null, branch_code text not null references public.innova_mf_branches(code),
 source_code text not null references innova_mf_private.core_import_sources(source_code),
 sender_email text not null, route_name text not null, loading_date date not null,
 source_profile text not null, summary_delivery_count integer check(summary_delivery_count>=0),
 summary_weight numeric not null check(summary_weight>=0), summary_value numeric(16,2) not null check(summary_value>=0),
 xlsx_sha256 text not null check(xlsx_sha256 ~ '^[0-9a-f]{64}$'),
 zip_sha256 text not null check(zip_sha256 ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz not null default now(),
 primary key(message_id,plan_number)
);
alter table innova_mf_private.core_verified_mail_routes enable row level security;
revoke all on innova_mf_private.core_verified_mail_routes from public,anon,authenticated;

create table innova_mf_private.core_verified_mail_documents (
 message_id text not null, plan_number text not null,
 branch_code text not null references public.innova_mf_branches(code),
 source_code text not null references innova_mf_private.core_import_sources(source_code),
 sender_email text not null,
 invoice_number text not null, access_key text not null unique check(access_key ~ '^[0-9]{44}$'),
 customer_code text not null check(btrim(customer_code)<>''),
 customer_name text not null, invoice_date date not null, destination_city text not null,
 destination_uf text not null check(destination_uf ~ '^[A-Z]{2}$'),
 destination_ibge text not null check(destination_ibge ~ '^[0-9]{7}$'),
 issuer_uf text not null check(issuer_uf ~ '^[A-Z]{2}$'),
 company_cnpj text check(company_cnpj is null or company_cnpj ~ '^[0-9]{14}$'),
 commercial_value numeric(16,2) not null check(commercial_value>=0),
 fiscal_value numeric(16,2) not null check(fiscal_value>=0),
 is_bonus boolean not null, cfop text[] not null, nature text,
 xml_sha256 text not null check(xml_sha256 ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz not null default now(),
 primary key(message_id,plan_number,invoice_number),
 foreign key(message_id,plan_number) references innova_mf_private.core_verified_mail_routes(message_id,plan_number),
 check ((is_bonus and cfop=array['5910']::text[] and commercial_value=0) or (not is_bonus and not('5910'=any(cfop)) and cardinality(cfop)>0 and commercial_value=fiscal_value))
);
alter table innova_mf_private.core_verified_mail_documents enable row level security;
revoke all on innova_mf_private.core_verified_mail_documents from public,anon,authenticated;
create index core_verified_docs_customer_idx on innova_mf_private.core_verified_mail_documents(customer_code);

create or replace function innova_mf_private.core_guard_verified_mail()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_uf text;
begin
 if not exists(select 1 from public.innova_mf_mail_batches m join innova_mf_private.core_import_sources s on s.branch_code=m.branch_code
 where m.message_id=new.message_id and m.branch_code=new.branch_code and s.source_code=new.source_code and s.enabled and s.channel='GMAIL'
 and lower(s.sender_email)=lower(new.sender_email)) then raise exception 'E-mail ou origem não vinculados à filial' using errcode='42501'; end if;
 if tg_table_name='core_verified_mail_documents' then
  select uf into v_uf from public.innova_mf_branches where code=new.branch_code and active;
  if v_uf is distinct from new.destination_uf or v_uf is distinct from new.issuer_uf 
   or (v_uf='PR' and left(new.destination_ibge,2)<>'41') or (v_uf='SP' and left(new.destination_ibge,2)<>'35')
   then raise exception 'Documento fora do território da filial' using errcode='42501';end if;
  if not exists(select 1 from innova_mf_private.core_verified_mail_routes r where r.message_id=new.message_id and r.plan_number=new.plan_number and r.branch_code=new.branch_code and r.source_code=new.source_code and r.sender_email=new.sender_email) then
   raise exception 'Documento sem plano da mesma origem' using errcode='42501';end if;
  if exists(select 1 from innova_mf_private.core_customers c where c.customer_code=new.customer_code and c.branch_code<>new.branch_code) then
   raise exception 'Código de cliente pertence a outra filial' using errcode='42501';end if;
  if exists(select 1 from public.pcd_routes r where r.plan_number=new.plan_number and r.branch_code<>new.branch_code)
   or exists(select 1 from public.pcd_v8_invoices i where i.plan_number=new.plan_number and i.branch_code<>new.branch_code) then
   raise exception 'Plano vinculado a outra filial' using errcode='42501';end if;
 end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_guard_verified_mail() from public,anon,authenticated;
create trigger core_verified_route_guard before insert or update on innova_mf_private.core_verified_mail_routes for each row execute function innova_mf_private.core_guard_verified_mail();
create trigger core_verified_note_guard before insert or update on innova_mf_private.core_verified_mail_documents for each row execute function innova_mf_private.core_guard_verified_mail();

-- Preserve historical invoice_value; new importers supply fiscal and commercial values separately.
alter table public.pcd_v8_invoices add column destination_uf text check(destination_uf is null or destination_uf ~ '^[A-Z]{2}$'),
 add column destination_ibge text check(destination_ibge is null or destination_ibge ~ '^[0-9]{7}$'),
 add column fiscal_value numeric(16,2) check(fiscal_value>=0),
 add column commercial_value numeric(16,2) check(commercial_value>=0),
 add column access_key text check(access_key is null or access_key ~ '^[0-9]{44}$'),
 add column is_bonus boolean;
create unique index core_invoice_access_key_unique on public.pcd_v8_invoices(access_key) where access_key is not null;
create or replace function innova_mf_private.core_guard_invoice_territory()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_uf text;
begin
 if tg_op='UPDATE' and old.branch_code is not distinct from new.branch_code and old.customer_code is not distinct from new.customer_code and old.city is not distinct from new.city
 and old.destination_uf is not distinct from new.destination_uf and old.destination_ibge is not distinct from new.destination_ibge
 and old.access_key is not distinct from new.access_key and old.fiscal_value is not distinct from new.fiscal_value and old.commercial_value is not distinct from new.commercial_value
 and old.is_bonus is not distinct from new.is_bonus and old.plan_number is not distinct from new.plan_number and old.invoice_number is not distinct from new.invoice_number
 and old.invoice_value is not distinct from new.invoice_value then return new;end if;
 select uf into v_uf from public.innova_mf_branches where code=new.branch_code and active;
 if v_uf is null or (new.destination_uf is not null and new.destination_uf<>v_uf)
 or (new.destination_ibge is not null and ((v_uf='PR' and left(new.destination_ibge,2)<>'41') or (v_uf='SP' and left(new.destination_ibge,2)<>'35'))) then
 raise exception 'Nota fora do território da filial' using errcode='42501';end if;
 if exists(select 1 from innova_mf_private.core_customers c where c.customer_code=new.customer_code and c.branch_code<>new.branch_code) then
 raise exception 'Cliente pertence a outra filial' using errcode='42501';end if;
 if new.branch_code='LONDRINA' then
  if new.destination_uf is distinct from 'PR' or new.destination_ibge is null or new.access_key is null or new.fiscal_value is null or new.commercial_value is null or new.is_bonus is null
   or new.invoice_value is distinct from new.commercial_value
   or not exists(select 1 from innova_mf_private.core_verified_mail_documents d where d.branch_code=new.branch_code and d.plan_number=new.plan_number and d.invoice_number=new.invoice_number and d.customer_code=new.customer_code and d.access_key=new.access_key and d.destination_uf=new.destination_uf and d.destination_ibge=new.destination_ibge and upper(btrim(d.destination_city))=upper(btrim(new.city)) and d.commercial_value=new.commercial_value and d.fiscal_value=new.fiscal_value and d.is_bonus=new.is_bonus) then
   raise exception 'Nota de Londrina requer origem e XML conciliados' using errcode='42501'; end if;
 elsif new.branch_code='SUMARE' and new.destination_uf is null then
  -- Legacy importer has no UF/IBGE; use its existing territorial city reference, not fabricated XML provenance.
  if not exists(select 1 from public.pcd_billing_city_rates c where upper(btrim(c.city))=upper(btrim(new.city)))
   and not exists(select 1 from innova_mf_private.core_customers c where c.branch_code='SUMARE' and upper(btrim(c.city))=upper(btrim(new.city))) then
   raise exception 'Município não reconhecido na base territorial de Sumaré; revisar UF' using errcode='42501';end if;
 end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_guard_invoice_territory() from public,anon,authenticated;
create trigger core_invoice_territory_guard before insert or update on public.pcd_v8_invoices for each row execute function innova_mf_private.core_guard_invoice_territory();

create or replace function innova_mf_private.core_register_invoice_customer()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.branch_code='SUMARE' and nullif(btrim(new.customer_code),'') is not null and nullif(btrim(new.city),'') is not null then
  insert into innova_mf_private.core_customers(customer_code,customer_name,branch_code,city,destination_uf,provenance)
  values(new.customer_code,new.customer_name,'SUMARE',new.city,'SP','LEGACY_DECLARED') on conflict(customer_code) do nothing;
 end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_register_invoice_customer() from public,anon,authenticated;
create trigger core_invoice_customer_register after insert on public.pcd_v8_invoices for each row execute function innova_mf_private.core_register_invoice_customer();

create or replace function public.pcd_core_verified_import_review(p_branch text default 'LONDRINA')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_enabled boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')) then raise exception 'Acesso restrito à gestão' using errcode='42501';end if;
 select operational_enabled into v_enabled from public.innova_mf_branches where code=p_branch and active;
 if not found then raise exception 'Filial inválida';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.plan_number),'[]'::jsonb) into v_rows from (
 select r.plan_number,r.route_name,r.loading_date,r.source_profile,r.summary_weight,r.summary_value,r.summary_delivery_count,
 count(d.invoice_number) as invoice_count,count(distinct d.customer_code) as delivery_count,count(*) filter(where d.is_bonus) as bonus_count,
 coalesce(sum(d.commercial_value),0) as commercial_value,coalesce(sum(d.fiscal_value),0) as fiscal_value,
 coalesce(sum(d.commercial_value),0)-r.summary_value as summary_difference,
 case when count(d.invoice_number)=0 then 'SEM_NOTAS' when coalesce(sum(d.commercial_value),0)<>r.summary_value then 'REVISAR_RESUMO_COMERCIAL' else 'CONCILIADO' end as financial_review
 from innova_mf_private.core_verified_mail_routes r left join innova_mf_private.core_verified_mail_documents d on d.message_id=r.message_id and d.plan_number=r.plan_number
 where r.branch_code=p_branch group by r.message_id,r.plan_number,r.route_name,r.loading_date,r.source_profile,r.summary_weight,r.summary_value,r.summary_delivery_count
 ) t;
 return jsonb_build_object('branch',p_branch,'operational_enabled',v_enabled,'rows',v_rows,'review_only',true);
end $$;
revoke all on function public.pcd_core_verified_import_review(text) from public,anon,authenticated;
grant execute on function public.pcd_core_verified_import_review(text) to authenticated;

create or replace function public.pcd_core_customer_catalog(p_branch text default null,p_search text default '',p_limit integer default 50,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_total bigint;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on a.user_id=u.user_id where a.user_id=auth.uid() and a.active) then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 then raise exception 'Paginação inválida';end if;
 select count(*) into v_total from innova_mf_private.core_customers c where innova_mf_private.core_branch_can_read(c.branch_code) and (p_branch is null or c.branch_code=p_branch) and (coalesce(p_search,'')='' or c.customer_code ilike '%'||p_search||'%' or c.customer_name ilike '%'||p_search||'%' or c.city ilike '%'||p_search||'%');
 select coalesce(jsonb_agg(to_jsonb(t) order by t.customer_name,t.customer_code),'[]'::jsonb) into v_rows from (
 select c.customer_code,c.customer_name,c.branch_code,c.city,c.destination_uf,c.destination_ibge,c.company_cnpj,c.provenance from innova_mf_private.core_customers c where innova_mf_private.core_branch_can_read(c.branch_code) and (p_branch is null or c.branch_code=p_branch) and (coalesce(p_search,'')='' or c.customer_code ilike '%'||p_search||'%' or c.customer_name ilike '%'||p_search||'%' or c.city ilike '%'||p_search||'%') order by c.customer_name,c.customer_code limit p_limit offset p_offset) t;
 return jsonb_build_object('total',v_total,'rows',v_rows);
end $$;
revoke all on function public.pcd_core_customer_catalog(text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.pcd_core_customer_catalog(text,text,integer,integer) to authenticated;
