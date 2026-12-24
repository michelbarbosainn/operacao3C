-- Proteção das funções legadas da operação única.
alter table public.innova_mf_branches add column if not exists operational_enabled boolean not null default false;
update public.innova_mf_branches set operational_enabled=true where code='SUMARE';

create or replace function innova_mf_private.core_branch_can_read(p_branch text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.innova_mf_access a
 join public.pcd_allowed_users u on u.user_id=a.user_id
 join public.innova_mf_branches b on b.code=p_branch and b.active
 where a.user_id=auth.uid() and a.active
 and (a.role in ('ADMIN','GESTAO') or (a.role='OPERACAO' and a.branch_code=p_branch)));
$$;
revoke all on function innova_mf_private.core_branch_can_read(text) from public,anon,authenticated;
create or replace function innova_mf_private.core_assert_route_write(p_route_id bigint)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.pcd_routes r
 join public.innova_mf_branches b on b.code=r.branch_code and b.active and b.operational_enabled
 join public.innova_mf_access a on a.user_id=auth.uid() and a.active
 join public.pcd_allowed_users u on u.user_id=a.user_id
 where r.id=p_route_id and (a.role='ADMIN' or (a.role='OPERACAO' and a.branch_code=r.branch_code)))
 then raise exception 'Rota inexistente ou sem permissão operacional para a filial' using errcode='42501'; end if;
end;
$$;
revoke all on function innova_mf_private.core_assert_route_write(bigint) from public,anon,authenticated;
create or replace function innova_mf_private.core_guard_batch_source()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.branch_code is distinct from new.branch_code or old.source_code is distinct from new.source_code then raise exception 'Origem do lote de importação é imutável';end if;
 end if;
 if tg_op='INSERT' and not exists(select 1 from public.innova_mf_branches b where b.code=new.branch_code and b.active and b.operational_enabled) then
  raise exception 'Filial ainda não habilitada para importação na base principal' using errcode='42501';
 end if;
 if not exists(select 1 from innova_mf_private.core_import_sources s where s.source_code=new.source_code and s.branch_code=new.branch_code and s.enabled) then
  raise exception 'Origem de importação não autorizada para esta filial';
 end if;
 return new;
end $$;

CREATE OR REPLACE FUNCTION public.pcd_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid())
  then raise exception 'Usuário não autorizado'; end if;
  return jsonb_build_object(
    'total_routes',(select count(*) from public.pcd_routes where innova_mf_private.core_branch_can_read(branch_code)),
    'recent_routes',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from
      (select id,plan_number,city,vehicle_profile,driver_name,plate,loading_on,sac_status
       from public.pcd_routes where innova_mf_private.core_branch_can_read(branch_code) order by id desc limit 50) x),
    'recent_batches',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from
      (select import_type,created_at,received,inserted,repeated,conflicts,invalid
       from public.pcd_import_batches where innova_mf_private.core_branch_can_read(branch_code) order by created_at desc limit 10) x)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.pcd_gm_v1344_manual(p_route_id bigint, p_completed integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE oldval integer; maxval integer;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.pcd_allowed_users u WHERE u.user_id=auth.uid()) THEN
  RAISE EXCEPTION 'Usuario nao autorizado';
 END IF;
 SELECT r.delivery_count INTO maxval FROM public.pcd_routes r WHERE r.id=p_route_id AND r.is_active=true FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rota nao encontrada ou inativa'; END IF;
 IF p_completed IS NOT NULL AND (p_completed<0 OR p_completed>COALESCE(maxval,0)) THEN RAISE EXCEPTION 'Quantidade fora do limite'; END IF;
 INSERT INTO public.pcd_greenmile_performance(route_id) VALUES(p_route_id) ON CONFLICT DO NOTHING;
 SELECT p.manual_completed INTO oldval FROM public.pcd_greenmile_performance p WHERE p.route_id=p_route_id FOR UPDATE;
 UPDATE public.pcd_greenmile_performance SET manual_completed=p_completed,manual_at=now(),manual_by=auth.uid() WHERE route_id=p_route_id;
 INSERT INTO public.pcd_greenmile_manual_audit(route_id,previous_value,new_value,changed_by) VALUES(p_route_id,oldval,p_completed,auth.uid());
END $function$;

CREATE OR REPLACE FUNCTION public.pcd_list_routes(p_search text DEFAULT ''::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_status text DEFAULT ''::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_total bigint;v_rows jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid())
  then raise exception 'Acesso não autorizado'; end if;
  if p_limit < 1 or p_limit > 100 or p_offset < 0 then raise exception 'Paginação inválida'; end if;
  select count(*) into v_total from public.pcd_routes r
  where innova_mf_private.core_branch_can_read(r.branch_code) and (nullif(btrim(p_search),'') is null or
         r.plan_number ilike '%'||btrim(p_search)||'%' or
         coalesce(r.driver_name,'') ilike '%'||btrim(p_search)||'%' or
         coalesce(r.plate,'') ilike '%'||btrim(p_search)||'%' or
         coalesce(r.city,'') ilike '%'||btrim(p_search)||'%')
    and (p_from is null or r.loading_on >= p_from)
    and (p_to is null or r.loading_on <= p_to)
    and (nullif(p_status,'') is null or
         (p_status='SEM_MOTORISTA' and nullif(btrim(coalesce(r.driver_name,'')),'') is null) or
         (p_status='PROGRAMADA' and nullif(btrim(coalesce(r.driver_name,'')),'') is not null) or
         r.sac_status=p_status);
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into v_rows
  from (select r.id,r.plan_number,r.complement,r.transport,r.destination,r.city,
               r.neighborhood,r.vehicle_profile,r.gross_weight,r.delivery_count,
               r.invoiced_on,r.operation_type,r.merchandise_value,r.loading_on,
               r.loading_time,r.driver_name,r.plate,r.sac_status,r.sac_notes,
               r.updated_at
        from public.pcd_routes r
        where innova_mf_private.core_branch_can_read(r.branch_code) and (nullif(btrim(p_search),'') is null or
               r.plan_number ilike '%'||btrim(p_search)||'%' or
               coalesce(r.driver_name,'') ilike '%'||btrim(p_search)||'%' or
               coalesce(r.plate,'') ilike '%'||btrim(p_search)||'%' or
               coalesce(r.city,'') ilike '%'||btrim(p_search)||'%')
          and (p_from is null or r.loading_on >= p_from)
          and (p_to is null or r.loading_on <= p_to)
          and (nullif(p_status,'') is null or
               (p_status='SEM_MOTORISTA' and nullif(btrim(coalesce(r.driver_name,'')),'') is null) or
               (p_status='PROGRAMADA' and nullif(btrim(coalesce(r.driver_name,'')),'') is not null) or
               r.sac_status=p_status)
        order by r.loading_on desc nulls last,r.id desc
        limit p_limit offset p_offset) t;
  return jsonb_build_object('total',v_total,'rows',v_rows);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pcd_update_route(p_id bigint, p_driver text, p_plate text, p_status text, p_notes text, p_expected_updated_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_old public.pcd_routes%rowtype;v_new public.pcd_routes%rowtype;
begin
 perform innova_mf_private.core_assert_route_write(p_id);
  if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid())
  then raise exception 'Acesso não autorizado'; end if;
  if p_status not in ('AGUARDANDO','EM_ROTA','ENTREGUE','OCORRENCIA','DEVOLUCAO','NAO_CONCLUIDA')
  then raise exception 'Status inválido'; end if;
  if length(coalesce(p_driver,''))>150 or length(coalesce(p_plate,''))>20 or length(coalesce(p_notes,''))>4000
  then raise exception 'Campo excede tamanho permitido'; end if;
  if p_status in ('OCORRENCIA','DEVOLUCAO','NAO_CONCLUIDA') and nullif(btrim(coalesce(p_notes,'')),'') is null
  then raise exception 'Observação obrigatória para ocorrência, devolução ou não concluída'; end if;
  select * into v_old from public.pcd_routes where id=p_id for update;
  if not found then raise exception 'Rota não encontrada'; end if;
  if p_expected_updated_at is distinct from v_old.updated_at
  then raise exception 'A rota foi alterada por outro usuário. Atualize a consulta antes de salvar.'; end if;
  update public.pcd_routes
  set driver_name=nullif(btrim(p_driver),''),
      plate=nullif(upper(btrim(p_plate)),''),
      sac_status=p_status,
      sac_notes=nullif(btrim(p_notes),''),
      updated_at=clock_timestamp()
  where id=p_id returning * into v_new;
  if row(v_old.driver_name,v_old.plate,v_old.sac_status,v_old.sac_notes)
      is distinct from row(v_new.driver_name,v_new.plate,v_new.sac_status,v_new.sac_notes)
  then
    insert into public.pcd_route_audit(route_id,actor,action,before_data,after_data)
    values(p_id,auth.uid(),'EDICAO_OPERACIONAL',
      jsonb_build_object('driver_name',v_old.driver_name,'plate',v_old.plate,
                         'sac_status',v_old.sac_status,'sac_notes',v_old.sac_notes),
      jsonb_build_object('driver_name',v_new.driver_name,'plate',v_new.plate,
                         'sac_status',v_new.sac_status,'sac_notes',v_new.sac_notes));
  end if;
  return to_jsonb(v_new);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pcd_v10_set_loaded(p_route_id bigint, p_is_loaded boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_status text; v_active boolean;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 IF auth.uid() IS NULL OR (auth.jwt()->>'email') NOT ILIKE '%@innovasl.com.br' THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 SELECT route_status,is_active INTO v_status,v_active FROM public.pcd_routes WHERE id=p_route_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rota não encontrada'; END IF;
 IF NOT v_active OR upper(trim(v_status)) IN ('NÃO EMBARCOU','NAO EMBARCOU') THEN RAISE EXCEPTION 'Rota inativa ou não embarcada'; END IF;
 INSERT INTO public.pcd_route_loading_state(route_id,is_loaded,changed_at,changed_by) VALUES(p_route_id,p_is_loaded,now(),auth.uid())
 ON CONFLICT(route_id) DO UPDATE SET is_loaded=excluded.is_loaded,changed_at=excluded.changed_at,changed_by=excluded.changed_by;
 RETURN p_is_loaded;
END;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v1326_create_continuity(p_parent_route_id bigint, p_route_date date, p_driver_id bigint, p_delivery_count integer, p_responsibility text, p_reason text, p_authorization text DEFAULT NULL::text, p_action text DEFAULT 'CONTINUAR'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_parent public.pcd_routes%rowtype;
 v_driver public.pcd_drivers%rowtype;
 v_new_id bigint;
 v_used integer;
 v_uuid uuid;
begin
 perform innova_mf_private.core_assert_route_write(p_parent_route_id);
 if auth.uid() is null or not exists (
  select 1 from public.pcd_allowed_users where user_id=auth.uid()
 ) then raise exception 'Usuário não autorizado'; end if;
 if p_action not in ('CONTINUAR','TRANSFERIR') or p_action is null then
  raise exception 'Ação inválida'; end if;
 if p_responsibility not in ('TRANSPORTADORA','CLIENTE_AUTORIZADO') or p_responsibility is null then
  raise exception 'Responsabilidade inválida'; end if;
 if p_route_date is null or p_driver_id is null or p_delivery_count is null or p_delivery_count < 1 then
  raise exception 'Informe data, motorista e entregas pendentes'; end if;
 if length(btrim(coalesce(p_reason,''))) < 10 then raise exception 'Justificativa insuficiente'; end if;
 if p_responsibility='CLIENTE_AUTORIZADO' and length(btrim(coalesce(p_authorization,'')))=0 then
  raise exception 'Referência da autorização é obrigatória'; end if;
 select * into v_parent from public.pcd_routes where id=p_parent_route_id for update;
 if not found then raise exception 'Rota original não encontrada'; end if;
 if v_parent.parent_route_id is not null then raise exception 'Selecione a rota original, não uma continuidade'; end if;
 if not coalesce(v_parent.is_active,true) then raise exception 'Rota inativa'; end if;
 if upper(coalesce(v_parent.route_status,'')) in ('NÃO EMBARCOU','NAO EMBARCOU') then
  raise exception 'Rota não embarcada não admite continuidade'; end if;
 if p_route_date < coalesce(v_parent.route_date,v_parent.loading_on) then
  raise exception 'A nova data não pode anteceder a rota original'; end if;
 select * into v_driver from public.pcd_drivers where id=p_driver_id;
 if not found or v_driver.base_status='INATIVO' then raise exception 'Motorista inválido ou inativo'; end if;
 if v_driver.home_branch_code is distinct from v_parent.branch_code then raise exception 'Continuidade entre filiais requer confirmação pela escala multi-filial' using errcode='42501'; end if;
 select coalesce(sum(c.delivery_count),0)::integer into v_used
 from public.pcd_routes c where c.parent_route_id=v_parent.id and c.is_active;
 if p_delivery_count + v_used > coalesce(v_parent.delivery_count,0) then
  raise exception 'Quantidade superior às entregas disponíveis na rota original'; end if;
 -- Preserva dados operacionais de referência; a nova viagem tem identidade própria.
 insert into public.pcd_routes (
  business_key,source_fingerprint,plan_number,complement,transport,destination,
  city,neighborhood,vehicle_profile,gross_weight,delivery_count,invoiced_on,
  operation_type,merchandise_value,loading_on,loading_time,driver_name,plate,
  sac_status,import_batch_id,driver_id,route_status,gm_status,is_active,
  duplicate_kind,parent_route_id,assignment_note,request_date,route_date,branch_code
 ) values (
  'CONT-'||v_parent.id||'-'||gen_random_uuid()::text,
  'CONT-'||gen_random_uuid()::text,
  v_parent.plan_number,v_parent.complement,v_parent.transport,v_parent.destination,
  v_parent.city,v_parent.neighborhood,v_parent.vehicle_profile,
  null,p_delivery_count,v_parent.invoiced_on,
  v_parent.operation_type,null,p_route_date,v_parent.loading_time,
  v_driver.name,v_driver.plate,
  'AGUARDANDO',v_parent.import_batch_id,p_driver_id,'PROGRAMADO',null,true,
  case when p_action='TRANSFERIR' then 'TRANSFERENCIA' else 'CONTINUIDADE' end,
  v_parent.id, left(p_reason,2000),v_parent.request_date,p_route_date,v_parent.branch_code
 ) returning id into v_new_id;
 insert into public.pcd_route_continuities
 (route_id,parent_route_id,action,responsibility,reason,authorization_reference,created_by)
 values(v_new_id,v_parent.id,p_action,p_responsibility,btrim(p_reason),
 nullif(btrim(coalesce(p_authorization,'')),''),auth.uid());
 return jsonb_build_object('ok',true,'route_id',v_new_id,'parent_route_id',v_parent.id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.pcd_v1328_continuity_colors(p_route_ids bigint[])
 RETURNS TABLE(route_id bigint, responsibility text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null then raise exception 'Autenticação obrigatória'; end if;
 if coalesce(array_length(p_route_ids,1),0)>100 then raise exception 'Limite de 100 rotas por consulta'; end if;
 return query
 select c.parent_route_id, case
   when count(distinct c.responsibility)=1 then min(c.responsibility)
   else 'NAO_CLASSIFICADA' end::text
 from public.pcd_route_continuities c
 join public.pcd_routes r on r.id=c.parent_route_id
 where c.parent_route_id=any(coalesce(p_route_ids,array[]::bigint[]))
   and innova_mf_private.core_branch_can_read(r.branch_code) and r.route_status='CONTINUAR ROTA' and c.action='CONTINUAR'
 group by c.parent_route_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pcd_v1352_set_complement(p_route_id bigint, p_complement text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_old text; v_new text := btrim(coalesce(p_complement,''));
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 IF auth.uid() IS NULL OR NOT EXISTS (
  SELECT 1 FROM public.pcd_allowed_users u WHERE u.user_id=auth.uid()
 ) THEN RAISE EXCEPTION 'Usuário sem permissão operacional'; END IF;
 IF length(v_new)>2000 THEN RAISE EXCEPTION 'Complemento excede 2000 caracteres'; END IF;
 SELECT complement INTO v_old FROM public.pcd_routes WHERE id=p_route_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rota não encontrada'; END IF;
 -- Primeiro altera a rota; em seguida cria o bloqueio para importações futuras.
 UPDATE public.pcd_routes SET complement=v_new WHERE id=p_route_id;
 INSERT INTO public.pcd_route_complement_manual(route_id,value,changed_by,changed_at)
 VALUES(p_route_id,v_new,auth.uid(),now())
 ON CONFLICT(route_id) DO UPDATE SET value=excluded.value,changed_by=excluded.changed_by,changed_at=excluded.changed_at;
 INSERT INTO public.pcd_route_complement_audit(route_id,previous_value,new_value,changed_by)
 VALUES(p_route_id,v_old,v_new,auth.uid());
 RETURN jsonb_build_object('ok',true,'route_id',p_route_id,'complement',v_new);
END; $function$;

CREATE OR REPLACE FUNCTION public.pcd_v5_assign(p_route_id bigint, p_driver_id bigint, p_confirm_second boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.pcd_routes%rowtype;d public.pcd_drivers%rowtype;v_day text;v_count bigint;v_before jsonb;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 perform pg_catalog.pg_advisory_xact_lock(581221);
 select * into r from public.pcd_routes where id=p_route_id for update;
 if not found or not r.is_active then raise exception 'Rota inexistente ou inativa'; end if;
 if r.driver_id=p_driver_id then return jsonb_build_object('ok',true,'unchanged',true); end if;
 select * into d from public.pcd_drivers where id=p_driver_id for update;
 if not found or d.base_status='INATIVO' then raise exception 'Motorista não disponível para escala'; end if;
 if upper(btrim(coalesce(d.profile,'')))<>upper(btrim(coalesce(r.vehicle_profile,''))) then raise exception 'Perfil do motorista diferente do perfil solicitado na rota'; end if;
 select status into v_day from public.pcd_driver_days where driver_id=p_driver_id and service_date=r.loading_on;
 select count(*) into v_count from public.pcd_routes where driver_id=p_driver_id and loading_on=r.loading_on and is_active and id<>r.id;
 if v_count=0 and v_day is distinct from 'DISPONIVEL' then raise exception 'Motorista não está DISPONÍVEL nesta data'; end if;
 if v_count>0 and not p_confirm_second then
   return jsonb_build_object('requires_confirmation',true,'existing_routes',v_count,'message','Motorista já tem rota(s) nesta data. Confirme a escala adicional.');
 end if;
 v_before=jsonb_build_object('driver_id',r.driver_id,'driver_name',r.driver_name,'plate',r.plate);
 update public.pcd_routes set driver_id=d.id,driver_name=d.name,plate=d.plate,updated_at=clock_timestamp() where id=r.id;
 insert into public.pcd_driver_days(driver_id,service_date,status,changed_by)
 values(d.id,r.loading_on,'PROGRAMADO',auth.uid())
 on conflict(driver_id,service_date) do update set status='PROGRAMADO',changed_by=excluded.changed_by,updated_at=now();
 if r.driver_id is not null and r.driver_id<>d.id and not exists(select 1 from public.pcd_routes where driver_id=r.driver_id and loading_on=r.loading_on and is_active) then
  update public.pcd_driver_days set status='DISPONIVEL',changed_by=auth.uid(),updated_at=now() where driver_id=r.driver_id and service_date=r.loading_on;
 end if;
 insert into public.pcd_v5_audit(route_id,driver_id,actor,action,before_data,after_data)
 values(r.id,d.id,auth.uid(),'ESCALA',v_before,jsonb_build_object('driver_id',d.id,'driver_name',d.name,'plate',d.plate,'extra_route',v_count>0));
 return jsonb_build_object('ok',true,'additional_route',v_count>0);
end;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v5_routes(p_search text DEFAULT ''::text, p_date date DEFAULT NULL::date, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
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
 where innova_mf_private.core_branch_can_read(r.branch_code) and (p_date is null or r.loading_on=p_date)
 and (nullif(btrim(p_search),'') is null or r.plan_number ilike '%'||p_search||'%' or coalesce(r.city,'') ilike '%'||p_search||'%' or coalesce(r.driver_name,'') ilike '%'||p_search||'%' or coalesce(r.plate,'') ilike '%'||p_search||'%');
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_rows from (
 select r.id,r.plan_number,r.complement,r.transport,r.destination,r.city,r.neighborhood,r.vehicle_profile,r.gross_weight,r.delivery_count,
 r.invoiced_on,r.operation_type,r.merchandise_value,r.loading_on,r.loading_time,r.driver_name,r.plate,r.driver_id,
 r.route_status,r.gm_status,r.sac_notes,r.is_active,r.duplicate_kind,r.parent_route_id,r.updated_at
 from public.pcd_routes r
 where innova_mf_private.core_branch_can_read(r.branch_code) and (p_date is null or r.loading_on=p_date)
 and (nullif(btrim(p_search),'') is null or r.plan_number ilike '%'||p_search||'%' or coalesce(r.city,'') ilike '%'||p_search||'%' or coalesce(r.driver_name,'') ilike '%'||p_search||'%' or coalesce(r.plate,'') ilike '%'||p_search||'%')
 order by r.loading_on desc nulls last,r.id desc limit p_limit offset p_offset) x;
 return jsonb_build_object('total',v_count,'rows',v_rows);
end;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v5_sac(p_route_id bigint, p_status text, p_gm text, p_notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.pcd_routes%rowtype;v_before jsonb;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 if p_status not in ('EMPLACAR','PROGRAMADO','EM ROTA','CONCLUÍDO','NÃO EMBARCOU') then raise exception 'Status de rota inválido'; end if;
 if p_gm is not null and p_gm not in ('ROTA ATRIBUIDA','ENTREGANDO','FINALIZAÇÃO','GM OK','NÃO USOU GM') then raise exception 'Status GreenMile inválido'; end if;
 if length(coalesce(p_notes,''))>4000 then raise exception 'Observação muito longa'; end if;
 if p_status='NÃO EMBARCOU' and nullif(btrim(coalesce(p_notes,'')),'') is null then raise exception 'Justifique NÃO EMBARCOU'; end if;
 if p_gm='NÃO USOU GM' and nullif(btrim(coalesce(p_notes,'')),'') is null then raise exception 'Descreva a orientação para NÃO USOU GM'; end if;
 select * into r from public.pcd_routes where id=p_route_id for update;
 if not found or not r.is_active then raise exception 'Rota não encontrada ou inativa'; end if;
 if p_status in ('PROGRAMADO','EM ROTA','CONCLUÍDO') and r.driver_id is null then raise exception 'Escalone um motorista antes de liberar o SAC'; end if;
 if p_status='EMPLACAR' and r.driver_id is not null then raise exception 'Para EMPLACAR, retire a escala pela programação'; end if;
 v_before=jsonb_build_object('status',r.route_status,'gm',r.gm_status,'notes',r.sac_notes);
 update public.pcd_routes set route_status=p_status,gm_status=p_gm,sac_notes=nullif(btrim(p_notes),''),updated_at=clock_timestamp() where id=p_route_id;
 insert into public.pcd_v5_audit(route_id,actor,action,before_data,after_data)
 values(p_route_id,auth.uid(),'SAC',v_before,jsonb_build_object('status',p_status,'gm',p_gm,'notes',p_notes));
 return jsonb_build_object('ok',true);
end;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v8_assign(p_route_id bigint, p_driver_id bigint, p_confirm_second boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.pcd_routes%rowtype;d public.pcd_drivers%rowtype;v_day text;v_count bigint;v_before jsonb;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 perform pg_catalog.pg_advisory_xact_lock(581221);
 select * into r from public.pcd_routes where id=p_route_id for update;
 if not found or not r.is_active then raise exception 'Rota inexistente ou inativa'; end if;
 if r.driver_id=p_driver_id then return jsonb_build_object('ok',true,'unchanged',true); end if;
 select * into d from public.pcd_drivers where id=p_driver_id for update;
 if not found or d.base_status='INATIVO' then raise exception 'Motorista não disponível para escala'; end if;
 if upper(btrim(coalesce(d.profile,''))) not in ('FIORINO','VAN','VUC','MEDIO') then raise exception 'Perfil de motorista não reconhecido'; end if;
 if upper(btrim(coalesce(r.vehicle_profile,''))) not in ('FIORINO','VAN','VUC','MEDIO') then raise exception 'Perfil de rota não reconhecido'; end if;
 select status into v_day from public.pcd_driver_days where driver_id=p_driver_id and service_date=r.route_date;
 select count(*) into v_count from public.pcd_routes where driver_id=p_driver_id and route_date=r.route_date and is_active and id<>r.id;
 if v_count=0 and v_day is distinct from 'DISPONIVEL' and not p_confirm_second then return jsonb_build_object('requires_confirmation',true,'existing_routes',0,'message','Motorista indisponível ou sem disponibilidade informada. Confirme a negociação.'); end if;
 if r.route_status='NÃO EMBARCOU' then raise exception 'Rota NÃO EMBARCOU: reabra a programação antes de escalar'; end if;
 if v_count>0 and not p_confirm_second then
   return jsonb_build_object('requires_confirmation',true,'existing_routes',v_count,'message','Motorista já tem rota(s) nesta data. Confirme a escala adicional.');
 end if;
 v_before=jsonb_build_object('driver_id',r.driver_id,'driver_name',r.driver_name,'plate',r.plate);
 update public.pcd_routes set driver_id=d.id,driver_name=d.name,plate=d.plate,route_status='PROGRAMADO',updated_at=clock_timestamp() where id=r.id;
 insert into public.pcd_driver_days(driver_id,service_date,status,changed_by)
 values(d.id,r.route_date,'PROGRAMADO',auth.uid())
 on conflict(driver_id,service_date) do update set status='PROGRAMADO',changed_by=excluded.changed_by,updated_at=now();
 if r.driver_id is not null and r.driver_id<>d.id and not exists(select 1 from public.pcd_routes where driver_id=r.driver_id and route_date=r.route_date and is_active) then
  update public.pcd_driver_days set status='DISPONIVEL',changed_by=auth.uid(),updated_at=now() where driver_id=r.driver_id and service_date=r.route_date;
 end if;
 insert into public.pcd_v5_audit(route_id,driver_id,actor,action,before_data,after_data)
 values(r.id,d.id,auth.uid(),'ESCALA',v_before,jsonb_build_object('driver_id',d.id,'driver_name',d.name,'plate',d.plate,'extra_route',v_count>0,'prior_day_status',v_day,'profile',d.profile));
 return jsonb_build_object('ok',true,'additional_route',v_count>0);
end;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v8_plan_invoices(p_plan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.customer_name,t.invoice_number),'[]'::jsonb) into a from
 (select id,invoice_number,invoiced_on,customer_code,customer_name,plan_number,city,gross_weight,invoice_value,occurrence_flag,occurrence_notes from public.pcd_v8_invoices where plan_number=p_plan and innova_mf_private.core_branch_can_read(branch_code)) t;
 return a;
end;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v8_sac(p_route_id bigint, p_status text, p_gm text, p_notes text, p_route_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.pcd_routes%rowtype; v_other int; v_day text;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 if p_route_date is null then raise exception 'Data da rota obrigatória'; end if;
 perform pg_catalog.pg_advisory_xact_lock(581221);
 select * into r from public.pcd_routes where id=p_route_id for update;
 if not found or not r.is_active then raise exception 'Rota não encontrada ou inativa'; end if;
 perform public.pcd_v5_sac(p_route_id,p_status,p_gm,p_notes);
 if r.route_date is distinct from p_route_date then raise exception 'Use a ação Reprogramar data com justificativa obrigatória'; end if;
 if false then
  if r.driver_id is not null then
   select status into v_day from public.pcd_driver_days where driver_id=r.driver_id and service_date=p_route_date;
   select count(*) into v_other from public.pcd_routes where driver_id=r.driver_id and route_date=p_route_date and is_active and id<>r.id;
   -- Se o motorista estiver explicitamente indisponível no novo dia, exija revisão manual.
   if v_day='INDISPONIVEL' then raise exception 'Motorista indisponível na nova data. Revise a escala antes de remarcar'; end if;
  end if;
  update public.pcd_routes set route_date=p_route_date,updated_at=clock_timestamp() where id=r.id;
  if r.driver_id is not null then
   insert into public.pcd_driver_days(driver_id,service_date,status,changed_by)
   values(r.driver_id,p_route_date,'PROGRAMADO',auth.uid())
   on conflict(driver_id,service_date) do update set status='PROGRAMADO',changed_by=excluded.changed_by,updated_at=now();
   if not exists(select 1 from public.pcd_routes where driver_id=r.driver_id and route_date=r.route_date and is_active) then
    update public.pcd_driver_days set status='DISPONIVEL',changed_by=auth.uid(),updated_at=now()
    where driver_id=r.driver_id and service_date=r.route_date and status='PROGRAMADO';
   end if;
  end if;
  insert into public.pcd_v5_audit(route_id,driver_id,actor,action,before_data,after_data)
  values(r.id,r.driver_id,auth.uid(),'REPROGRAMACAO_DATA',jsonb_build_object('route_date',r.route_date),jsonb_build_object('route_date',p_route_date));
 end if;
 return jsonb_build_object('ok',true);
end;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v9_no_board(p_route_id bigint, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.pcd_routes%rowtype;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.pcd_allowed_users WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Não autorizado'; END IF;
 IF length(btrim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres)'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(581221);
 SELECT * INTO r FROM public.pcd_routes WHERE id=p_route_id FOR UPDATE;
 IF NOT FOUND OR NOT r.is_active THEN RAISE EXCEPTION 'Rota inexistente ou inativa'; END IF;
 IF EXISTS(SELECT 1 FROM public.pcd_route_payment_entries WHERE route_id=r.id) OR EXISTS(SELECT 1 FROM public.pcd_route_payment_state WHERE route_id=r.id) THEN RAISE EXCEPTION 'Rota com registro financeiro; revisão manual obrigatória antes de NÃO EMBARCOU'; END IF;
 UPDATE public.pcd_routes SET route_status='NÃO EMBARCOU',driver_id=null,driver_name=null,plate=null,sac_notes=btrim(p_reason),updated_at=clock_timestamp() WHERE id=r.id;
 IF r.driver_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pcd_routes WHERE driver_id=r.driver_id AND route_date=r.route_date AND is_active AND route_status<>'NÃO EMBARCOU') THEN
  UPDATE public.pcd_driver_days SET status='DISPONIVEL',changed_by=auth.uid(),updated_at=now() WHERE driver_id=r.driver_id AND service_date=r.route_date AND status='PROGRAMADO';
 END IF;
 INSERT INTO public.pcd_v5_audit(route_id,driver_id,actor,action,before_data,after_data)
 VALUES(r.id,r.driver_id,auth.uid(),'NAO_EMBARCOU',jsonb_build_object('status',r.route_status,'driver_id',r.driver_id),jsonb_build_object('status','NÃO EMBARCOU','reason',btrim(p_reason),'financial_event',false));
 RETURN jsonb_build_object('ok',true);
END;$function$;

CREATE OR REPLACE FUNCTION public.pcd_v9_reschedule(p_route_id bigint, p_new_date date, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.pcd_routes%rowtype; v_other bigint;
begin
 perform innova_mf_private.core_assert_route_write(p_route_id);
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.pcd_allowed_users WHERE user_id=auth.uid()) THEN RAISE EXCEPTION 'Não autorizado'; END IF;
 IF p_new_date IS NULL THEN RAISE EXCEPTION 'Informe a nova data'; END IF;
 IF length(btrim(coalesce(p_reason,'')))<10 OR length(p_reason)>2000 THEN RAISE EXCEPTION 'Justificativa obrigatória (10 a 2000 caracteres)'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(581221);
 SELECT * INTO r FROM public.pcd_routes WHERE id=p_route_id FOR UPDATE;
 IF NOT FOUND OR NOT r.is_active THEN RAISE EXCEPTION 'Rota inexistente ou inativa'; END IF;
 IF r.route_date=p_new_date THEN RAISE EXCEPTION 'A nova data deve ser diferente'; END IF;
 IF r.route_status IN ('CONCLUÍDO','NÃO EMBARCOU') THEN RAISE EXCEPTION 'Rota encerrada; revise o status antes de reprogramar'; END IF;
 IF r.driver_id IS NOT NULL THEN
  SELECT count(*) INTO v_other FROM public.pcd_routes WHERE driver_id=r.driver_id AND route_date=p_new_date AND is_active AND id<>r.id AND route_status<>'NÃO EMBARCOU';
  IF v_other>0 THEN RAISE EXCEPTION 'Motorista já escalado na nova data. Revise a escala antes de remarcar'; END IF;
 END IF;
 UPDATE public.pcd_routes SET route_date=p_new_date,updated_at=clock_timestamp() WHERE id=r.id;
 IF r.driver_id IS NOT NULL THEN
  INSERT INTO public.pcd_driver_days(driver_id,service_date,status,changed_by) VALUES(r.driver_id,p_new_date,'PROGRAMADO',auth.uid())
  ON CONFLICT(driver_id,service_date) DO UPDATE SET status='PROGRAMADO',changed_by=excluded.changed_by,updated_at=now();
  IF NOT EXISTS(SELECT 1 FROM public.pcd_routes WHERE driver_id=r.driver_id AND route_date=r.route_date AND is_active AND route_status<>'NÃO EMBARCOU') THEN
   UPDATE public.pcd_driver_days SET status='DISPONIVEL',changed_by=auth.uid(),updated_at=now() WHERE driver_id=r.driver_id AND service_date=r.route_date AND status='PROGRAMADO';
  END IF;
 END IF;
 INSERT INTO public.pcd_v5_audit(route_id,driver_id,actor,action,before_data,after_data)
 VALUES(r.id,r.driver_id,auth.uid(),'REPROGRAMACAO_DATA',jsonb_build_object('route_date',r.route_date,'status',r.route_status),jsonb_build_object('route_date',p_new_date,'reason',btrim(p_reason),'financial_event',false));
 RETURN jsonb_build_object('ok',true,'route_id',r.id,'old_date',r.route_date,'new_date',p_new_date);
END;$function$;
