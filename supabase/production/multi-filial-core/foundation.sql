-- Multi-Filial Core 1.0 — additive foundation; legacy Sumaré data remains intact.
alter table public.pcd_drivers add column home_branch_code text not null default 'SUMARE' references public.innova_mf_branches(code);
alter table public.pcd_routes add column branch_code text not null default 'SUMARE' references public.innova_mf_branches(code);
create index pcd_drivers_home_branch_idx on public.pcd_drivers(home_branch_code);
create index pcd_routes_branch_date_idx on public.pcd_routes(branch_code,route_date);
CREATE OR REPLACE FUNCTION public.pcd_v8_drivers(p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.pcd_allowed_users WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Nao autorizado'; END IF;
 IF p_date IS NULL THEN RAISE EXCEPTION 'Data da rota obrigatoria'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.name),'[]'::jsonb) INTO v_result
 FROM (
  SELECT d.id,d.name,d.plate,d.profile,d.category,d.base_status,d.registration_pending,d.home_branch_code,
   CASE WHEN d.base_status='INATIVO' THEN 'INATIVO'
        WHEN EXISTS(SELECT 1 FROM public.pcd_driver_persistent_blocks b WHERE b.driver_id=d.id AND b.released_at IS NULL AND b.blocked_from<=p_date) THEN 'INDISPONIVEL'
        WHEN EXISTS(SELECT 1 FROM public.pcd_routes r WHERE r.driver_id=d.id AND r.route_date=p_date AND r.is_active AND r.route_status<>'NÃO EMBARCOU') THEN 'PROGRAMADO'
        WHEN dd.status='INDISPONIVEL' THEN 'INDISPONIVEL'
        WHEN dd.status='DISPONIVEL' THEN 'DISPONIVEL'
        WHEN upper(btrim(d.category))='AGREGADO' AND EXISTS(
         SELECT 1 FROM public.pcd_routes r WHERE r.driver_id=d.id AND r.route_date=p_date-1 AND r.is_active AND r.route_status NOT IN ('NÃO EMBARCOU','EMPLACAR','PROGRAMAR')
        ) THEN 'DISPONIVEL'
        ELSE 'INDISPONIVEL' END AS day_status,
   (SELECT count(*) FROM public.pcd_routes r WHERE r.driver_id=d.id AND r.route_date=p_date AND r.is_active AND r.route_status<>'NÃO EMBARCOU') AS routes_count,
   EXISTS(SELECT 1 FROM public.pcd_driver_persistent_blocks b WHERE b.driver_id=d.id AND b.released_at IS NULL AND b.blocked_from<=p_date) AS persistent_block,
   (SELECT b.reason FROM public.pcd_driver_persistent_blocks b WHERE b.driver_id=d.id AND b.released_at IS NULL AND b.blocked_from<=p_date) AS block_reason,
   CASE WHEN dd.status IS NOT NULL THEN 'MANUAL'
        WHEN upper(btrim(d.category))='AGREGADO' AND EXISTS(SELECT 1 FROM public.pcd_routes r WHERE r.driver_id=d.id AND r.route_date=p_date-1 AND r.is_active AND r.route_status NOT IN ('NÃO EMBARCOU','EMPLACAR','PROGRAMAR')) THEN 'CONTINUIDADE'
        ELSE 'PADRAO' END AS availability_source
  FROM public.pcd_drivers d
  LEFT JOIN public.pcd_driver_days dd ON dd.driver_id=d.id AND dd.service_date=p_date
 ) t;
 RETURN v_result;
END;$function$;
CREATE OR REPLACE FUNCTION public.pcd_v8_routes(p_search text DEFAULT ''::text, p_date date DEFAULT NULL::date, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count bigint;v_rows jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 if p_limit<1 or p_limit>100 or p_offset<0 then raise exception 'Paginação inválida'; end if;
 select count(*) into v_count from public.pcd_routes r
 where (p_date is null or r.route_date=p_date)
 and (nullif(btrim(p_search),'') is null or r.plan_number ilike '%'||p_search||'%' or coalesce(r.city,'') ilike '%'||p_search||'%' or coalesce(r.driver_name,'') ilike '%'||p_search||'%' or coalesce(r.plate,'') ilike '%'||p_search||'%');
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_rows from (
 select r.id,r.plan_number,r.complement,r.transport,r.destination,r.city,r.neighborhood,r.vehicle_profile,r.gross_weight,r.delivery_count,
 r.invoiced_on,r.operation_type,r.merchandise_value,r.loading_on,r.request_date,r.route_date,r.loading_time,r.driver_name,r.plate,r.driver_id,
 r.branch_code,r.route_status,r.gm_status,r.sac_notes,r.is_active,r.duplicate_kind,r.parent_route_id,r.updated_at
 from public.pcd_routes r
 where (p_date is null or r.route_date=p_date)
 and (nullif(btrim(p_search),'') is null or r.plan_number ilike '%'||p_search||'%' or coalesce(r.city,'') ilike '%'||p_search||'%' or coalesce(r.driver_name,'') ilike '%'||p_search||'%' or coalesce(r.plate,'') ilike '%'||p_search||'%')
 order by r.route_date desc nulls last,r.id desc limit p_limit offset p_offset) x;
 return jsonb_build_object('total',v_count,'rows',v_rows);
end;$function$;
-- The existing RLS/authorization remains intact. The new RPCs check legacy allowlist and admin role.
create function innova_mf_private.core_driver_catalog()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado' using errcode='42501'; end if;
 return jsonb_build_object(
 'can_edit',exists(select 1 from public.innova_mf_access where user_id=auth.uid() and active and role='ADMIN'),
 'branches',(select jsonb_agg(jsonb_build_object('code',code,'name',name,'uf',uf) order by name) from public.innova_mf_branches where active),
 'drivers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'plate',plate,'profile',profile,'category',category,'base_status',base_status,'home_branch_code',home_branch_code) order by name,id) from public.pcd_drivers),'[]'::jsonb));
end $$;
create function innova_mf_private.core_save_driver(p_branch text,p_driver_id bigint,p_name text,p_plate text,p_profile text,p_category text)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_id bigint;v_name text;v_plate text;v_profile text;v_category text;v_old text;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) or not exists(select 1 from public.innova_mf_access where user_id=auth.uid() and active and role='ADMIN') then raise exception 'Cadastro de filial restrito à administração' using errcode='42501'; end if;
 if not exists(select 1 from public.innova_mf_branches where code=p_branch and active) then raise exception 'Filial inválida';end if;
 perform pg_catalog.pg_advisory_xact_lock(581221);
 if p_driver_id is not null then
  select home_branch_code into v_old from public.pcd_drivers where id=p_driver_id for update;
  if not found then raise exception 'Motorista não encontrado';end if;
  if v_old is distinct from p_branch then
   update public.pcd_drivers set home_branch_code=p_branch where id=p_driver_id;
   insert into public.pcd_v5_audit(driver_id,actor,action,before_data,after_data) values(p_driver_id,auth.uid(),'FILIAL_MOTORISTA',jsonb_build_object('home_branch_code',v_old),jsonb_build_object('home_branch_code',p_branch));
  end if;
  return p_driver_id;
 end if;
 v_name:=nullif(btrim(p_name),'');v_plate:=upper(regexp_replace(coalesce(p_plate,''),'[^A-Za-z0-9]','','g'));v_profile:=upper(btrim(p_profile));v_category:=upper(btrim(p_category));
 if v_name is null or length(v_name)>120 or v_plate !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' or v_profile is null or v_profile not in ('FIORINO','VAN','VUC','MEDIO') or v_category is null or v_category not in ('AGREGADO','SPOT') then raise exception 'Informe nome, placa, perfil e categoria válidos';end if;
 if exists(select 1 from public.pcd_drivers d where upper(btrim(d.name))=upper(v_name) and upper(regexp_replace(d.plate,'[^A-Za-z0-9]','','g'))=v_plate) then raise exception 'Motorista já cadastrado: use o registro existente';end if;
 insert into public.pcd_drivers(name,plate,profile,category,home_branch_code,base_status,registration_pending) values(v_name,v_plate,v_profile,v_category,p_branch,'INDISPONIVEL',false) returning id into v_id;
 insert into public.pcd_v5_audit(driver_id,actor,action,after_data) values(v_id,auth.uid(),'CADASTRO_MOTORISTA',jsonb_build_object('name',v_name,'plate',v_plate,'profile',v_profile,'category',v_category,'home_branch_code',p_branch));
 return v_id;
end $$;
-- Any write path that assigns a driver from another base must have explicit confirmation.
-- This protects older RPCs and imports as well. Existing historical assignments are untouched.
create function innova_mf_private.core_guard_cross_assignment()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_home text;
begin
 if new.driver_id is null then return new; end if;
 if tg_op='UPDATE' then
  if old.driver_id is not distinct from new.driver_id and old.branch_code is not distinct from new.branch_code then return new;end if;
 end if;
 select home_branch_code into v_home from public.pcd_drivers where id=new.driver_id;
 if v_home is distinct from new.branch_code and pg_catalog.current_setting('innova.cross_assignment',true) is distinct from (new.id::text||':'||new.driver_id::text||':'||new.branch_code||':'||v_home) then
  raise exception 'Motorista de outra filial: confirme pelo seletor de escala da programação';
 end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_guard_cross_assignment() from public,anon,authenticated;
create trigger pcd_core_cross_assignment before insert or update of driver_id,branch_code on public.pcd_routes for each row execute function innova_mf_private.core_guard_cross_assignment();
create function innova_mf_private.core_assign(p_route_id bigint,p_driver_id bigint,p_confirm_second boolean,p_confirm_branch boolean,p_expected_home text,p_expected_branch text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.pcd_routes%rowtype;d public.pcd_drivers%rowtype;v_result jsonb;v_cross boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(581221);
 select * into r from public.pcd_routes where id=p_route_id for update;
 if not found or not r.is_active then raise exception 'Rota inexistente ou inativa';end if;
 -- Phase 1: no Londrina routes are activated until all legacy module access rules are migrated.
 if r.branch_code<>'SUMARE' then raise exception 'Filial ainda não ativada na operação compartilhada';end if;
 select * into d from public.pcd_drivers where id=p_driver_id for update;
 if not found or d.base_status='INATIVO' then raise exception 'Motorista não disponível para escala';end if;
 v_cross:=d.home_branch_code<>r.branch_code and r.driver_id is distinct from d.id;
 if v_cross and (p_confirm_branch is not true or p_expected_home is distinct from d.home_branch_code or p_expected_branch is distinct from r.branch_code) then
  return jsonb_build_object('requires_branch_confirmation',true,'home_branch',d.home_branch_code,'route_branch',r.branch_code);
 end if;
 if v_cross then perform pg_catalog.set_config('innova.cross_assignment',r.id::text||':'||d.id::text||':'||r.branch_code||':'||d.home_branch_code,true);end if;
 v_result:=public.pcd_v8_assign(p_route_id,p_driver_id,coalesce(p_confirm_second,false));
 perform pg_catalog.set_config('innova.cross_assignment','',true);
 if v_cross and coalesce((v_result->>'ok')::boolean,false) and not coalesce((v_result->>'unchanged')::boolean,false) then
  insert into public.pcd_v5_audit(route_id,driver_id,actor,action,after_data) values(r.id,d.id,auth.uid(),'ESCALA_ENTRE_FILIAIS',jsonb_build_object('home_branch_code',d.home_branch_code,'route_branch_code',r.branch_code));
 end if;
 return v_result;
end $$;
create function public.pcd_core_driver_catalog() returns jsonb language sql stable security invoker set search_path='' as $$ select innova_mf_private.core_driver_catalog() $$;
create function public.pcd_core_save_driver(p_branch text,p_driver_id bigint default null,p_name text default null,p_plate text default null,p_profile text default null,p_category text default null) returns bigint language sql security invoker set search_path='' as $$ select innova_mf_private.core_save_driver(p_branch,p_driver_id,p_name,p_plate,p_profile,p_category) $$;
create function public.pcd_core_assign(p_route_id bigint,p_driver_id bigint,p_confirm_second boolean default false,p_confirm_branch boolean default false,p_expected_home text default null,p_expected_branch text default null) returns jsonb language sql security invoker set search_path='' as $$ select innova_mf_private.core_assign(p_route_id,p_driver_id,p_confirm_second,p_confirm_branch,p_expected_home,p_expected_branch) $$;
revoke all on function innova_mf_private.core_driver_catalog(),innova_mf_private.core_save_driver(text,bigint,text,text,text,text),innova_mf_private.core_assign(bigint,bigint,boolean,boolean,text,text),public.pcd_core_driver_catalog(),public.pcd_core_save_driver(text,bigint,text,text,text,text),public.pcd_core_assign(bigint,bigint,boolean,boolean,text,text) from public,anon,authenticated;
grant execute on function innova_mf_private.core_driver_catalog(),innova_mf_private.core_save_driver(text,bigint,text,text,text,text),innova_mf_private.core_assign(bigint,bigint,boolean,boolean,text,text),public.pcd_core_driver_catalog(),public.pcd_core_save_driver(text,bigint,text,text,text,text),public.pcd_core_assign(bigint,bigint,boolean,boolean,text,text) to authenticated;
