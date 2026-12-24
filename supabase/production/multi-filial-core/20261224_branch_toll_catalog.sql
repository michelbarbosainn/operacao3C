-- Preserve the original Sumaré toll catalog and expose branch-scoped registration.
alter table public.pcd_billing_tolls add column branch_code text not null default 'SUMARE' references public.innova_mf_branches(code),
 add column destination_ibge text check(destination_ibge is null or destination_ibge ~ '^[0-9]{7}$');
create index core_billing_toll_branch_city_idx on public.pcd_billing_tolls(branch_code,upper(btrim(city)));
create unique index core_londrina_toll_ibge_unique on public.pcd_billing_tolls(branch_code,destination_ibge) where branch_code='LONDRINA';
alter table public.pcd_billing_tolls add constraint core_toll_londrina_ibge_check check(branch_code<>'LONDRINA' or (destination_ibge is not null and left(destination_ibge,2)='41'));
-- Legacy direct SELECT stays Sumaré-only until the shared UI explicitly uses the branch API.
alter policy pcd_billing_admin_read on public.pcd_billing_tolls using (branch_code='SUMARE' and public.pcd_payment_is_admin());
revoke insert,update,delete,truncate,references,trigger on public.pcd_billing_tolls from anon,authenticated;
revoke select on public.pcd_billing_tolls from anon;

create or replace function public.pcd_billing_register_toll(p_city text,p_amount numeric)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_city text;v_id bigint;
begin
 if not (select public.pcd_oc_is_admin()) then raise exception 'Acesso não autorizado ao cadastro de pedágios';end if;
 v_city:=upper(trim(p_city));
 if v_city is null or length(v_city)<2 or length(v_city)>120 then raise exception 'Cidade inválida';end if;
 if p_amount is null or p_amount<0 or p_amount>100000 then raise exception 'Valor do pedágio inválido';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pcd_billing_toll:'||v_city));
 if exists(select 1 from public.pcd_billing_tolls where branch_code='SUMARE' and upper(trim(city))=v_city) then raise exception 'Já existe pedágio para %. Atualize a tela antes de cadastrar.',v_city;end if;
 insert into public.pcd_billing_tolls(city,amount,source_name,branch_code) values(v_city,p_amount,'CADASTRO_INNOVA_OC','SUMARE') returning id into v_id;
 return v_id;
end $$;

create or replace function public.pcd_core_register_toll(p_branch text,p_city text,p_ibge text,p_amount numeric)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_city text:=upper(btrim(p_city));v_id bigint;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.user_id=auth.uid() and a.active and a.role='ADMIN') then raise exception 'Cadastro de pedágios restrito à administração' using errcode='42501';end if;
 if v_city is null or length(v_city)<2 or length(v_city)>120 or p_amount is null or p_amount<0 or p_amount>100000 or round(p_amount,2)<>p_amount then raise exception 'Cidade ou valor inválido';end if;
 if p_branch='SUMARE' then
  if p_ibge is not null and p_ibge !~ '^35[0-9]{5}$' then raise exception 'Município fora de SP' using errcode='42501';end if;
  if not exists(select 1 from public.pcd_billing_city_rates c where upper(btrim(c.city))=v_city) and not exists(select 1 from innova_mf_private.core_customers c where c.branch_code='SUMARE' and upper(btrim(c.city))=v_city) then raise exception 'Município de Sumaré precisa de revisão';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pcd_billing_toll:'||v_city));
  if exists(select 1 from public.pcd_billing_tolls where branch_code='SUMARE' and upper(btrim(city))=v_city) then raise exception 'Pedágio já cadastrado para a cidade';end if;
 elsif p_branch='LONDRINA' then
  if p_ibge is null or p_ibge !~ '^41[0-9]{5}$' then raise exception 'Município fora do Paraná ou IBGE não informado' using errcode='42501';end if;
  if not exists(select 1 from innova_mf_private.core_tariff_lines t join innova_mf_private.core_tariff_versions v on v.id=t.version_id where v.active and v.branch_code=p_branch and t.municipality_code=p_ibge and t.city=v_city)
   and not exists(select 1 from innova_mf_private.core_verified_mail_documents d where d.branch_code=p_branch and d.destination_ibge=p_ibge and upper(btrim(d.destination_city))=v_city) then raise exception 'Município/IBGE não validado para Londrina';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pcd_core_toll:'||p_branch||':'||p_ibge));
  if exists(select 1 from public.pcd_billing_tolls where branch_code=p_branch and destination_ibge=p_ibge) then raise exception 'Pedágio já cadastrado para o município';end if;
 else raise exception 'Filial inválida';end if;
 insert into public.pcd_billing_tolls(city,amount,source_name,branch_code,destination_ibge) values(v_city,p_amount,'CADASTRO_INNOVA_MULTI',p_branch,p_ibge) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.pcd_core_register_toll(text,text,text,numeric) from public,anon,authenticated;
grant execute on function public.pcd_core_register_toll(text,text,text,numeric) to authenticated;

create or replace function public.pcd_core_toll_catalog(p_branch text,p_search text default '',p_limit integer default 100,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_total bigint;
begin
 if auth.uid() is null or not exists(select 1 from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.user_id=auth.uid() and a.active and a.role in ('ADMIN','GESTAO')) then raise exception 'Consulta restrita à gestão' using errcode='42501';end if;
 if p_branch not in ('SUMARE','LONDRINA') or p_branch is null or p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 then raise exception 'Parâmetros inválidos';end if;
 select count(*) into v_total from public.pcd_billing_tolls where branch_code=p_branch and (coalesce(p_search,'')='' or city ilike '%'||p_search||'%');
 select coalesce(jsonb_agg(to_jsonb(t) order by t.city,t.id),'[]'::jsonb) into v_rows from (select id,city,amount,branch_code,destination_ibge,source_name from public.pcd_billing_tolls where branch_code=p_branch and (coalesce(p_search,'')='' or city ilike '%'||p_search||'%') order by city,id limit p_limit offset p_offset)t;
 return jsonb_build_object('branch',p_branch,'total',v_total,'rows',v_rows);
end $$;
revoke all on function public.pcd_core_toll_catalog(text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.pcd_core_toll_catalog(text,text,integer,integer) to authenticated;
