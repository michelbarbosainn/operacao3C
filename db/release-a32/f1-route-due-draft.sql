create or replace function public.pcd_f1_city_key(v text) returns text language sql immutable set search_path='' as $$ select regexp_replace(upper(translate(coalesce(v,''),'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),'[^A-Z0-9]','','g') $$;
create or replace function public.pcd_f1_route_due(p_route_id bigint) returns numeric language plpgsql stable set search_path='' as $$
declare r public.pcd_routes%rowtype; prof text; contracted text; cities text[]; citykey text; bandkey integer; freight numeric; toll numeric; comp numeric; n integer; locked numeric;
begin
select * into strict r from public.pcd_routes where id=p_route_id;
if not r.is_active or public.pcd_f1_city_key(r.route_status)='NAOEMBARCOU' or nullif(btrim(r.driver_name),'') is null then raise exception 'Rota sem obrigação financeira'; end if;
select locked_total into locked from public.pcd_route_payment_state where route_id=r.id;
if locked is not null then return locked; end if;
if r.parent_route_id is not null or exists(select 1 from public.pcd_routes x where x.id<>r.id and x.is_active and x.plan_number=r.plan_number and x.route_date=r.route_date and x.vehicle_profile=r.vehicle_profile and x.parent_route_id is null) then raise exception 'Rota agrupada ou derivada exige conciliação'; end if;
contracted:=upper(btrim(r.vehicle_profile));
select upper(btrim(d.profile)) into prof from public.pcd_drivers d where d.id=r.driver_id;
if prof is null then raise exception 'Perfil embarcado não confirmado'; end if;
select array_agg(distinct public.pcd_f1_city_key(i.city)) into cities from public.pcd_v8_invoices i where i.plan_number=r.plan_number and nullif(btrim(i.city),'') is not null;
cities:=coalesce(cities,array[public.pcd_f1_city_key(r.city)]);
if exists(select 1 from unnest(cities) c where not exists(select 1 from public.pcd_billing_city_rates t where public.pcd_f1_city_key(t.city)=c and upper(btrim(t.vehicle_profile))=contracted)) then raise exception 'Cidade/perfil sem tabela'; end if;
select public.pcd_f1_city_key(t.city),t.band into citykey,bandkey from public.pcd_billing_city_rates t where public.pcd_f1_city_key(t.city)=any(cities) and upper(btrim(t.vehicle_profile))=contracted order by coalesce(t.distance_km,0) desc,t.band desc,t.id limit 1;
select count(distinct t.freight_payable),min(t.freight_payable) into n,freight from public.pcd_billing_city_rates t where public.pcd_f1_city_key(t.city)=any(cities) and upper(btrim(t.vehicle_profile))=prof and t.band=bandkey and coalesce(t.distance_km,0)=(select max(coalesce(x.distance_km,0)) from public.pcd_billing_city_rates x where public.pcd_f1_city_key(x.city)=any(cities) and upper(btrim(x.vehicle_profile))=prof and x.band=bandkey);
if n<>1 then raise exception 'Frete ausente ou divergente'; end if;
select count(distinct amount),min(amount) into n,toll from public.pcd_billing_tolls where public.pcd_f1_city_key(city)=citykey;
if n<>1 then raise exception 'Pedágio ausente ou divergente'; end if;
select amount into comp from public.pcd_billing_additions where route_id=r.id;
return round(freight+toll*case when public.pcd_f1_city_key(prof) in ('34','TRESQUARTOS','MEDIO','MEDIUM') then 2 else 1 end+coalesce(comp,0),2);
end $$;
revoke all on function public.pcd_f1_city_key(text),public.pcd_f1_route_due(bigint) from public,anon,authenticated,service_role;