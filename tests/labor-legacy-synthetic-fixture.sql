-- Synthetic historical fixture, transaction-local; never copies production identities.
begin;
create temporary table innova_diarias_fixture(id integer primary key, revision bigint not null, entries jsonb not null, updated_at timestamptz not null default now());
insert into innova_diarias_fixture values (1,1,'[{"n":"TESTE A","d":"2026-12-15","v":15000,"s":1},{"n":"TESTE A","d":"2026-12-16","v":17500,"s":0},{"n":"TESTE B","d":"2026-12-31","v":20000,"s":2,"p":"2026-12-31"}]',now());
create temporary table labor_fixture_target(source_key text primary key, service_date date not null, amount numeric(14,2) not null, closed boolean not null, paid numeric(14,2) not null, branch text not null, activity text not null);
do $$
begin
 for attempt in 1..2 loop
  insert into labor_fixture_target
  select t.id::text||':'||upper(btrim(e->>'n'))||':'||(e->>'d'),(e->>'d')::date,(e->>'v')::numeric/100,e->>'s' in ('1','2'),case when e->>'s'='2' then (e->>'v')::numeric/100 else 0 end,'NAO CLASSIFICADA','NAO CLASSIFICADA'
  from innova_diarias_fixture t cross join lateral jsonb_array_elements(t.entries) e
  on conflict(source_key) do nothing;
 end loop;
 if (select count(*) from labor_fixture_target) <> 3 or (select sum(amount) from labor_fixture_target) <> 525 or (select sum(paid) from labor_fixture_target) <> 200 or (select sum(amount-paid) from labor_fixture_target) <> 325 then
  raise exception 'Historical fixture reconciliation failed';
 end if;
 if (select count(*) from labor_fixture_target where closed and paid=0) <> 1 then raise exception 'Closed unpaid state lost'; end if;
end $$;
select count(*) as entries,sum(amount) as competence_cost,sum(paid) as paid,sum(amount-paid) as outstanding from labor_fixture_target;
rollback;