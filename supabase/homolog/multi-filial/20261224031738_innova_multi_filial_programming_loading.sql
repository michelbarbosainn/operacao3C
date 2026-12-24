begin;
create table public.innova_mf_drivers(
 branch_code text not null references public.innova_mf_branches(code), id uuid not null default gen_random_uuid(),
 name text not null check(length(btrim(name)) between 2 and 120),
 plate text not null check(plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
 profile text not null check(length(btrim(profile)) between 1 and 40), active boolean not null default true,
 created_by uuid not null, created_at timestamptz not null default now(),
 primary key(branch_code,id),unique(branch_code,name,plate)
);
create table public.innova_mf_route_ops(
 branch_code text not null, order_number text not null, route_date date not null, loading_time time,
 driver_id uuid, driver_name text, plate text, actual_profile text,
 status text not null default 'EMPLACAR' check(status in ('EMPLACAR','PROGRAMADO','NÃO EMBARCOU')),
 is_loaded boolean not null default false, loaded_at timestamptz, revision integer not null default 0 check(revision>=0),
 updated_by uuid, updated_at timestamptz not null default now(),
 primary key(branch_code,order_number),
 foreign key(branch_code,order_number) references public.innova_mf_routes(branch_code,order_number),
 foreign key(branch_code,driver_id) references public.innova_mf_drivers(branch_code,id),
 check((driver_id is null and driver_name is null and plate is null and actual_profile is null) or (driver_id is not null and driver_name is not null and plate is not null and actual_profile is not null)),
 check(status<>'PROGRAMADO' or driver_id is not null),
 check(status<>'EMPLACAR' or driver_id is null),
 check(not is_loaded or (status='PROGRAMADO' and driver_id is not null)),
 check(is_loaded=(loaded_at is not null))
);
create table public.innova_mf_ops_audit(
 id bigint generated always as identity primary key,branch_code text not null,order_number text not null,
 action text not null, actor uuid not null, before_state jsonb not null, after_state jsonb not null,
 created_at timestamptz not null default now(),
 foreign key(branch_code,order_number) references public.innova_mf_routes(branch_code,order_number)
);
alter table public.innova_mf_drivers enable row level security;
alter table public.innova_mf_route_ops enable row level security;
alter table public.innova_mf_ops_audit enable row level security;
revoke all on public.innova_mf_drivers,public.innova_mf_route_ops,public.innova_mf_ops_audit from public,anon,authenticated;
grant select on public.innova_mf_drivers,public.innova_mf_route_ops,public.innova_mf_ops_audit to authenticated;
create policy mf_driver_read on public.innova_mf_drivers for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
create policy mf_ops_read on public.innova_mf_route_ops for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
create policy mf_ops_audit_read on public.innova_mf_ops_audit for select to authenticated using(exists(select 1 from public.innova_mf_branches b where b.code=branch_code));
create view public.innova_mf_programming with (security_invoker=true) as
select r.*,coalesce(o.route_date,r.loading_date) route_date,o.loading_time,o.driver_id,o.driver_name,o.plate,o.actual_profile,
 coalesce(o.status,'EMPLACAR') status,coalesce(o.is_loaded,false) is_loaded,o.loaded_at,coalesce(o.revision,0) revision
from public.innova_mf_routes r left join public.innova_mf_route_ops o using(branch_code,order_number);
revoke all on public.innova_mf_programming from public,anon,authenticated;
grant select on public.innova_mf_programming to authenticated;
create function innova_mf_private.can_operate(p_branch text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.innova_mf_access a join public.innova_mf_branches b on b.code=p_branch and b.active where a.user_id=auth.uid() and a.active and (a.role='ADMIN' or (a.role='OPERACAO' and a.branch_code=p_branch)))
$$;
revoke all on function innova_mf_private.can_operate(text) from public,anon,authenticated;
create function innova_mf_private.create_driver(p_branch text,p_name text,p_plate text,p_profile text) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not innova_mf_private.can_operate(p_branch) then raise insufficient_privilege using message='branch operation denied'; end if;
 insert into public.innova_mf_drivers(branch_code,name,plate,profile,created_by) values(p_branch,upper(regexp_replace(btrim(p_name),'[[:space:]]+',' ','g')),upper(regexp_replace(btrim(p_plate),'[[:space:]-]','','g')),upper(btrim(p_profile)),auth.uid()) returning id into v_id;
 return v_id;
end $$;
revoke all on function innova_mf_private.create_driver(text,text,text,text) from public,anon,authenticated;
grant execute on function innova_mf_private.create_driver(text,text,text,text) to authenticated;
create function public.innova_mf_create_driver(p_branch text,p_name text,p_plate text,p_profile text) returns uuid language sql security invoker set search_path='' as $$ select innova_mf_private.create_driver(p_branch,p_name,p_plate,p_profile) $$;
revoke all on function public.innova_mf_create_driver(text,text,text,text) from public,anon,authenticated;
grant execute on function public.innova_mf_create_driver(text,text,text,text) to authenticated;
create function innova_mf_private.change_route(p_branch text,p_order text,p_revision integer,p_action text,p_driver uuid default null,p_date date default null,p_time time default null) returns integer language plpgsql security definer set search_path='' as $$
declare r public.innova_mf_routes%rowtype; o public.innova_mf_route_ops%rowtype; prev jsonb; d public.innova_mf_drivers%rowtype;
begin
 if not innova_mf_private.can_operate(p_branch) then raise insufficient_privilege using message='branch operation denied'; end if;
 select * into strict r from public.innova_mf_routes where branch_code=p_branch and order_number=p_order for update;
 insert into public.innova_mf_route_ops(branch_code,order_number,route_date) values(p_branch,p_order,r.loading_date) on conflict do nothing;
 select * into strict o from public.innova_mf_route_ops where branch_code=p_branch and order_number=p_order for update;
 if p_revision is distinct from o.revision then raise exception 'stale route revision'; end if;
 prev:=to_jsonb(o);
 case p_action
 when 'PROGRAMAR' then
  if o.is_loaded or o.status='NÃO EMBARCOU' then raise exception 'route locked for programming'; end if;
  if p_date is null then raise exception 'route date required'; end if;
  if p_driver is null then o.driver_id:=null;o.driver_name:=null;o.plate:=null;o.actual_profile:=null;o.status:='EMPLACAR';
  else
   select * into strict d from public.innova_mf_drivers where branch_code=p_branch and id=p_driver and active;
   o.driver_id:=d.id;o.driver_name:=d.name;o.plate:=d.plate;o.actual_profile:=d.profile;o.status:='PROGRAMADO';
  end if;
  o.route_date:=p_date;o.loading_time:=p_time;
 when 'CARREGAR' then
  if o.status<>'PROGRAMADO' or o.is_loaded or o.driver_id is null then raise exception 'route not ready to load'; end if;
  o.is_loaded:=true;o.loaded_at:=now();
 when 'DESFAZER_CARREGAMENTO' then
  if not o.is_loaded then raise exception 'route is not loaded'; end if;
  o.is_loaded:=false;o.loaded_at:=null;
 when 'NAO_EMBARCOU' then
  if o.is_loaded or o.status='NÃO EMBARCOU' then raise exception 'route locked for no-board'; end if;
  o.status:='NÃO EMBARCOU';
 when 'REABRIR' then
  if o.status<>'NÃO EMBARCOU' then raise exception 'only no-board route can reopen'; end if;
  o.status:=case when o.driver_id is null then 'EMPLACAR' else 'PROGRAMADO' end;
 else raise exception 'unknown route action';
 end case;
 o.revision:=o.revision+1;o.updated_by:=auth.uid();o.updated_at:=now();
 update public.innova_mf_route_ops set route_date=o.route_date,loading_time=o.loading_time,driver_id=o.driver_id,driver_name=o.driver_name,plate=o.plate,actual_profile=o.actual_profile,status=o.status,is_loaded=o.is_loaded,loaded_at=o.loaded_at,revision=o.revision,updated_by=o.updated_by,updated_at=o.updated_at where branch_code=p_branch and order_number=p_order;
 insert into public.innova_mf_ops_audit(branch_code,order_number,action,actor,before_state,after_state) values(p_branch,p_order,p_action,auth.uid(),prev,to_jsonb(o));
 return o.revision;
end $$;
revoke all on function innova_mf_private.change_route(text,text,integer,text,uuid,date,time) from public,anon,authenticated;
grant execute on function innova_mf_private.change_route(text,text,integer,text,uuid,date,time) to authenticated;
create function public.innova_mf_change_route(p_branch text,p_order text,p_revision integer,p_action text,p_driver uuid default null,p_date date default null,p_time time default null) returns integer language sql security invoker set search_path='' as $$ select innova_mf_private.change_route(p_branch,p_order,p_revision,p_action,p_driver,p_date,p_time) $$;
revoke all on function public.innova_mf_change_route(text,text,integer,text,uuid,date,time) from public,anon,authenticated;
grant execute on function public.innova_mf_change_route(text,text,integer,text,uuid,date,time) to authenticated;
commit;