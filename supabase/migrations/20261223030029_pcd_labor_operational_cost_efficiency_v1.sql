begin;
set local lock_timeout='5s';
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

-- Payment ledger: must precede fortnight summary and batch payment migrations.
create table public.pcd_labor_payments (
 id uuid primary key default gen_random_uuid(),
 entry_id uuid not null references public.pcd_labor_entries(id),
 request_id uuid not null,
 amount numeric(14,2) not null check(amount>0 and amount::text not in ('NaN','Infinity','-Infinity')),
 paid_on date not null,
 receipt_path text,
 actor uuid not null,
 created_at timestamptz not null default now(),
 unique(entry_id,request_id)
);
alter table public.pcd_labor_payments enable row level security;
revoke all on public.pcd_labor_payments from public,anon,authenticated;
grant select on public.pcd_labor_payments to authenticated;
create policy labor_payments_read on public.pcd_labor_payments for select to authenticated using(public.pcd_payment_is_admin());
create function public.pcd_labor_record_payment(p_entry uuid,p_request uuid,p_amount numeric,p_date date,p_receipt text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_total numeric; v_paid numeric; v_existing public.pcd_labor_payments%rowtype; v_id uuid;
begin
 if auth.uid() is null or public.pcd_payment_is_admin() is distinct from true then raise exception 'access denied'; end if;
 if p_request is null or p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or p_amount<>round(p_amount,2) or p_date is null then raise exception 'invalid payment'; end if;
 select amount into strict v_total from public.pcd_labor_entries where id=p_entry for update;
 if v_total is null or v_total::text in ('NaN','Infinity','-Infinity') or v_total<=0 or v_total<>round(v_total,2) then raise exception 'invalid entry amount'; end if;
 select * into v_existing from public.pcd_labor_payments where entry_id=p_entry and request_id=p_request;
 if found then
  if v_existing.amount<>p_amount or v_existing.paid_on<>p_date or v_existing.receipt_path is distinct from p_receipt then raise exception 'request mismatch'; end if;
  return v_existing.id;
 end if;
 select coalesce(sum(amount),0) into v_paid from public.pcd_labor_payments where entry_id=p_entry;
 if p_amount>v_total-v_paid then raise exception 'payment exceeds balance'; end if;
 insert into public.pcd_labor_payments(entry_id,request_id,amount,paid_on,receipt_path,actor) values(p_entry,p_request,p_amount,p_date,p_receipt,auth.uid()) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.pcd_labor_record_payment(uuid,uuid,numeric,date,text) from public,anon,authenticated;
grant execute on function public.pcd_labor_record_payment(uuid,uuid,numeric,date,text) to authenticated;
create function public.pcd_labor_guard_paid_entry() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.pcd_labor_payments where entry_id=old.id) then raise exception 'paid entry is immutable'; end if;
 return new;
end $$;
revoke all on function public.pcd_labor_guard_paid_entry() from public,anon,authenticated;
create trigger labor_guard_paid_entry before update on public.pcd_labor_entries for each row execute function public.pcd_labor_guard_paid_entry();
ALTER TABLE public.pcd_labor_entries ADD CONSTRAINT pcd_labor_entries_amount_valid CHECK (amount IS NOT NULL AND amount::text NOT IN ('NaN','Infinity','-Infinity') AND amount > 0 AND amount = round(amount,2));


-- Read-only closing preview, respecting underlying RLS.
create or replace view public.pcd_labor_fortnight_summary
with (security_invoker=true) as
with paid as (
 select entry_id,sum(amount) as paid_amount
 from public.pcd_labor_payments group by entry_id
), entries as (
 select e.*, date_trunc('month',service_date::timestamp)::date +
 case when extract(day from service_date)<=15 then 0 else 15 end as period_start,
 coalesce(p.paid_amount,0) as paid_amount
 from public.pcd_labor_entries e left join paid p on p.entry_id=e.id
)
select person_id,branch,period_start,
 case when extract(day from period_start)=1 then period_start+14
 else (date_trunc('month',period_start::timestamp)+interval '1 month - 1 day')::date end as period_end,
 count(*) as entry_count,sum(units) as units,sum(amount) as competence_cost,
 sum(paid_amount) as paid_amount,sum(amount-paid_amount) as outstanding_amount
from entries group by person_id,branch,period_start;
revoke all on public.pcd_labor_fortnight_summary from public,anon;
grant select on public.pcd_labor_fortnight_summary to authenticated;

create function public.pcd_labor_pay_batch(p_person uuid,p_entries uuid[],p_request uuid,p_expected numeric,p_date date,p_receipt text default null)
returns uuid[] language plpgsql security definer set search_path='' as $$
declare e record; v_ids uuid[] := '{}'; v_total numeric:=0; v_count integer:=0; v_balance numeric; v_existing public.pcd_labor_payments%rowtype;
begin
 if auth.uid() is null or public.pcd_payment_is_admin() is distinct from true then raise exception 'access denied'; end if;
 if p_person is null or p_request is null or p_date is null or p_expected is null or p_expected::text in ('NaN','Infinity','-Infinity') or p_expected<=0 or p_expected<>round(p_expected,2) or coalesce(cardinality(p_entries),0) not between 1 and 500 then raise exception 'invalid batch'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,0));
 if exists(select 1 from public.pcd_labor_payments where request_id=p_request and not (entry_id=any(p_entries))) then raise exception 'request mismatch'; end if;
 for e in select id,person_id,amount from public.pcd_labor_entries where id=any(p_entries) order by id for update loop
  v_count:=v_count+1;
  if e.person_id is distinct from p_person then raise exception 'person mismatch'; end if;
  select * into v_existing from public.pcd_labor_payments where entry_id=e.id and request_id=p_request;
  if found then
   if v_existing.paid_on<>p_date or v_existing.receipt_path is distinct from p_receipt then raise exception 'request mismatch'; end if;
   v_balance:=v_existing.amount;
  else
   select e.amount-coalesce(sum(amount),0) into v_balance from public.pcd_labor_payments where entry_id=e.id;
   if v_balance<=0 then raise exception 'entry already paid'; end if;
  end if;
  v_total:=v_total+v_balance;
  v_ids:=array_append(v_ids,public.pcd_labor_record_payment(e.id,p_request,v_balance,p_date,p_receipt));
 end loop;
 if v_count<>cardinality(p_entries) or v_total<>p_expected then raise exception 'batch mismatch'; end if;
 return v_ids;
end $$;
revoke all on function public.pcd_labor_pay_batch(uuid,uuid[],uuid,numeric,date,text) from public,anon;
grant execute on function public.pcd_labor_pay_batch(uuid,uuid[],uuid,numeric,date,text) to authenticated;

alter table public.pcd_labor_entries
 add column if not exists legacy_source_key text,
 add column if not exists legacy_closed boolean not null default false;
create unique index if not exists pcd_labor_entries_legacy_source_key_uidx
 on public.pcd_labor_entries(legacy_source_key) where legacy_source_key is not null;

-- Atomically keep the existing approved daily-payment interface and relational ledger in sync.
-- The existing singleton is locked during cutover; existing historical payments require review.
lock table public.innova_diarias in access exclusive mode;
-- RLS policy evaluation requires execute on the existing authorization predicate.
grant execute on function public.pcd_payment_is_admin() to authenticated;
alter table public.pcd_labor_entries add column closed_on date;
create unique index pcd_labor_people_normalized_name_uidx on public.pcd_labor_people
 (upper(regexp_replace(btrim(name),'[[:space:]]+',' ','g')));
create function public.pcd_labor_source_key(e jsonb) returns text
 language sql immutable set search_path='' as $$
 select jsonb_build_array(upper(regexp_replace(btrim(e->>'n'),'[[:space:]]+',' ','g')),e->>'d')::text
 $$;
revoke all on function public.pcd_labor_source_key(jsonb) from public,anon,authenticated;
create function public.pcd_labor_sync_snapshot(o jsonb,n jsonb,bootstrap boolean)
 returns void language plpgsql security definer set search_path='' as $$
declare e jsonb; old_e jsonb; k text; pid uuid; eid uuid; st text; prev text; val numeric; cd date; pd date; batch_request uuid := gen_random_uuid();
begin
 if not bootstrap and (auth.uid() is null or public.pcd_payment_is_admin() is distinct from true) then raise exception 'access denied'; end if;
 if jsonb_typeof(n) is distinct from 'array' or jsonb_typeof(o) is distinct from 'array' then raise exception 'invalid snapshot'; end if;
 if exists(select 1 from jsonb_array_elements(n) j(e) group by public.pcd_labor_source_key(j.e) having count(*)>1) then raise exception 'duplicate daily entry'; end if;
 for old_e in select value from jsonb_array_elements(o) loop
  k:=public.pcd_labor_source_key(old_e);
  select value into e from jsonb_array_elements(n) where public.pcd_labor_source_key(value)=k;
  if old_e->>'s'='2' and e is distinct from old_e then raise exception 'paid entry is immutable'; end if;
  if old_e->>'s'='1' and (e is null or e->>'s' not in ('1','2') or (e-'s'-'p') is distinct from (old_e-'s'-'p')) then raise exception 'closed entry is immutable'; end if;
  if e is null then
   delete from public.pcd_labor_entries where legacy_source_key=k and not legacy_closed;
  end if;
 end loop;
 for e in select value from jsonb_array_elements(n) loop
  st:=e->>'s'; k:=public.pcd_labor_source_key(e);
  if jsonb_typeof(e) is distinct from 'object' or coalesce(btrim(e->>'n'),'')='' or coalesce(e->>'d','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(e->>'v','') !~ '^[0-9]+$' or st is null or st not in ('0','1','2') then raise exception 'invalid daily entry'; end if;
  val:=(e->>'v')::numeric/100;
  if val<=0 or val>9999999999.99 then raise exception 'invalid amount'; end if;
  cd:=nullif(e->>'c','')::date; pd:=nullif(e->>'p','')::date;
  if (st='0' and (cd is not null or pd is not null)) or (st='1' and (cd is null or pd is not null)) or (st='2' and (cd is null or pd is null)) then raise exception 'invalid state dates'; end if;
  if pd>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'future payment'; end if;
  select value into old_e from jsonb_array_elements(o) where public.pcd_labor_source_key(value)=k;
  prev:=old_e->>'s';
  if bootstrap and st='2' then raise exception 'historical paid entry needs verified import provenance'; end if;
  if not bootstrap and (prev is null and st<>'0' or prev='0' and st='2') then raise exception 'invalid state transition'; end if;
  if old_e is not distinct from e then continue; end if;
  select id into pid from public.pcd_labor_people where upper(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=upper(regexp_replace(btrim(e->>'n'),'[[:space:]]+',' ','g'));
  if pid is null then insert into public.pcd_labor_people(name) values(btrim(e->>'n')) returning id into pid; end if;
  if prev='1' and st='2' then
   select id into strict eid from public.pcd_labor_entries where legacy_source_key=k and legacy_closed and amount=val;
   perform public.pcd_labor_record_payment(eid,batch_request,val,pd,null);
  else
   insert into public.pcd_labor_entries(person_id,service_date,branch,activity,units,rate,legacy_source_key,legacy_closed,closed_on)
   values(pid,(e->>'d')::date,coalesce(nullif(btrim(e->>'b'),''),'NAO CLASSIFICADA'),coalesce(nullif(btrim(e->>'a'),''),'NAO CLASSIFICADA'),1,val,k,st<>'0',cd)
   on conflict(legacy_source_key) where legacy_source_key is not null do update set person_id=excluded.person_id,service_date=excluded.service_date,branch=excluded.branch,activity=excluded.activity,rate=excluded.rate,legacy_closed=excluded.legacy_closed,closed_on=excluded.closed_on;
  end if;
 end loop;
end $$;
revoke all on function public.pcd_labor_sync_snapshot(jsonb,jsonb,boolean) from public,anon,authenticated;
-- Cutover can only start from an empty relational ledger and a valid singleton.
do $$ declare snap jsonb; begin
 if exists(select 1 from public.pcd_labor_entries) or exists(select 1 from public.pcd_labor_payments) or exists(select 1 from public.pcd_labor_people) then raise exception 'relational ledger not empty'; end if;
 select entries into strict snap from public.innova_diarias where id=1;
 perform public.pcd_labor_sync_snapshot('[]'::jsonb,snap,true);
 if (select count(*) from public.pcd_labor_entries)<>jsonb_array_length(snap) or (select coalesce(sum(amount),0) from public.pcd_labor_entries)<>(select coalesce(sum((value->>'v')::numeric),0)/100 from jsonb_array_elements(snap)) then raise exception 'historical reconciliation failed'; end if;
end $$;
create function public.pcd_labor_snapshot_guard() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.id<>old.id or new.revision<>old.revision+1 then raise exception 'invalid revision'; end if;
 perform public.pcd_labor_sync_snapshot(old.entries,new.entries,false);
 return new;
end $$;
revoke all on function public.pcd_labor_snapshot_guard() from public,anon,authenticated;
create trigger labor_snapshot_guard before update on public.innova_diarias for each row execute function public.pcd_labor_snapshot_guard();
-- Single transactional write path; projections are read-only via the API.
revoke insert,update,delete on public.pcd_labor_entries,public.pcd_labor_people from authenticated;
revoke execute on function public.pcd_labor_record_payment(uuid,uuid,numeric,date,text),public.pcd_labor_pay_batch(uuid,uuid[],uuid,numeric,date,text) from authenticated;
revoke insert,delete on public.innova_diarias from authenticated,anon;
create view public.pcd_labor_dashboard with (security_invoker=true) as
select e.branch,e.service_date,count(*) entry_count,count(distinct e.person_id) people_count,
 sum(e.amount) competence_cost,sum(case when e.legacy_closed then e.amount-coalesce(p.paid,0) else 0 end) outstanding_amount,
 sum(case when not e.legacy_closed then e.amount else 0 end) open_amount,sum(coalesce(p.paid,0)) paid_amount
from public.pcd_labor_entries e left join (select entry_id,sum(amount) paid from public.pcd_labor_payments group by entry_id) p on p.entry_id=e.id
group by e.branch,e.service_date;
revoke all on public.pcd_labor_dashboard from public,anon;
grant select on public.pcd_labor_dashboard to authenticated;
-- Distinguish open services from payable closed services, while keeping the existing view shape.
create or replace view public.pcd_labor_fortnight_summary with (security_invoker=true) as
with paid as (select entry_id,sum(amount) paid_amount from public.pcd_labor_payments group by entry_id),
ent as (select e.*,date_trunc('month',service_date::timestamp)::date+case when extract(day from service_date)<=15 then 0 else 15 end period_start,coalesce(p.paid_amount,0) paid_amount from public.pcd_labor_entries e left join paid p on p.entry_id=e.id)
select person_id,branch,period_start,case when extract(day from period_start)=1 then period_start+14 else (date_trunc('month',period_start::timestamp)+interval '1 month - 1 day')::date end period_end,
count(*) entry_count,sum(units) units,sum(amount) competence_cost,sum(paid_amount) paid_amount,
sum(case when legacy_closed then amount-paid_amount else 0 end) outstanding_amount,sum(case when not legacy_closed then amount else 0 end) open_amount from ent group by person_id,branch,period_start;

commit;
