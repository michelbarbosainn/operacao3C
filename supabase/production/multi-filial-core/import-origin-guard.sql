-- Multi-Filial Core: authoritative branch on import batches and invoice rows.
-- Existing Sumaré imports continue using the same RPCs and their fixed defaults.
create table innova_mf_private.core_import_sources(
 source_code text primary key,
 branch_code text not null references public.innova_mf_branches(code),
 channel text not null check(channel in ('LEGACY_SUMARE','GMAIL')),
 sender_email text,
 enabled boolean not null default true,
 unique(source_code,branch_code),
 check ((channel='GMAIL' and sender_email is not null and sender_email=lower(btrim(sender_email))) or (channel='LEGACY_SUMARE' and sender_email is null and branch_code='SUMARE'))
);
create unique index core_import_sender_unique on innova_mf_private.core_import_sources(sender_email) where sender_email is not null;
alter table innova_mf_private.core_import_sources enable row level security;
revoke all on table innova_mf_private.core_import_sources from public,anon,authenticated;
insert into innova_mf_private.core_import_sources(source_code,branch_code,channel,sender_email,enabled)
values ('SUMARE_EXISTING','SUMARE','LEGACY_SUMARE',null,true),
       ('LONDRINA_TATIANA','LONDRINA','GMAIL','tatianaknapp@3coracoes.com.br',true);
-- The source entry is active as an approved mapping only; the paused Gmail worker stays paused.
alter table public.pcd_import_batches
 add column branch_code text not null default 'SUMARE',
 add column source_code text not null default 'SUMARE_EXISTING',
 add constraint pcd_route_batch_branch_unique unique(id,branch_code),
 add constraint pcd_route_batch_source_branch_fk foreign key(source_code,branch_code)
 references innova_mf_private.core_import_sources(source_code,branch_code);
alter table public.pcd_v8_invoice_batches
 add column branch_code text not null default 'SUMARE',
 add column source_code text not null default 'SUMARE_EXISTING',
 add constraint pcd_invoice_batch_branch_unique unique(id,branch_code),
 add constraint pcd_invoice_batch_source_branch_fk foreign key(source_code,branch_code)
 references innova_mf_private.core_import_sources(source_code,branch_code);
alter table public.pcd_v8_invoices
 add column branch_code text not null default 'SUMARE' references public.innova_mf_branches(code),
 add constraint pcd_invoice_batch_branch_fk foreign key(import_batch_id,branch_code)
 references public.pcd_v8_invoice_batches(id,branch_code);
alter table public.pcd_routes add constraint pcd_route_batch_branch_fk foreign key(import_batch_id,branch_code)
 references public.pcd_import_batches(id,branch_code);
create index pcd_invoice_branch_plan_idx on public.pcd_v8_invoices(branch_code,plan_number);
-- Prevent cross-branch OF collisions, including the archived Londrina evidence.
-- Notes can arrive before the route; unknown plans are allowed, but known cross-branch plans are rejected.
create function innova_mf_private.core_guard_import_branch()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_parent_branch text;v_plan text;
begin
 v_plan:=btrim(new.plan_number);
 if new.branch_code is null then raise exception 'Filial da importação obrigatória'; end if;
 if tg_op='UPDATE' then
  if old.branch_code is distinct from new.branch_code then raise exception 'Filial de registro existente não pode ser alterada pela importação';end if;
 end if;
 -- Serialize validation of the same OF between route/invoice import flows.
 if nullif(v_plan,'') is not null then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('PCD_CORE_PLAN:'||v_plan,0));
  if exists(select 1 from public.pcd_routes r where r.plan_number=v_plan and r.branch_code<>new.branch_code)
     or exists(select 1 from public.pcd_v8_invoices i where i.plan_number=v_plan and i.branch_code<>new.branch_code)
     or exists(select 1 from public.innova_mf_routes m where m.order_number=v_plan and m.branch_code<>new.branch_code) then
   raise exception 'Plano % pertence a outra filial. Importação bloqueada para conferência.',v_plan;
  end if;
 end if;
 if tg_table_name='pcd_routes' then
  if new.parent_route_id is not null then
   select branch_code into v_parent_branch from public.pcd_routes where id=new.parent_route_id;
   if v_parent_branch is distinct from new.branch_code then raise exception 'Reprogramação deve permanecer na filial da rota original';end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_guard_import_branch() from public,anon,authenticated;
create trigger core_route_import_branch_guard before insert or update of branch_code,plan_number,parent_route_id on public.pcd_routes for each row execute function innova_mf_private.core_guard_import_branch();
create trigger core_invoice_import_branch_guard before insert or update of branch_code,plan_number on public.pcd_v8_invoices for each row execute function innova_mf_private.core_guard_import_branch();
-- Enforce that only enabled sources may create a batch; do not relabel imported history.
create function innova_mf_private.core_guard_batch_source()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.branch_code is distinct from new.branch_code or old.source_code is distinct from new.source_code then raise exception 'Origem do lote de importação é imutável';end if;
 end if;
 if not exists(select 1 from innova_mf_private.core_import_sources s where s.source_code=new.source_code and s.branch_code=new.branch_code and s.enabled) then
  raise exception 'Origem de importação não autorizada para esta filial';
 end if;
 return new;
end $$;
revoke all on function innova_mf_private.core_guard_batch_source() from public,anon,authenticated;
create trigger core_route_batch_source_guard before insert or update of branch_code,source_code on public.pcd_import_batches for each row execute function innova_mf_private.core_guard_batch_source();
create trigger core_invoice_batch_source_guard before insert or update of branch_code,source_code on public.pcd_v8_invoice_batches for each row execute function innova_mf_private.core_guard_batch_source();
