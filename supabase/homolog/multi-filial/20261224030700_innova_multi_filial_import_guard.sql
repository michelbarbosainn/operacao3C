begin;
create schema innova_mf_private;
revoke all on schema innova_mf_private from public,anon,authenticated;
grant usage on schema innova_mf_private to authenticated;
create function innova_mf_private.import_routes(p_branch text,p_routes jsonb,p_invoices jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.innova_mf_access a join public.innova_mf_branches b on b.code=p_branch and b.active where a.user_id=auth.uid() and a.active and (a.role='ADMIN' or (a.role='OPERACAO' and a.branch_code=p_branch))) then raise insufficient_privilege using message='branch import denied'; end if;
 if auth.uid() is null or jsonb_typeof(p_routes) is distinct from 'array' or jsonb_typeof(p_invoices) is distinct from 'array' or jsonb_array_length(p_routes) not between 1 and 500 or jsonb_array_length(p_invoices) not between 1 and 10000 then raise exception 'invalid import'; end if;
 if exists(select 1 from jsonb_to_recordset(p_routes) as r(order_number text) where not exists(select 1 from jsonb_to_recordset(p_invoices) as i(order_number text) where i.order_number=r.order_number)) or exists(select 1 from jsonb_to_recordset(p_invoices) as i(order_number text) where not exists(select 1 from jsonb_to_recordset(p_routes) as r(order_number text) where r.order_number=i.order_number)) then raise exception 'route/invoice mismatch'; end if;
 if exists(
 select 1 from jsonb_to_recordset(p_routes) r(order_number text,merchandise_value numeric)
 join lateral (select count(*) n,count(i.merchandise_value) known,sum(i.merchandise_value) total from jsonb_to_recordset(p_invoices) i(order_number text,merchandise_value numeric) where i.order_number=r.order_number) x on true
 where r.merchandise_value is null or x.n<>x.known or r.merchandise_value::text in ('NaN','Infinity','-Infinity') or abs(round(r.merchandise_value,2)-round(x.total,2))>0.01
 ) then raise exception 'invoice value reconciliation failed'; end if;
 insert into public.innova_mf_routes(branch_code,order_number,route_name,loading_date,invoiced_on,vehicle_profile,delivery_count,gross_weight,merchandise_value,source_label)
 select p_branch,r.order_number,r.route_name,r.loading_date,r.invoiced_on,r.vehicle_profile,r.delivery_count,r.gross_weight,r.merchandise_value,r.source_label
 from jsonb_to_recordset(p_routes) r(order_number text,route_name text,loading_date date,invoiced_on date,vehicle_profile text,delivery_count integer,gross_weight numeric,merchandise_value numeric,source_label text);
 get diagnostics n=row_count;
 insert into public.innova_mf_invoices(branch_code,order_number,invoice_number,customer,city,neighborhood,merchandise_value,invoice_date)
 select p_branch,i.order_number,i.invoice_number,i.customer,i.city,i.neighborhood,i.merchandise_value,i.invoice_date
 from jsonb_to_recordset(p_invoices) i(order_number text,invoice_number text,customer text,city text,neighborhood text,merchandise_value numeric,invoice_date date);
 return n;
end $$;

revoke all on function innova_mf_private.import_routes(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function innova_mf_private.import_routes(text,jsonb,jsonb) to authenticated;
create or replace function public.innova_mf_import(p_branch text,p_routes jsonb,p_invoices jsonb)
returns integer language sql security invoker set search_path='' as $$
 select innova_mf_private.import_routes(p_branch,p_routes,p_invoices)
$$;
revoke insert on public.innova_mf_routes,public.innova_mf_invoices from authenticated;
commit;