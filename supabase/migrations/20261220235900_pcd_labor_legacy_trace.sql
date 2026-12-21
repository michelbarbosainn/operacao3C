begin;
alter table public.pcd_labor_entries
 add column if not exists legacy_source_key text,
 add column if not exists legacy_closed boolean not null default false;
create unique index if not exists pcd_labor_entries_legacy_source_key_uidx
 on public.pcd_labor_entries(legacy_source_key) where legacy_source_key is not null;
commit;
