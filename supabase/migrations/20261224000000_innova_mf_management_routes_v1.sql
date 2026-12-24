-- Read-only consolidated management. Existing imports, operations and payments remain unchanged.
create or replace function innova_mf_private.management_routes_v1(p_from date,p_to date,p_branch text,p_search text,p_status text,p_loaded text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not exists (select 1 from public.innova_mf_access a where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')) then
    raise exception 'Acesso restrito à administração e gestão' using errcode='42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to-p_from > 366 or coalesce(p_branch,'') not in ('','SUMARE','LONDRINA') or coalesce(p_loaded,'') not in ('','true','false') or coalesce(p_offset,0)<0 then
    raise exception 'Filtros inválidos' using errcode='22023';
  end if;
  with routes as (
    select 'SUMARE'::text branch, r.id::text route_id, r.plan_number plan, coalesce(r.route_date,r.loading_on) route_date,r.loading_on loading_date,r.loading_time,
      coalesce(nullif(r.city,''),r.destination) city,r.vehicle_profile profile,r.driver_name,r.plate,r.route_status status,coalesce(l.is_loaded,false) loaded,r.delivery_count deliveries,r.gross_weight weight,r.merchandise_value merchandise
    from public.pcd_routes r left join public.pcd_route_loading_state l on l.route_id=r.id where r.is_active
    union all
    select p.branch_code,p.order_number,p.order_number,p.route_date,p.loading_date,p.loading_time::text,p.route_name,coalesce(p.actual_profile,p.vehicle_profile),p.driver_name,p.plate,p.status,p.is_loaded,p.delivery_count,p.gross_weight,p.merchandise_value
    from public.innova_mf_programming p where p.branch_code='LONDRINA'
  ), filtered as (
    select r.*, nullif(regexp_replace(upper(coalesce(r.plate,'')), '[^A-Z0-9]', '', 'g'),'') plate_key
    from routes r join public.innova_mf_branches b on b.code=r.branch and b.active
    where r.route_date between p_from and p_to and (coalesce(p_branch,'')='' or r.branch=p_branch)
      and (coalesce(p_status,'')='' or r.status=p_status)
      and (coalesce(p_loaded,'')='' or r.loaded=(p_loaded='true'))
      and (coalesce(trim(p_search),'')='' or strpos(lower(concat_ws(' ',r.plan,r.city,r.driver_name,r.plate,r.profile)),lower(trim(p_search)))>0)
  ), counts as (
    select branch,count(*) routes,count(*) filter(where status in ('EM ROTA','CONTINUAR ROTA')) enroute,
      count(distinct plate_key) filter(where status in ('EM ROTA','CONTINUAR ROTA')) vehicles,
      count(*) filter(where status in ('EM ROTA','CONTINUAR ROTA') and plate_key is null) unidentified,
      count(*) filter(where status='PROGRAMADO') programmed,count(*) filter(where status='EMPLACAR') unassigned,
      count(*) filter(where status='CONCLUÍDO') completed,count(*) filter(where status='NÃO EMBARCOU') not_boarded,
      count(*) filter(where loaded) loaded
    from filtered group by branch
  ), page as (select * from filtered order by route_date desc,branch,plan,route_id limit 50 offset coalesce(p_offset,0))
  select jsonb_build_object('total',(select count(*) from filtered),
    'vehicles',(select count(distinct plate_key) from filtered where status in ('EM ROTA','CONTINUAR ROTA')),
    'branches',coalesce((select jsonb_agg(to_jsonb(c) order by c.branch) from counts c),'[]'::jsonb),
    'rows',coalesce((select jsonb_agg(to_jsonb(pg)-'plate_key' order by pg.route_date desc,pg.branch,pg.plan,pg.route_id) from page pg),'[]'::jsonb)) into result;
  return result;
end; $$;
revoke all on function innova_mf_private.management_routes_v1(date,date,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function innova_mf_private.management_routes_v1(date,date,text,text,text,text,integer) to authenticated;
create or replace function public.innova_mf_management_routes_v1(p_from date,p_to date,p_branch text default '',p_search text default '',p_status text default '',p_loaded text default '',p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
select innova_mf_private.management_routes_v1(p_from,p_to,p_branch,p_search,p_status,p_loaded,p_offset)
$$;
revoke all on function public.innova_mf_management_routes_v1(date,date,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.innova_mf_management_routes_v1(date,date,text,text,text,text,integer) to authenticated;
