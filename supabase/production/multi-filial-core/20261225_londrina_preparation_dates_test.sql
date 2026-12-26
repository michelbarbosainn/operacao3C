-- Run after installing core_londrina_preparation_dates, with an existing verified Londrina programming plan.
-- All writes and session claims are rolled back; no application user data is embedded.
begin;
do $test$ begin
 if has_function_privilege('anon','public.pcd_core_set_londrina_preparation_date(text,text,integer,date)','EXECUTE') then raise exception 'Anon can call date mutation';end if;
 if has_table_privilege('authenticated','innova_mf_private.core_londrina_preparation_dates','INSERT') or has_table_privilege('authenticated','innova_mf_private.core_londrina_preparation_dates','SELECT') then raise exception 'Direct date table access';end if;
end $test$;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
set local role authenticated;
do $test$ begin
 begin
 perform public.pcd_core_set_londrina_preparation_date('not-authorized','not-authorized',0,current_date);
 raise exception 'Unauthorized date mutation allowed';
 exception when insufficient_privilege then null;end;
end $test$;
reset role;
select set_config('request.jwt.claim.sub',(select a.user_id::text from public.innova_mf_access a join public.pcd_allowed_users u on u.user_id=a.user_id where a.active and a.role='ADMIN' limit 1),true);
set local role authenticated;
do $test$ declare v jsonb;r jsonb;rev integer;next_date date;source_date date;begin
 v:=public.pcd_core_verified_import_review('LONDRINA');
 if (v->>'review_only')::boolean is distinct from true or (v->>'operational_enabled')::boolean is distinct from false then raise exception 'Expected preparation-only state';end if;
 select value into r from jsonb_array_elements(v->'rows') where value->>'source_kind'='PROGRAMMING' and (value->>'date_revision')::int>0 limit 1;
 if r is null then raise exception 'Verified test plan with prepared date required';end if;
 rev:=(r->>'date_revision')::int; next_date:=(r->>'route_date')::date+1; source_date:=(r->>'loading_date')::date;
 v:=public.pcd_core_set_londrina_preparation_date(r->>'message_id',r->>'plan_number',rev,next_date);
 if (v->>'route_date')::date<>next_date or (v->>'date_revision')::int<>rev+1 or (v->>'operational_posting')::boolean is distinct from false then
 raise exception 'Revision/date/operational result invalid';end if;
 begin
 perform public.pcd_core_set_londrina_preparation_date(r->>'message_id',r->>'plan_number',rev,next_date+1);
 raise exception 'Stale revision allowed';
 exception when raise_exception then if sqlerrm not like 'Data alterada%' then raise;end if;end;
 begin
 perform public.pcd_core_set_londrina_preparation_date(r->>'message_id',r->>'plan_number',rev+1,source_date-1);
 raise exception 'Date before loading allowed';
 exception when raise_exception then if sqlerrm not like 'Data da rota deve%' then raise;end if;end;
 v:=public.pcd_core_verified_import_review('LONDRINA');
 select value into r from jsonb_array_elements(v->'rows') where value->>'plan_number'=r->>'plan_number';
 if (r->>'route_date')::date<>next_date or (r->>'loading_date')::date<>source_date then raise exception 'Original loading date changed';end if;
end $test$;
rollback;