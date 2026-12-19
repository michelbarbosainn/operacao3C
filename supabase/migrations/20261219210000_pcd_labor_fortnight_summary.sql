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
