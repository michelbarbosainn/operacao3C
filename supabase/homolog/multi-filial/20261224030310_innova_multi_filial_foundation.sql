begin;
create table public.innova_mf_branches (
 code text primary key check(code ~ '^[A-Z0-9_]{2,24}$'),
 name text not null, uf char(2) not null, active boolean not null default true
);
create table public.innova_mf_access (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('OPERACAO','ADMIN','GESTAO')),
 branch_code text references public.innova_mf_branches(code),
 active boolean not null default true,
 check ((role='OPERACAO' and branch_code is not null) or (role in ('ADMIN','GESTAO') and branch_code is null))
);
create table public.innova_mf_routes (
 branch_code text not null references public.innova_mf_branches(code),
 order_number text not null check(order_number ~ '^[0-9]{5,20}$'),
 route_name text not null check(length(btrim(route_name))>0),
 loading_date date not null, invoiced_on date,
 vehicle_profile text, delivery_count integer check(delivery_count>=0),
 gross_weight numeric(14,3) check(gross_weight>=0 and gross_weight::text not in ('NaN','Infinity','-Infinity')),
 merchandise_value numeric(14,2) check(merchandise_value>=0 and merchandise_value::text not in ('NaN','Infinity','-Infinity')),
 source_label text not null, imported_by uuid not null default auth.uid(), imported_at timestamptz not null default now(),
 primary key(branch_code,order_number)
);
create table public.innova_mf_invoices (
 branch_code text not null, order_number text not null,
 invoice_number text not null check(invoice_number ~ '^[0-9]{1,12}$'),
 customer text not null, city text not null, neighborhood text,
 merchandise_value numeric(14,2) check(merchandise_value>=0 and merchandise_value::text not in ('NaN','Infinity','-Infinity')),
 invoice_date date, primary key(branch_code,order_number,invoice_number),
 foreign key(branch_code,order_number) references public.innova_mf_routes(branch_code,order_number)
);
insert into public.innova_mf_branches(code,name,uf) values ('SUMARE','Sumaré','SP'),('LONDRINA','Londrina','PR');
alter table public.innova_mf_branches enable row level security;
alter table public.innova_mf_access enable row level security;
alter table public.innova_mf_routes enable row level security;
alter table public.innova_mf_invoices enable row level security;
revoke all on public.innova_mf_branches,public.innova_mf_access,public.innova_mf_routes,public.innova_mf_invoices from public,anon,authenticated;
grant select on public.innova_mf_branches,public.innova_mf_access,public.innova_mf_routes,public.innova_mf_invoices to authenticated;
grant insert on public.innova_mf_routes,public.innova_mf_invoices to authenticated;
create policy mf_own_access on public.innova_mf_access for select to authenticated using(user_id=(select auth.uid()) and active);
create policy mf_branch_read on public.innova_mf_branches for select to authenticated using(active and exists(select 1 from public.innova_mf_access a where a.user_id=(select auth.uid()) and a.active and (a.role in ('ADMIN','GESTAO') or a.branch_code=code)));
create policy mf_routes_read on public.innova_mf_routes for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
create policy mf_invoices_read on public.innova_mf_invoices for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
create policy mf_routes_insert on public.innova_mf_routes for insert to authenticated with check(imported_by=(select auth.uid()) and exists(select 1 from public.innova_mf_branches b where b.code=branch_code) and exists(select 1 from public.innova_mf_access a where a.user_id=(select auth.uid()) and a.active and (a.role='ADMIN' or (a.role='OPERACAO' and a.branch_code=innova_mf_routes.branch_code))));
create policy mf_invoices_insert on public.innova_mf_invoices for insert to authenticated with check(exists(select 1 from public.innova_mf_branches b where b.code=branch_code) and exists(select 1 from public.innova_mf_access a where a.user_id=(select auth.uid()) and a.active and (a.role='ADMIN' or (a.role='OPERACAO' and a.branch_code=innova_mf_invoices.branch_code))));
-- Single atomic import transaction. No overwrite, no financial movements.
create function public.innova_mf_import(p_branch text,p_routes jsonb,p_invoices jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or jsonb_typeof(p_routes) is distinct from 'array' or jsonb_typeof(p_invoices) is distinct from 'array' or jsonb_array_length(p_routes) not between 1 and 500 or jsonb_array_length(p_invoices) not between 1 and 10000 then raise exception 'invalid import'; end if;
 if exists(select 1 from jsonb_to_recordset(p_routes) as r(order_number text) where not exists(select 1 from jsonb_to_recordset(p_invoices) as i(order_number text) where i.order_number=r.order_number)) or exists(select 1 from jsonb_to_recordset(p_invoices) as i(order_number text) where not exists(select 1 from jsonb_to_recordset(p_routes) as r(order_number text) where r.order_number=i.order_number)) then raise exception 'route/invoice mismatch'; end if;
 insert into public.innova_mf_routes(branch_code,order_number,route_name,loading_date,invoiced_on,vehicle_profile,delivery_count,gross_weight,merchandise_value,source_label)
 select p_branch,r.order_number,r.route_name,r.loading_date,r.invoiced_on,r.vehicle_profile,r.delivery_count,r.gross_weight,r.merchandise_value,r.source_label
 from jsonb_to_recordset(p_routes) r(order_number text,route_name text,loading_date date,invoiced_on date,vehicle_profile text,delivery_count integer,gross_weight numeric,merchandise_value numeric,source_label text);
 get diagnostics n=row_count;
 insert into public.innova_mf_invoices(branch_code,order_number,invoice_number,customer,city,neighborhood,merchandise_value,invoice_date)
 select p_branch,i.order_number,i.invoice_number,i.customer,i.city,i.neighborhood,i.merchandise_value,i.invoice_date
 from jsonb_to_recordset(p_invoices) i(order_number text,invoice_number text,customer text,city text,neighborhood text,merchandise_value numeric,invoice_date date);
 return n;
end $$;
revoke all on function public.innova_mf_import(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.innova_mf_import(text,jsonb,jsonb) to authenticated;
commit;