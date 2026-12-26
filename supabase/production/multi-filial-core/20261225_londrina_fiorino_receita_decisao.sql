-- TMS INNOVA — 5.2.9.5
-- Regra aprovada em 25/12/2026: FIORINO dedicado com valor explicitamente zero
-- utiliza a tarifa FIORINO fracionado da mesma cidade e versão, se positiva.
-- Mantém modalidade original, dados comerciais originais, escopo de acesso e lógica de pagamentos.
-- Não atualiza nenhuma negociação existente, tarifa cadastrada ou lançamento financeiro.
BEGIN;
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('public.pcd_core_londrina_tariff_preview(text)'::regprocedure)) <> '8e515bb641c6c2d794851a05ff3ed7c5' THEN
  RAISE EXCEPTION 'Função tarifária mudou desde a revisão; interromper implantação';
 END IF;
 IF md5(pg_get_functiondef('innova_mf_private.core_londrina_negotiation(text,date,boolean,integer,numeric,numeric,text,text)'::regprocedure)) <> 'f9d753e5c5a9254fdb0fec52be9c46bc' THEN
  RAISE EXCEPTION 'Função negociação mudou desde a revisão; interromper implantação';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.pcd_core_londrina_tariff_preview(p_plan text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_version innova_mf_private.core_tariff_versions%rowtype; v_result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')) then raise exception 'Acesso restrito à gestão' using errcode='42501';end if;
 select * into v_version from innova_mf_private.core_tariff_versions where branch_code='LONDRINA' and active;
 if not found then raise exception 'Tabela vigente não cadastrada';end if;
 with plans as (
 select r.message_id,r.plan_number,r.route_name,r.loading_date,
 case when upper(r.source_profile) ~ '^3[ /X]4' then '3/4'
 when upper(r.source_profile) in ('FIORINO','VAN','TRUCK','CARRETA','BITREM','RODOTREM') then upper(r.source_profile) else null end as profile,
 count(distinct d.customer_code) as deliveries,
 case when count(distinct d.customer_code) between 1 and 2 then 'DEDICADO' when count(distinct d.customer_code)>=3 then 'FRACIONADO' else null end as mode
 from innova_mf_private.core_verified_mail_routes r join innova_mf_private.core_verified_mail_documents d on d.message_id=r.message_id and d.plan_number=r.plan_number
 where r.branch_code='LONDRINA' and (p_plan is null or r.plan_number=p_plan) and r.source_kind='PROGRAMMING'
 group by r.message_id,r.plan_number,r.route_name,r.loading_date,r.source_profile
 ), raw_city_rates as (
 select distinct p.message_id,p.plan_number,d.destination_ibge,d.destination_city,t.band original_band,
 case when t.prices->>p.profile ~ '^[0-9]+([.][0-9]+)?$' then (t.prices->>p.profile)::numeric end original_amount,
 f.band fallback_band,
 case when f.prices->>'FIORINO' ~ '^[0-9]+([.][0-9]+)?$' then (f.prices->>'FIORINO')::numeric end fallback_amount
 from plans p join innova_mf_private.core_verified_mail_documents d on d.message_id=p.message_id and d.plan_number=p.plan_number
 left join innova_mf_private.core_tariff_lines t on t.version_id=v_version.id and t.mode=p.mode and t.municipality_code=d.destination_ibge
 -- Regra comercial aprovada: preservar modalidade DEDICADO, usar FRACIONADO apenas para FIORINO explicitamente zerado.
 left join innova_mf_private.core_tariff_lines f on f.version_id=v_version.id and f.mode='FRACIONADO' and f.municipality_code=d.destination_ibge
 and p.mode='DEDICADO' and p.profile='FIORINO'
 and case when t.prices->>'FIORINO' ~ '^[0-9]+([.][0-9]+)?$' then (t.prices->>'FIORINO')::numeric=0 else false end
 ), city_rates as (
 select distinct message_id,plan_number,destination_ibge,destination_city,
 case when fallback_amount>0 and fallback_band is not null then fallback_band else original_band end band,
 case when fallback_amount>0 and fallback_band is not null then fallback_amount else nullif(original_amount,0) end amount,
 case when fallback_amount>0 and fallback_band is not null then 'FIORINO_FRACIONADO' else 'TABELA_MODALIDADE' end tariff_source
 from raw_city_rates
 ), max_band as (select message_id,plan_number,max(band) band,count(*) filter(where band is null or amount is null) missing from city_rates group by message_id,plan_number),
 priced as (
 select p.plan_number,p.route_name,p.loading_date,p.profile,p.deliveries,p.mode,b.band,b.missing,
 count(distinct c.amount) filter(where c.band=b.band) as top_amounts,
 min(c.amount) filter(where c.band=b.band) as candidate,
 count(*) filter(where c.band=b.band and c.tariff_source='FIORINO_FRACIONADO')>0 as fallback_used
 from plans p join max_band b on b.message_id=p.message_id and b.plan_number=p.plan_number join city_rates c on c.message_id=p.message_id and c.plan_number=p.plan_number
 group by p.plan_number,p.route_name,p.loading_date,p.profile,p.deliveries,p.mode,b.band,b.missing
 ) select coalesce(jsonb_agg(to_jsonb(q) order by q.plan_number),'[]'::jsonb) into v_result from (
 select plan_number,route_name,loading_date,profile,deliveries,mode,band,
 case when missing>0 or top_amounts<>1 or profile is null then null else candidate end as tariff_reference,
 case when missing>0 or profile is null then 'REVISAR_TARIFA_OU_MUNICIPIO' when top_amounts<>1 then 'REVISAR_FAIXA' else 'PREVIA_CALCULADA' end as status,
 case when missing=0 and top_amounts=1 and profile is not null and fallback_used then 'FIORINO_FRACIONADO' else 'TABELA_MODALIDADE' end as tariff_source
 from priced) q;
 return jsonb_build_object('version',v_version.version_label,'tax_treatment',v_version.tax_treatment,'provisional',v_version.provisional,'criterion','MAIOR_FAIXA_PRELIMINAR','fallback_policy','FIORINO_DEDICADO_ZERO_USA_FRACIONADO','financial_posting',false,'rows',v_result);
end $function$;
CREATE OR REPLACE FUNCTION innova_mf_private.core_londrina_negotiation(p_plan text, p_loading_date date, p_save boolean DEFAULT false, p_expected_revision integer DEFAULT 0, p_freight numeric DEFAULT NULL::numeric, p_complement numeric DEFAULT NULL::numeric, p_reason text DEFAULT ''::text, p_toll_ibge text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_route innova_mf_private.core_verified_mail_routes%rowtype;
 v_draft innova_mf_private.core_londrina_negotiations%rowtype;
 v_count integer; v_tariffs jsonb; v_tariff jsonb; v_revenue numeric; v_toll numeric;
 v_city text; v_cities jsonb; v_ibge text; v_direct numeric;v_route_id bigint;v_locked boolean;v_enabled boolean; v_group uuid; v_owner bigint; v_max_revision integer; v_group_plans jsonb;
begin
 if not public.pcd_oc_is_admin() or not exists(
  select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id
  where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')
 ) then raise exception 'Acesso financeiro restrito' using errcode='42501'; end if;
 if p_plan is null or p_plan !~ '^[0-9]{1,24}$' or p_loading_date is null or p_save is null then raise exception 'Plano ou data inválida';end if;
 select operational_enabled into v_enabled from public.innova_mf_branches where code='LONDRINA' and active;
 select count(*) into v_count from innova_mf_private.core_verified_mail_routes where branch_code='LONDRINA' and source_kind='PROGRAMMING' and plan_number=p_plan and loading_date=p_loading_date;
 if v_count<>1 then raise exception 'Plano não localizado ou duplicado; revisar importação';end if;
 select * into strict v_route from innova_mf_private.core_verified_mail_routes where branch_code='LONDRINA' and source_kind='PROGRAMMING' and plan_number=p_plan and loading_date=p_loading_date;
 select id into v_route_id from public.pcd_routes where branch_code='LONDRINA' and plan_number=p_plan and parent_route_id is null and is_active;
 if v_route_id is not null then
  if p_save then perform 1 from public.pcd_routes where id=v_route_id for update;end if;
  v_group:=innova_mf_private.core_londrina_group_id(v_route_id);
  if v_group is not null then
   select owner_route_id into v_owner from innova_mf_private.core_londrina_freight_groups where id=v_group and active;
   if v_owner is distinct from v_route_id then raise exception 'Negocie o frete no plano principal do grupo';end if;
   select jsonb_agg(r.plan_number order by r.id) into v_group_plans from innova_mf_private.core_londrina_freight_members m join public.pcd_routes r on r.id=m.route_id where m.group_id=v_group and m.active;
  end if;
 end if;
 if p_save and v_route_id is not null then
  perform 1 from public.pcd_routes where id=v_route_id for update;
  if exists(select 1 from public.pcd_route_payment_state where route_id=v_route_id) or exists(select 1 from public.pcd_finance_request_items i join public.pcd_finance_requests q on q.id=i.request_id where i.route_id=v_route_id and q.status='PENDING') then raise exception 'Negociação bloqueada: rota possui pagamento ou solicitação em aberto';end if;
 end if;
 if p_save then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('innova_londrina_negotiation:'||p_plan||':'||p_loading_date::text,0));
 end if;
 select * into v_draft from innova_mf_private.core_londrina_negotiations where message_id=v_route.message_id and plan_number=p_plan and group_id is not distinct from v_group order by revision desc limit 1;
 v_tariffs:=public.pcd_core_londrina_tariff_preview(case when v_group is null then p_plan else null end);
 select count(*) into v_count from jsonb_array_elements(v_tariffs->'rows') t where t->>'loading_date'=p_loading_date::text and t->>'status'='PREVIA_CALCULADA';
 if v_count=1 and v_tariffs->>'financial_posting'='false' then
  select t into v_tariff from jsonb_array_elements(v_tariffs->'rows') t where t->>'loading_date'=p_loading_date::text and t->>'status'='PREVIA_CALCULADA';
  v_revenue:=(v_tariff->>'tariff_reference')::numeric;
 end if;
 if v_group is not null then
  -- Exigir uma tarifa por rota original e pela data original; nunca combinar referências de outra data.
  select case when count(*)=jsonb_array_length(v_group_plans)
   and count(distinct r.id)=jsonb_array_length(v_group_plans)
   and count(*) filter(where t->>'status'='PREVIA_CALCULADA' and (t->>'tariff_reference')::numeric>0)=count(*)
   then sum((t->>'tariff_reference')::numeric) end into v_revenue
  from innova_mf_private.core_londrina_freight_members m
  join public.pcd_routes r on r.id=m.route_id
  join lateral jsonb_array_elements(v_tariffs->'rows') t on t->>'plan_number'=r.plan_number and t->>'loading_date'=r.loading_on::text
  where m.group_id=v_group and m.active;
 end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.city,q.ibge),'[]'::jsonb) into v_cities from (
  select d.destination_ibge ibge,min(d.destination_city) city,
   case when count(distinct t.id)=1 then min(t.amount) else null end toll
  from innova_mf_private.core_verified_mail_documents d
  left join public.pcd_billing_tolls t on t.branch_code='LONDRINA' and t.destination_ibge=d.destination_ibge
  where ((v_group is null and d.message_id=v_route.message_id and d.plan_number=p_plan) or (v_group is not null and exists(select 1 from innova_mf_private.core_londrina_freight_members m join public.pcd_routes r on r.id=m.route_id join innova_mf_private.core_verified_mail_routes vr on vr.plan_number=r.plan_number and vr.loading_date=r.loading_on and vr.message_id=d.message_id where m.group_id=v_group and m.active and r.plan_number=d.plan_number))) and d.branch_code='LONDRINA' and d.destination_uf='PR' and d.destination_ibge ~ '^41[0-9]{5}$'
  group by d.destination_ibge
 ) q;
 v_ibge:=case when p_save then nullif(p_toll_ibge,'') else v_draft.toll_ibge end;
 if v_ibge is null and jsonb_array_length(v_cities)=1 then v_ibge:=v_cities->0->>'ibge';end if;
 if v_ibge is not null then
  select t->>'city',(t->>'toll')::numeric into v_city,v_toll from jsonb_array_elements(v_cities) t where t->>'ibge'=v_ibge;
  if not found then raise exception 'Município não pertence às notas do plano';end if;
 end if;
 if p_save then
  if p_expected_revision is null or p_expected_revision<>coalesce(v_draft.revision,0) then raise exception 'Rascunho alterado. Atualize a consulta antes de salvar';end if;
  if p_freight is null or p_complement is null or p_freight not between 0 and 1000000 or p_complement not between 0 and 1000000 or round(p_freight,2)<>p_freight or round(p_complement,2)<>p_complement or length(coalesce(p_reason,''))>500 or (p_complement>0 and length(btrim(coalesce(p_reason,'')))=0) then raise exception 'Informe valores válidos e justifique os adicionais';end if;
  select coalesce(max(revision),0) into v_max_revision from innova_mf_private.core_londrina_negotiations where message_id=v_route.message_id and plan_number=p_plan;
  insert into innova_mf_private.core_londrina_negotiations(message_id,plan_number,revision,freight,complement,reason,toll_ibge,toll_snapshot,revenue_snapshot,tariff_version,created_by,group_id)
  values(v_route.message_id,p_plan,v_max_revision+1,p_freight,p_complement,btrim(coalesce(p_reason,'')),v_ibge,v_toll,v_revenue,v_tariffs->>'version',auth.uid(),v_group) returning * into v_draft;
 end if;
 if v_draft.revision is not null and v_draft.toll_snapshot is not null then v_direct:=v_draft.freight+v_draft.complement+v_draft.toll_snapshot;end if;
 return jsonb_build_object('plan',p_plan,'loading_date',p_loading_date,'revision',coalesce(v_draft.revision,0),'freight',v_draft.freight,'complement',v_draft.complement,'reason',v_draft.reason,'cities',v_cities,'toll_ibge',v_ibge,'toll_city',v_city,'toll',v_toll,'revenue',v_revenue,'tariff_version',v_tariffs->>'version','direct_cost',v_direct,'direct_contribution',case when v_revenue is not null and v_direct is not null then v_revenue-v_direct end,'direct_margin_pct',case when v_revenue>0 and v_direct is not null then round((v_revenue-v_direct)/v_revenue*100,2) end,'financial_posting',false,'operational',coalesce(v_enabled,false) and v_route_id is not null,'group_id',v_group,'group_plans',v_group_plans,'saved_toll',v_draft.toll_snapshot,'provisional',true);
end $function$;
COMMIT;
