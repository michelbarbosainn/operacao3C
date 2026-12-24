-- Shared mail evidence: Sumaré invoice reports complement (never replace) programming imports.
-- The legacy Londrina batch workflow stays restricted to its original states.
alter table public.innova_mf_mail_batches drop constraint innova_mf_mail_batches_branch_code_check,
 drop constraint innova_mf_mail_batches_kind_check,
 drop constraint innova_mf_mail_batches_status_check;
alter table public.innova_mf_mail_batches add constraint core_mail_batch_branch_workflow_check check (
 (branch_code='LONDRINA' and (kind is null or kind in ('CAPITAL','INTERIOR')) and status in ('PROCESSANDO','IMPORTADO','DIVERGENCIA','ERRO'))
 or (branch_code='SUMARE' and kind is not null and kind='NOTAS' and status='EVIDENCIA_VALIDADA')
);

insert into innova_mf_private.core_import_sources(source_code,branch_code,channel,sender_email,enabled)
values('SUMARE_LARISSA','SUMARE','GMAIL','larissacqueiroz@3coracoes.com.br',true)
on conflict(source_code) do nothing;
do $$begin
 if not exists(select 1 from innova_mf_private.core_import_sources where source_code='SUMARE_LARISSA' and branch_code='SUMARE' and sender_email='larissacqueiroz@3coracoes.com.br' and channel='GMAIL' and enabled) then raise exception 'Origem Larissa precisa de revisão';end if;
 if exists(select 1 from innova_mf_private.core_import_sources where sender_email='larissacqueiroz@3coracoes.com.br' and source_code<>'SUMARE_LARISSA') then raise exception 'Remetente já cadastrado em outra origem';end if;
end $$;
alter table innova_mf_private.core_verified_mail_routes add column source_kind text not null default 'PROGRAMMING',
 alter column route_name drop not null, alter column loading_date drop not null, alter column source_profile drop not null,
 alter column summary_weight drop not null, alter column summary_value drop not null;
alter table innova_mf_private.core_verified_mail_routes add constraint core_verified_route_source_kind_check check (
 (source_kind='PROGRAMMING' and route_name is not null and loading_date is not null and source_profile is not null and summary_weight is not null and summary_value is not null)
 or (source_kind='INVOICE_REPORT' and branch_code='SUMARE' and route_name is null and loading_date is null and source_profile is null and summary_weight is null and summary_value is null and summary_delivery_count is null)
);

-- Prevent the legacy hardcoded-Londrina writer from processing a Sumaré evidence batch.
create or replace function innova_mf_private.core_guard_mail_batch_scope()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.branch_code is distinct from new.branch_code then
  raise exception 'Filial do e-mail é imutável' using errcode='42501';end if;
 if new.branch_code='SUMARE' and (new.kind is distinct from 'NOTAS' or new.status is distinct from 'EVIDENCIA_VALIDADA') then
  raise exception 'Lote de Sumaré destinado exclusivamente à validação documental' using errcode='42501';end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_guard_mail_batch_scope() from public,anon,authenticated;
create trigger core_mail_batch_scope_guard before insert or update on public.innova_mf_mail_batches for each row execute function innova_mf_private.core_guard_mail_batch_scope();

-- Enrich only exact legacy matches; never overwrite invoice_value or create an operational note.
create or replace function innova_mf_private.core_enrich_sumare_invoice_xml()
returns trigger language plpgsql security definer set search_path='' as $$
declare d innova_mf_private.core_verified_mail_documents%rowtype; v_count bigint;
begin
 if new.branch_code<>'SUMARE' then return new;end if;
 select count(*) into v_count from innova_mf_private.core_verified_mail_documents x
 where x.branch_code='SUMARE' and x.plan_number=new.plan_number and x.customer_code=new.customer_code
 and ltrim(x.invoice_number,'0')=ltrim(new.invoice_number,'0');
 if v_count<>1 then return new;end if;
 select * into strict d from innova_mf_private.core_verified_mail_documents x
 where x.branch_code='SUMARE' and x.plan_number=new.plan_number and x.customer_code=new.customer_code
 and ltrim(x.invoice_number,'0')=ltrim(new.invoice_number,'0');
 if upper(btrim(new.city)) is distinct from upper(btrim(d.destination_city)) then
  raise exception 'Município difere do XML verificado; revisar documento' using errcode='42501';end if;
 if new.destination_uf is not null and new.destination_uf<>d.destination_uf then
  raise exception 'UF difere do XML verificado' using errcode='42501';end if;
 if new.destination_ibge is not null and new.destination_ibge<>d.destination_ibge then
  raise exception 'IBGE difere do XML verificado' using errcode='42501';end if;
 if new.access_key is not null and new.access_key<>d.access_key then
  raise exception 'Chave NF-e difere do XML verificado' using errcode='42501';end if;
 -- A financial mismatch is not silently reconciled. Keep existing invoice_value and separately attach the verified values.
 new.destination_uf:=d.destination_uf;new.destination_ibge:=d.destination_ibge;
 new.access_key:=d.access_key;new.fiscal_value:=d.fiscal_value;new.commercial_value:=d.commercial_value;new.is_bonus:=d.is_bonus;
 return new;
end $$;
revoke all on function innova_mf_private.core_enrich_sumare_invoice_xml() from public,anon,authenticated;
create trigger core_invoice_evidence_enrich before insert or update of branch_code,plan_number,invoice_number,customer_code,city,invoice_value,destination_uf,destination_ibge,access_key,fiscal_value,commercial_value,is_bonus on public.pcd_v8_invoices
for each row execute function innova_mf_private.core_enrich_sumare_invoice_xml();

create or replace function public.pcd_core_verified_import_review(p_branch text default 'LONDRINA')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_enabled boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')) then raise exception 'Acesso restrito à gestão' using errcode='42501';end if;
 select operational_enabled into v_enabled from public.innova_mf_branches where code=p_branch and active;
 if not found then raise exception 'Filial inválida';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.plan_number),'[]'::jsonb) into v_rows from (
 select r.plan_number,r.route_name,r.loading_date,r.source_profile,r.summary_weight,r.summary_value,r.summary_delivery_count,r.source_kind,
 count(d.invoice_number) as invoice_count,count(distinct d.customer_code) as delivery_count,count(*) filter(where d.is_bonus) as bonus_count,
 coalesce(sum(d.commercial_value),0) as commercial_value,coalesce(sum(d.fiscal_value),0) as fiscal_value,
 coalesce(sum(d.commercial_value),0)-r.summary_value as summary_difference,
 count(*) filter(where d.invoice_number is not null and exists(select 1 from public.pcd_v8_invoices i where i.branch_code=d.branch_code and i.plan_number=d.plan_number and i.customer_code=d.customer_code and ltrim(i.invoice_number,'0')=ltrim(d.invoice_number,'0') and i.invoice_value is distinct from d.commercial_value)) as primary_value_conflicts,
 count(*) filter(where d.invoice_number is not null and exists(select 1 from public.pcd_v8_invoices i where i.branch_code=d.branch_code and i.plan_number=d.plan_number and i.customer_code=d.customer_code and i.access_key=d.access_key)) as enriched_primary_invoices,
 case when count(d.invoice_number)=0 then 'SEM_NOTAS' when r.source_kind='INVOICE_REPORT' then 'SEM_RESUMO_PROGRAMACAO' when coalesce(sum(d.commercial_value),0)<>r.summary_value then 'REVISAR_RESUMO_COMERCIAL' else 'CONCILIADO' end as financial_review
 from innova_mf_private.core_verified_mail_routes r left join innova_mf_private.core_verified_mail_documents d on d.message_id=r.message_id and d.plan_number=r.plan_number
 where r.branch_code=p_branch group by r.message_id,r.plan_number,r.route_name,r.loading_date,r.source_profile,r.summary_weight,r.summary_value,r.summary_delivery_count,r.source_kind
 ) t;
 return jsonb_build_object('branch',p_branch,'operational_enabled',v_enabled,'rows',v_rows,'review_only',true);
end $$;
revoke all on function public.pcd_core_verified_import_review(text) from public,anon,authenticated;
grant execute on function public.pcd_core_verified_import_review(text) to authenticated;
