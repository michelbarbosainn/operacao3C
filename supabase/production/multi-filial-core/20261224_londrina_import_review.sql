-- TMS INNOVA: revisão fiscal dos lotes de Londrina, sem promover nem alterar registros.
create or replace function public.pcd_core_import_review(p_branch text default 'LONDRINA',p_limit integer default 100,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb; v_total bigint; v_batches jsonb; v_enabled boolean;
begin
 if auth.uid() is null or not exists(
 select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id
 where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')
 ) then raise exception 'Acesso restrito à administração e gestão' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset<0 then raise exception 'Paginação inválida'; end if;
 select operational_enabled into v_enabled from public.innova_mf_branches where code=p_branch and active;
 if not found then raise exception 'Filial inválida'; end if;
 select count(*) into v_total from public.innova_mf_routes where branch_code=p_branch;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.loading_date desc,t.order_number),'[]'::jsonb) into v_rows
 from (
 select r.order_number,r.loading_date,r.route_name,r.vehicle_profile as source_profile,r.gross_weight,
 r.merchandise_value as route_value, i.invoice_value, i.invoice_count,
 case when i.missing_customer_codes=0 and i.invoice_count>0 then i.distinct_customers else null end as delivery_count,
 i.missing_customer_codes,i.missing_values,i.invalid_xml,i.verified_xml,
 i.message_count, r.delivery_count as imported_delivery_count,
 (select count(*) from public.pcd_routes p where p.plan_number=r.order_number and p.branch_code<>r.branch_code) as foreign_branch_conflicts,
 (select count(*) from public.pcd_routes p where p.plan_number=r.order_number and p.branch_code=r.branch_code and p.parent_route_id is null) as existing_primary_routes,
 case
 when i.invoice_count=0 then 'SEM_NOTAS'
 when i.missing_customer_codes>0 then 'SEM_CODIGO_CLIENTE'
 when i.missing_values>0 or r.merchandise_value is null then 'SEM_VALOR'
 when round(i.invoice_value,2)<>round(r.merchandise_value,2) then 'DIVERGENCIA_VALOR'
 when i.invalid_xml>0 then 'XML_PENDENTE_OU_INVALIDO'
 when i.message_count<>1 then 'VINCULO_EMAIL_INDEFINIDO'
 when exists(select 1 from public.pcd_routes p where p.plan_number=r.order_number and p.branch_code<>r.branch_code) then 'CONFLITO_FILIAL'
 when exists(select 1 from public.pcd_routes p where p.plan_number=r.order_number and p.branch_code=r.branch_code and p.parent_route_id is null) then 'JA_REGISTRADO'
 else 'CONCILIADO_FISCAL' end as fiscal_status
 from public.innova_mf_routes r
 cross join lateral (
 select count(*) as invoice_count,count(distinct nullif(btrim(n.customer_code),'')) as distinct_customers,
 count(*) filter(where nullif(btrim(n.customer_code),'') is null) as missing_customer_codes,
 count(*) filter(where n.merchandise_value is null or n.merchandise_value<0) as missing_values,
 sum(n.merchandise_value) as invoice_value,
 count(*) filter(where x.valid_xml<>1 or x.all_xml<>1) as invalid_xml,
 count(*) filter(where x.valid_xml=1 and x.all_xml=1) as verified_xml,
 count(distinct x.message_id) as message_count
 from public.innova_mf_invoices n
 cross join lateral (
 select count(*) as all_xml,
 count(*) filter(where z.access_key ~ '^[0-9]{44}$' and b.status='IMPORTADO' and b.branch_code=n.branch_code) as valid_xml,
 min(z.message_id) filter(where z.access_key ~ '^[0-9]{44}$' and b.status='IMPORTADO' and b.branch_code=n.branch_code) as message_id
 from public.innova_mf_invoice_xml z left join public.innova_mf_mail_batches b on b.message_id=z.message_id
 where z.branch_code=n.branch_code and z.order_number=n.order_number and z.invoice_number=n.invoice_number
 ) x
 where n.branch_code=r.branch_code and n.order_number=r.order_number
 ) i
 where r.branch_code=p_branch order by r.loading_date desc,r.order_number limit p_limit offset p_offset
 ) t;
 select coalesce(jsonb_agg(to_jsonb(b) order by b.status),'[]'::jsonb) into v_batches
 from (select status,count(*) as batch_count,sum(routes_count) as route_count,sum(invoices_count) as invoice_count,sum(xml_count) as xml_count
 from public.innova_mf_mail_batches where branch_code=p_branch group by status) b;
 return jsonb_build_object('branch_code',p_branch,'operational_enabled',v_enabled,'total',v_total,'rows',v_rows,'mail_batches',v_batches,
 'review_only',true,'automatic_promotion',false);
end $$;
revoke all on function public.pcd_core_import_review(text,integer,integer) from public,anon,authenticated;
grant execute on function public.pcd_core_import_review(text,integer,integer) to authenticated;
