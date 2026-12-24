begin;
alter table public.innova_mf_invoices add column customer_code text check(customer_code is null or (customer_code ~ '^[A-Z0-9_-]{1,40}$' and customer_code !~ '^0[0-9]+$'));
CREATE OR REPLACE FUNCTION innova_mf_private.import_routes(p_branch text, p_routes jsonb, p_invoices jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 insert into public.innova_mf_invoices(branch_code,order_number,invoice_number,customer,city,neighborhood,merchandise_value,invoice_date,customer_code)
 select p_branch,i.order_number,i.invoice_number,i.customer,i.city,i.neighborhood,i.merchandise_value,i.invoice_date,nullif(btrim(i.customer_code),'')
 from jsonb_to_recordset(p_invoices) i(order_number text,invoice_number text,customer text,city text,neighborhood text,merchandise_value numeric,invoice_date date,customer_code text);
 if p_branch='LONDRINA' then
 update public.innova_mf_routes r set delivery_count=(select case when count(*)>0 and count(*)=count(i.customer_code) then count(distinct i.customer_code)::integer else null end from public.innova_mf_invoices i where i.branch_code=r.branch_code and i.order_number=r.order_number)
 where r.branch_code=p_branch and r.order_number in (select x.order_number from jsonb_to_recordset(p_routes) x(order_number text));
 end if;
 return n;
end $function$;
commit;