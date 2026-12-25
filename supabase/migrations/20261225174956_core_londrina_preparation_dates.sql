-- TMS INNOVA: versioned, auditable scheduling dates for document-verified Londrina plans.
-- Source document dates and operational/financial tables are intentionally unchanged.
create table innova_mf_private.core_londrina_preparation_dates (
 message_id text not null, plan_number text not null,
 revision integer not null check (revision > 0),
 route_date date not null,
 created_by uuid references auth.users(id),
 origin text not null check (origin in ('MANUAL','RECOVERY')),
 created_at timestamptz not null default now(),
 primary key(message_id,plan_number,revision),
 foreign key(message_id,plan_number) references innova_mf_private.core_verified_mail_routes(message_id,plan_number),
 check ((origin='MANUAL' and created_by is not null) or (origin='RECOVERY' and created_by is null))
);
alter table innova_mf_private.core_londrina_preparation_dates enable row level security;
revoke all on innova_mf_private.core_londrina_preparation_dates from public,anon,authenticated;

create function innova_mf_private.core_set_londrina_preparation_date(p_message_id text,p_plan text,p_expected_revision integer,p_route_date date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r innova_mf_private.core_verified_mail_routes%rowtype; v_revision integer; v_date date;
begin
 if auth.uid() is null or not exists(
  select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id
  where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')
 ) then raise exception 'Acesso restrito à administração e gestão' using errcode='42501';end if;
 if not exists(select 1 from public.innova_mf_branches where code='LONDRINA' and active and not operational_enabled) then
  raise exception 'Filial não está em preparação';end if;
 select * into r from innova_mf_private.core_verified_mail_routes
 where message_id=p_message_id and plan_number=p_plan and branch_code='LONDRINA' and source_kind='PROGRAMMING' for update;
 if not found then raise exception 'Plano de Londrina não localizado';end if;
 if p_route_date is null or p_route_date < r.loading_date then
  raise exception 'Data da rota deve ser igual ou posterior à data de carregamento';end if;
 if exists(select 1 from public.pcd_routes x where x.plan_number=r.plan_number) then
  raise exception 'Plano já integrado à operação; altere pela programação operacional';end if;
 select revision,route_date into v_revision,v_date from innova_mf_private.core_londrina_preparation_dates
 where message_id=r.message_id and plan_number=r.plan_number order by revision desc limit 1;
 v_revision:=coalesce(v_revision,0);
 if v_revision is distinct from p_expected_revision then raise exception 'Data alterada por outro usuário. Atualize a programação';end if;
 if v_revision>0 and v_date=p_route_date then
  return jsonb_build_object('route_date',v_date,'date_revision',v_revision,'operational_posting',false);end if;
 insert into innova_mf_private.core_londrina_preparation_dates(message_id,plan_number,revision,route_date,created_by,origin)
 values(r.message_id,r.plan_number,v_revision+1,p_route_date,auth.uid(),'MANUAL');
 return jsonb_build_object('route_date',p_route_date,'date_revision',v_revision+1,'operational_posting',false);
end $$;
revoke all on function innova_mf_private.core_set_londrina_preparation_date(text,text,integer,date) from public,anon,authenticated;
grant execute on function innova_mf_private.core_set_londrina_preparation_date(text,text,integer,date) to authenticated;
create function public.pcd_core_set_londrina_preparation_date(p_message_id text,p_plan text,p_expected_revision integer,p_route_date date)
returns jsonb language sql security invoker set search_path='' as $$
 select innova_mf_private.core_set_londrina_preparation_date(p_message_id,p_plan,p_expected_revision,p_route_date)
$$;
revoke all on function public.pcd_core_set_londrina_preparation_date(text,text,integer,date) from public,anon,authenticated;
grant execute on function public.pcd_core_set_londrina_preparation_date(text,text,integer,date) to authenticated;

CREATE OR REPLACE FUNCTION public.pcd_core_verified_import_review(p_branch text DEFAULT 'LONDRINA'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rows jsonb;v_enabled boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')) then raise exception 'Acesso restrito à gestão' using errcode='42501';end if;
 select operational_enabled into v_enabled from public.innova_mf_branches where code=p_branch and active;
 if not found then raise exception 'Filial inválida';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.plan_number),'[]'::jsonb) into v_rows from (
 select r.message_id,r.plan_number,r.route_name,r.loading_date,coalesce(s.route_date,o.route_date,r.loading_date) as route_date,coalesce(s.revision,0) as date_revision,r.source_profile,r.summary_weight,r.summary_value,r.summary_delivery_count,r.source_kind,
 count(d.invoice_number) as invoice_count,count(distinct d.customer_code) as delivery_count,count(*) filter(where d.is_bonus) as bonus_count,
 coalesce(sum(d.commercial_value),0) as commercial_value,coalesce(sum(d.fiscal_value),0) as fiscal_value,
 coalesce(sum(d.commercial_value),0)-r.summary_value as summary_difference,
 count(*) filter(where d.invoice_number is not null and exists(select 1 from public.pcd_v8_invoices i where i.branch_code=d.branch_code and i.plan_number=d.plan_number and i.customer_code=d.customer_code and ltrim(i.invoice_number,'0')=ltrim(d.invoice_number,'0') and i.invoice_value is distinct from d.commercial_value)) as primary_value_conflicts,
 count(*) filter(where d.invoice_number is not null and exists(select 1 from public.pcd_v8_invoices i where i.branch_code=d.branch_code and i.plan_number=d.plan_number and i.customer_code=d.customer_code and i.access_key=d.access_key)) as enriched_primary_invoices,
 case when count(d.invoice_number)=0 then 'SEM_NOTAS' when r.source_kind='INVOICE_REPORT' then 'SEM_RESUMO_PROGRAMACAO' when coalesce(sum(d.commercial_value),0)<>r.summary_value then 'REVISAR_RESUMO_COMERCIAL' else 'CONCILIADO' end as financial_review
 from innova_mf_private.core_verified_mail_routes r left join innova_mf_private.core_verified_mail_documents d on d.message_id=r.message_id and d.plan_number=r.plan_number
 left join public.innova_mf_route_ops o on o.branch_code=r.branch_code and o.order_number=r.plan_number
 left join lateral (select ds.route_date,ds.revision from innova_mf_private.core_londrina_preparation_dates ds where ds.message_id=r.message_id and ds.plan_number=r.plan_number order by ds.revision desc limit 1) s on true
 where r.branch_code=p_branch group by o.route_date,s.route_date,s.revision, r.message_id,r.plan_number,r.route_name,r.loading_date,r.source_profile,r.summary_weight,r.summary_value,r.summary_delivery_count,r.source_kind
 ) t;
 return jsonb_build_object('branch',p_branch,'operational_enabled',v_enabled,'rows',v_rows,'review_only',true);
end $function$;
revoke all on function public.pcd_core_verified_import_review(text) from public,anon,authenticated;
grant execute on function public.pcd_core_verified_import_review(text) to authenticated;
