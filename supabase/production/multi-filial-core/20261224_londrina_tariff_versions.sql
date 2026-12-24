-- Initial Londrina reference tariffs. Effective version replaces the whole catalog atomically.
create table innova_mf_private.core_tariff_versions (
 id bigint generated always as identity primary key,
 branch_code text not null references public.innova_mf_branches(code),
 version_label text not null,
 source_file text not null,
 source_sha256 text not null check(source_sha256 ~ '^[0-9a-f]{64}$'),
 source_row_count integer not null check(source_row_count>0),
 effective_from date not null,
 effective_to date,
 active boolean not null default false,
 tax_treatment text not null check(tax_treatment in ('FINAL_AS_PROVIDED','EXCLUDES_ICMS','INCLUDES_ICMS')),
 provisional boolean not null default true,
 created_at timestamptz not null default now(),
 unique(branch_code,version_label),
 check(effective_to is null or effective_to>=effective_from)
);
create unique index core_tariff_single_active_per_branch on innova_mf_private.core_tariff_versions(branch_code) where active;
alter table innova_mf_private.core_tariff_versions enable row level security;
revoke all on innova_mf_private.core_tariff_versions from public,anon,authenticated;
create table innova_mf_private.core_tariff_lines (
 version_id bigint not null references innova_mf_private.core_tariff_versions(id),
 city text not null,
 municipality_code text check(municipality_code is null or municipality_code ~ '^41[0-9]{5}$'),
 mode text not null check(mode in ('DEDICADO','FRACIONADO')),
 band integer not null check(band>0),
 region text not null,
 prices jsonb not null check(jsonb_typeof(prices)='object'),
 retry_pct numeric check(retry_pct>=0 and retry_pct<=1),
 return_pct numeric check(return_pct>=0 and return_pct<=1),
 pedagio text,
 source_row integer not null,
 primary key(version_id,city,mode)
);
create unique index core_tariff_territory_unique on innova_mf_private.core_tariff_lines(version_id,municipality_code,mode) where municipality_code is not null;
alter table innova_mf_private.core_tariff_lines enable row level security;
revoke all on innova_mf_private.core_tariff_lines from public,anon,authenticated;
-- A zero, null or missing tariff never creates a free trip. The highest band is a preliminary proxy;
-- if tariffs within that band differ, the preview is blocked, not silently resolved.
create or replace function public.pcd_core_londrina_tariff_preview(p_plan text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 ), city_rates as (
 select distinct p.message_id,p.plan_number,d.destination_ibge,d.destination_city,t.band,
 case when t.prices->>p.profile ~ '^[0-9]+([.][0-9]+)?$' then nullif((t.prices->>p.profile)::numeric,0) else null end as amount
 from plans p join innova_mf_private.core_verified_mail_documents d on d.message_id=p.message_id and d.plan_number=p.plan_number
 left join innova_mf_private.core_tariff_lines t on t.version_id=v_version.id and t.mode=p.mode and t.municipality_code=d.destination_ibge
 ), max_band as (select message_id,plan_number,max(band) band,count(*) filter(where band is null or amount is null) missing from city_rates group by message_id,plan_number),
 priced as (
 select p.plan_number,p.route_name,p.loading_date,p.profile,p.deliveries,p.mode,b.band,b.missing,
 count(distinct c.amount) filter(where c.band=b.band) as top_amounts,
 min(c.amount) filter(where c.band=b.band) as candidate
 from plans p join max_band b on b.message_id=p.message_id and b.plan_number=p.plan_number join city_rates c on c.message_id=p.message_id and c.plan_number=p.plan_number
 group by p.plan_number,p.route_name,p.loading_date,p.profile,p.deliveries,p.mode,b.band,b.missing
 ) select coalesce(jsonb_agg(to_jsonb(q) order by q.plan_number),'[]'::jsonb) into v_result from (
 select plan_number,route_name,loading_date,profile,deliveries,mode,band,
 case when missing>0 or top_amounts<>1 or profile is null then null else candidate end as tariff_reference,
 case when missing>0 or profile is null then 'REVISAR_TARIFA_OU_MUNICIPIO' when top_amounts<>1 then 'REVISAR_FAIXA' else 'PREVIA_CALCULADA' end as status
 from priced) q;
 return jsonb_build_object('version',v_version.version_label,'tax_treatment',v_version.tax_treatment,'provisional',v_version.provisional,'criterion','MAIOR_FAIXA_PRELIMINAR','financial_posting',false,'rows',v_result);
end $$;
revoke all on function public.pcd_core_londrina_tariff_preview(text) from public,anon,authenticated;
grant execute on function public.pcd_core_londrina_tariff_preview(text) to authenticated;
