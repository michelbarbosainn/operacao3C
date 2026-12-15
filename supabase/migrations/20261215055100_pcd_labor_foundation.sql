begin;
create table public.pcd_labor_people (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name))>0),
 default_rate numeric(12,2) not null default 150 check(default_rate>0),
 pix text, active boolean not null default true
);
create table public.pcd_labor_entries (
 id uuid primary key default gen_random_uuid(),
 person_id uuid not null references public.pcd_labor_people(id),
 service_date date not null, branch text not null check(length(trim(branch))>0),
 activity text not null check(length(trim(activity))>0),
 description text, reference text, units numeric(8,2) not null check(units>0),
 rate numeric(12,2) not null default 150 check(rate>0),
 amount numeric(14,2) generated always as (round(units*rate,2)) stored,
 due_date date, created_at timestamptz not null default now(),
 unique(person_id,service_date,branch,activity)
);
alter table public.pcd_labor_people enable row level security;
alter table public.pcd_labor_entries enable row level security;
revoke all on public.pcd_labor_people,public.pcd_labor_entries from public,anon,authenticated;
grant select,insert,update on public.pcd_labor_people,public.pcd_labor_entries to authenticated;
create policy labor_people_admin on public.pcd_labor_people for all to authenticated using (public.pcd_payment_is_admin()) with check (public.pcd_payment_is_admin());
create policy labor_entries_admin on public.pcd_labor_entries for all to authenticated using (public.pcd_payment_is_admin()) with check (public.pcd_payment_is_admin());
commit;
