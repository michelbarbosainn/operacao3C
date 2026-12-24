-- Multi-Filial Core: identity and scope for shared programming/SAC; source management.
insert into public.innova_mf_access(user_id,role,branch_code,active)
select u.user_id,'OPERACAO','SUMARE',true from public.pcd_allowed_users u
where not exists(select 1 from public.innova_mf_access a where a.user_id=u.user_id)
on conflict(user_id) do nothing;
create function innova_mf_private.core_context()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text;v_branch text;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado' using errcode='42501';end if;
 select role,branch_code into v_role,v_branch from public.innova_mf_access where user_id=auth.uid() and active;
 if v_role is null then raise exception 'Usuário sem vínculo de filial ativo' using errcode='42501';end if;
 return jsonb_build_object('role',v_role,'branch_code',v_branch,'can_select_branch',v_role in ('ADMIN','GESTAO'),
 'branches',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name,'uf',uf) order by name) from public.innova_mf_branches where active and (v_role in ('ADMIN','GESTAO') or code=v_branch)),'[]'::jsonb));
end $$;
CREATE FUNCTION innova_mf_private.core_routes(p_search text,p_date date,p_limit integer,p_offset integer,p_branch text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count bigint;v_rows jsonb;v_role text;v_branch text;v_scope text;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) then raise exception 'Não autorizado'; end if;
 select role,branch_code into v_role,v_branch from public.innova_mf_access where user_id=auth.uid() and active;
 if v_role is null then raise exception 'Usuário sem vínculo de filial ativo' using errcode='42501';end if;
 if v_role in ('ADMIN','GESTAO') then
  v_scope:=nullif(btrim(p_branch),'');
  if v_scope is not null and not exists(select 1 from public.innova_mf_branches where code=v_scope and active) then raise exception 'Filial inválida';end if;
 else
  if nullif(btrim(p_branch),'') is not null and p_branch is distinct from v_branch then raise exception 'Acesso restrito à filial do usuário' using errcode='42501';end if;
  v_scope:=v_branch;
 end if;
 if p_limit<1 or p_limit>100 or p_offset<0 then raise exception 'Paginação inválida'; end if;
 select count(*) into v_count from public.pcd_routes r
 where (v_scope is null or r.branch_code=v_scope) and (p_date is null or r.route_date=p_date)
 and (nullif(btrim(p_search),'') is null or r.plan_number ilike '%'||p_search||'%' or coalesce(r.city,'') ilike '%'||p_search||'%' or coalesce(r.driver_name,'') ilike '%'||p_search||'%' or coalesce(r.plate,'') ilike '%'||p_search||'%');
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into v_rows from (
 select r.id,r.plan_number,r.complement,r.transport,r.destination,r.city,r.neighborhood,r.vehicle_profile,r.gross_weight,r.delivery_count,
 r.invoiced_on,r.operation_type,r.merchandise_value,r.loading_on,r.request_date,r.route_date,r.loading_time,r.driver_name,r.plate,r.driver_id,
 r.branch_code,r.route_status,r.gm_status,r.sac_notes,r.is_active,r.duplicate_kind,r.parent_route_id,r.updated_at
 from public.pcd_routes r
 where (v_scope is null or r.branch_code=v_scope) and (p_date is null or r.route_date=p_date)
 and (nullif(btrim(p_search),'') is null or r.plan_number ilike '%'||p_search||'%' or coalesce(r.city,'') ilike '%'||p_search||'%' or coalesce(r.driver_name,'') ilike '%'||p_search||'%' or coalesce(r.plate,'') ilike '%'||p_search||'%')
 order by r.route_date desc nulls last,r.id desc limit p_limit offset p_offset) x;
 return jsonb_build_object('total',v_count,'rows',v_rows);
end;$function$
;
create or replace function public.pcd_v8_routes(p_search text default '',p_date date default null,p_limit integer default 100,p_offset integer default 0)
returns jsonb language sql security invoker set search_path='' as $$ select innova_mf_private.core_routes(p_search,p_date,p_limit,p_offset,null) $$;
create function public.pcd_core_routes(p_search text default '',p_date date default null,p_limit integer default 100,p_offset integer default 0,p_branch text default null)
returns jsonb language sql security invoker set search_path='' as $$ select innova_mf_private.core_routes(p_search,p_date,p_limit,p_offset,p_branch) $$;
create function public.pcd_core_context() returns jsonb language sql stable security invoker set search_path='' as $$ select innova_mf_private.core_context() $$;
create function innova_mf_private.core_sources_catalog()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) or not exists(select 1 from public.innova_mf_access where user_id=auth.uid() and active and role='ADMIN') then raise exception 'Origens restritas à administração' using errcode='42501';end if;
 return jsonb_build_object('branches',(select jsonb_agg(jsonb_build_object('code',code,'name',name,'uf',uf) order by name) from public.innova_mf_branches where active),
 'sources',coalesce((select jsonb_agg(jsonb_build_object('source_code',s.source_code,'branch_code',s.branch_code,'channel',s.channel,'sender_email',s.sender_email,'enabled',s.enabled,'route_batches',(select count(*) from public.pcd_import_batches b where b.source_code=s.source_code),'invoice_batches',(select count(*) from public.pcd_v8_invoice_batches b where b.source_code=s.source_code)) order by s.branch_code,s.sender_email nulls first) from innova_mf_private.core_import_sources s),'[]'::jsonb));
end $$;
create function innova_mf_private.core_save_source(p_sender text,p_branch text,p_enabled boolean)
returns text language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(p_sender));v_existing innova_mf_private.core_import_sources%rowtype;v_code text;
begin
 if auth.uid() is null or not exists(select 1 from public.pcd_allowed_users where user_id=auth.uid()) or not exists(select 1 from public.innova_mf_access where user_id=auth.uid() and active and role='ADMIN') then raise exception 'Origens restritas à administração' using errcode='42501';end if;
 if v_email is null or length(v_email)>254 or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' or p_enabled is null then raise exception 'Informe um endereço de e-mail válido';end if;
 if not exists(select 1 from public.innova_mf_branches where code=p_branch and active) then raise exception 'Filial inválida';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('PCD_CORE_SENDER:'||v_email,0));
 select * into v_existing from innova_mf_private.core_import_sources where sender_email=v_email for update;
 if found then
  if v_existing.branch_code is distinct from p_branch then raise exception 'Remetente já vinculado à outra filial. Revisão administrativa necessária';end if;
  if v_existing.enabled is distinct from p_enabled then
   update innova_mf_private.core_import_sources set enabled=p_enabled where source_code=v_existing.source_code;
   insert into public.pcd_v5_audit(actor,action,before_data,after_data) values(auth.uid(),'ORIGEM_IMPORTACAO_STATUS',jsonb_build_object('source_code',v_existing.source_code,'enabled',v_existing.enabled),jsonb_build_object('source_code',v_existing.source_code,'branch_code',p_branch,'enabled',p_enabled));
  end if;
  return v_existing.source_code;
 end if;
 v_code:='GMAIL_'||upper(substr(encode(pg_catalog.sha256(pg_catalog.convert_to(v_email,'UTF8')),'hex'),1,24));
 insert into innova_mf_private.core_import_sources(source_code,branch_code,channel,sender_email,enabled) values(v_code,p_branch,'GMAIL',v_email,p_enabled);
 insert into public.pcd_v5_audit(actor,action,after_data) values(auth.uid(),'ORIGEM_IMPORTACAO_CADASTRO',jsonb_build_object('source_code',v_code,'branch_code',p_branch,'sender_email',v_email,'enabled',p_enabled));
 return v_code;
end $$;
create function public.pcd_core_sources_catalog() returns jsonb language sql stable security invoker set search_path='' as $$ select innova_mf_private.core_sources_catalog() $$;
create function public.pcd_core_save_source(p_sender text,p_branch text,p_enabled boolean default true) returns text language sql security invoker set search_path='' as $$ select innova_mf_private.core_save_source(p_sender,p_branch,p_enabled) $$;
revoke all on function innova_mf_private.core_context(),innova_mf_private.core_routes(text,date,integer,integer,text),innova_mf_private.core_sources_catalog(),innova_mf_private.core_save_source(text,text,boolean),public.pcd_core_context(),public.pcd_core_routes(text,date,integer,integer,text),public.pcd_v8_routes(text,date,integer,integer),public.pcd_core_sources_catalog(),public.pcd_core_save_source(text,text,boolean) from public,anon,authenticated;
grant execute on function innova_mf_private.core_context(),innova_mf_private.core_routes(text,date,integer,integer,text),innova_mf_private.core_sources_catalog(),innova_mf_private.core_save_source(text,text,boolean),public.pcd_core_context(),public.pcd_core_routes(text,date,integer,integer,text),public.pcd_v8_routes(text,date,integer,integer),public.pcd_core_sources_catalog(),public.pcd_core_save_source(text,text,boolean) to authenticated;
