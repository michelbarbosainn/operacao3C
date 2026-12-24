-- Rascunho auditável de negociação; não lança contas a pagar nem altera as rotas.
create table innova_mf_private.core_londrina_negotiations (
 message_id text not null,
 plan_number text not null,
 revision integer not null check(revision>0),
 freight numeric(12,2) not null check(freight>=0 and freight<=1000000),
 complement numeric(12,2) not null check(complement>=0 and complement<=1000000),
 reason text not null check(length(reason)<=500 and (complement=0 or length(btrim(reason))>0)),
 toll_ibge text check(toll_ibge ~ '^41[0-9]{5}$'),
 toll_snapshot numeric(12,2) check(toll_snapshot>=0),
 revenue_snapshot numeric(12,2) check(revenue_snapshot>0),
 tariff_version text,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 primary key(message_id,plan_number,revision),
 foreign key(message_id,plan_number) references innova_mf_private.core_verified_mail_routes(message_id,plan_number)
);
alter table innova_mf_private.core_londrina_negotiations enable row level security;
revoke all on innova_mf_private.core_londrina_negotiations from public,anon,authenticated;
create function innova_mf_private.core_londrina_negotiation(
 p_plan text,p_loading_date date,p_save boolean default false,p_expected_revision integer default 0,
 p_freight numeric default null,p_complement numeric default null,p_reason text default '',p_toll_ibge text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_route innova_mf_private.core_verified_mail_routes%rowtype;
 v_draft innova_mf_private.core_londrina_negotiations%rowtype;
 v_count integer; v_tariffs jsonb; v_tariff jsonb; v_revenue numeric; v_toll numeric;
 v_city text; v_cities jsonb; v_ibge text; v_direct numeric;
begin
 if not public.pcd_oc_is_admin() or not exists(
  select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id
  where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')
 ) then raise exception 'Acesso financeiro restrito' using errcode='42501'; end if;
 if p_plan is null or p_plan !~ '^[0-9]{1,24}$' or p_loading_date is null or p_save is null then raise exception 'Plano ou data inválida';end if;
 if exists(select 1 from public.innova_mf_branches where code='LONDRINA' and operational_enabled) then raise exception 'Rascunho disponível apenas durante a preparação da filial';end if;
 select count(*) into v_count from innova_mf_private.core_verified_mail_routes where branch_code='LONDRINA' and source_kind='PROGRAMMING' and plan_number=p_plan and loading_date=p_loading_date;
 if v_count<>1 then raise exception 'Plano não localizado ou duplicado; revisar importação';end if;
 select * into strict v_route from innova_mf_private.core_verified_mail_routes where branch_code='LONDRINA' and source_kind='PROGRAMMING' and plan_number=p_plan and loading_date=p_loading_date;
 if p_save then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('innova_londrina_negotiation:'||p_plan||':'||p_loading_date::text,0));
 end if;
 select * into v_draft from innova_mf_private.core_londrina_negotiations where message_id=v_route.message_id and plan_number=p_plan order by revision desc limit 1;
 v_tariffs:=public.pcd_core_londrina_tariff_preview(p_plan);
 select count(*) into v_count from jsonb_array_elements(v_tariffs->'rows') t where t->>'loading_date'=p_loading_date::text and t->>'status'='PREVIA_CALCULADA';
 if v_count=1 and v_tariffs->>'financial_posting'='false' then
  select t into v_tariff from jsonb_array_elements(v_tariffs->'rows') t where t->>'loading_date'=p_loading_date::text and t->>'status'='PREVIA_CALCULADA';
  v_revenue:=(v_tariff->>'tariff_reference')::numeric;
 end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.city,q.ibge),'[]'::jsonb) into v_cities from (
  select d.destination_ibge ibge,min(d.destination_city) city,
   case when count(distinct t.id)=1 then min(t.amount) else null end toll
  from innova_mf_private.core_verified_mail_documents d
  left join public.pcd_billing_tolls t on t.branch_code='LONDRINA' and t.destination_ibge=d.destination_ibge
  where d.message_id=v_route.message_id and d.plan_number=p_plan and d.branch_code='LONDRINA' and d.destination_uf='PR' and d.destination_ibge ~ '^41[0-9]{5}$'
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
  insert into innova_mf_private.core_londrina_negotiations(message_id,plan_number,revision,freight,complement,reason,toll_ibge,toll_snapshot,revenue_snapshot,tariff_version,created_by)
  values(v_route.message_id,p_plan,coalesce(v_draft.revision,0)+1,p_freight,p_complement,btrim(coalesce(p_reason,'')),v_ibge,v_toll,v_revenue,v_tariffs->>'version',auth.uid()) returning * into v_draft;
 end if;
 if v_draft.revision is not null and v_toll is not null then v_direct:=v_draft.freight+v_draft.complement+v_toll;end if;
 return jsonb_build_object('plan',p_plan,'loading_date',p_loading_date,'revision',coalesce(v_draft.revision,0),'freight',v_draft.freight,'complement',v_draft.complement,'reason',v_draft.reason,'cities',v_cities,'toll_ibge',v_ibge,'toll_city',v_city,'toll',v_toll,'revenue',v_revenue,'tariff_version',v_tariffs->>'version','direct_cost',v_direct,'direct_contribution',case when v_revenue is not null and v_direct is not null then v_revenue-v_direct end,'direct_margin_pct',case when v_revenue>0 and v_direct is not null then round((v_revenue-v_direct)/v_revenue*100,2) end,'financial_posting',false,'provisional',true);
end $$;
revoke all on function innova_mf_private.core_londrina_negotiation(text,date,boolean,integer,numeric,numeric,text,text) from public,anon,authenticated;
grant execute on function innova_mf_private.core_londrina_negotiation(text,date,boolean,integer,numeric,numeric,text,text) to authenticated;
create function public.pcd_core_londrina_negotiation(
 p_plan text,p_loading_date date,p_save boolean default false,p_expected_revision integer default 0,
 p_freight numeric default null,p_complement numeric default null,p_reason text default '',p_toll_ibge text default null
) returns jsonb language sql security invoker set search_path='' as $$
 select innova_mf_private.core_londrina_negotiation(p_plan,p_loading_date,p_save,p_expected_revision,p_freight,p_complement,p_reason,p_toll_ibge)
$$;
revoke all on function public.pcd_core_londrina_negotiation(text,date,boolean,integer,numeric,numeric,text,text) from public,anon,authenticated;
grant execute on function public.pcd_core_londrina_negotiation(text,date,boolean,integer,numeric,numeric,text,text) to authenticated;
