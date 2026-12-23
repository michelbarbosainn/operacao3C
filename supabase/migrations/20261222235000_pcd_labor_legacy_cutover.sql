-- Atomically keep the existing approved daily-payment interface and relational ledger in sync.
-- The existing singleton is locked during cutover; existing historical payments require review.
begin;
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