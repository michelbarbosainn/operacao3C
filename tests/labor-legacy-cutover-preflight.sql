-- Read-only legacy cutover preflight. No personal data returned.
with src as (
 select t.id,t.revision,e
 from public.innova_diarias t cross join lateral jsonb_array_elements(t.entries) e
), parsed as (
 select *, upper(regexp_replace(btrim(e->>'n'),'[[:space:]]+',' ','g')) as person_key,
 e->>'d' as service_date, e->>'s' as state,
 case when e->>'v' ~ '^[0-9]+$' then (e->>'v')::numeric end as cents
 from src
)
select count(*) as entries, sum(cents)/100 as competence_cost,
 sum(cents) filter(where state='2')/100 as paid_cost,
 sum(cents) filter(where state in ('0','1'))/100 as outstanding,
 count(*) filter(where person_key is null or person_key='' or service_date is null or service_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or cents is null or cents<=0 or state is null or state not in ('0','1','2')) as invalid_rows,
 count(*)-count(distinct (person_key,service_date)) as duplicate_person_days,
 count(*) filter(where state='2' and nullif(e->>'p','') is null) as paid_without_date
from parsed;

-- Explicitly qualify JSON elements; preserve closed-but-unpaid state separately.
select count(*) as entries,
 sum((j.e->>'v')::numeric)/100 as competence_cost,
 count(*) filter(where j.e->>'s'='1') as closed_unpaid_count,
 sum((j.e->>'v')::numeric) filter(where j.e->>'s'='1')/100 as closed_unpaid_cost,
 count(*)-count(distinct (upper(btrim(j.e->>'n')),j.e->>'d')) as duplicate_person_days,
 count(*) filter(where nullif(j.e->>'p','') is not null) as payment_dates
from public.innova_diarias t
cross join lateral jsonb_array_elements(t.entries) as j(e);
