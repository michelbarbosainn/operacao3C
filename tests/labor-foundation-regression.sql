-- Run only in staging as database owner. All fixture changes are rolled back.
begin;
do $$
declare p uuid; e uuid; a numeric; r numeric;
begin
 insert into public.pcd_labor_people(name) values ('TEST FIXTURE') returning id,default_rate into p,r;
 if r <> 150 then raise exception 'Default rate mismatch'; end if;
 insert into public.pcd_labor_entries(person_id,service_date,branch,activity,units)
 values(p,date '2026-12-01','TEST','TEST',0.5) returning id,amount into e,a;
 if a <> 75 then raise exception 'Half-day amount mismatch'; end if;
 begin
 insert into public.pcd_labor_entries(person_id,service_date,branch,activity,units)
 values(p,date '2026-12-01','TEST','TEST',1);
 raise exception 'Duplicate accepted';
 exception when unique_violation then null;
 end;
 begin
 insert into public.pcd_labor_entries(person_id,service_date,branch,activity,units)
 values(p,date '2026-12-02','TEST','TEST',-1);
 raise exception 'Negative units accepted';
 exception when check_violation then null;
 end;
 if has_table_privilege('anon','public.pcd_labor_entries','SELECT') then raise exception 'Anonymous read granted'; end if;
 if not (select relrowsecurity from pg_class where oid='public.pcd_labor_entries'::regclass) then raise exception 'RLS disabled'; end if;
end $$;
rollback;
