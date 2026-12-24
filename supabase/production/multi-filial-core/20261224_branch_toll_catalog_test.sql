-- 24 Dec 2026 snapshot. Fictional zero toll is rolled back; no production value is seeded.
BEGIN;
DO $test$ declare a uuid;o uuid;v_ibge text;v_id bigint;j jsonb;begin
if (select count(*) from public.pcd_billing_tolls where branch_code='SUMARE')<>165 then raise exception 'Historic tolls changed';end if;
if exists(select 1 from public.pcd_billing_tolls where branch_code='LONDRINA') then raise exception 'Unexpected seeded costs';end if;
select user_id into a from public.innova_mf_access where active and role='ADMIN' limit 1;
select user_id into o from public.innova_mf_access where active and role='OPERACAO' limit 1;
select t.municipality_code into v_ibge from innova_mf_private.core_tariff_lines t join innova_mf_private.core_tariff_versions v on v.id=t.version_id where v.active and v.branch_code='LONDRINA' and t.city='MARINGA' limit 1;
if a is null or o is null or v_ibge is null then raise exception 'Missing regression fixtures';end if;
perform set_config('request.jwt.claim.sub',a::text,true);
if (public.pcd_core_toll_catalog('SUMARE')->>'total')::int<>165 or (public.pcd_core_toll_catalog('LONDRINA')->>'total')::int<>0 then raise exception 'Catalog scope mismatch';end if;
begin
 v_id:=public.pcd_core_register_toll('LONDRINA','MARINGA',v_ibge,0);
 j:=public.pcd_core_toll_catalog('LONDRINA');
 if (j->>'total')::int<>1 or (j->'rows'->0->>'amount')::numeric is distinct from 0::numeric then raise exception 'Explicit zero not supported';end if;
 begin perform public.pcd_core_register_toll('LONDRINA','MARINGA','3550308',10);raise exception 'Wrong state accepted';exception when insufficient_privilege then null;end;
 raise exception 'Rollback fictional toll' using errcode='ZX002';
exception when sqlstate 'ZX002' then null;end;
if (public.pcd_core_toll_catalog('LONDRINA')->>'total')::int<>0 then raise exception 'Test toll persisted';end if;
perform set_config('request.jwt.claim.sub',o::text,true);
begin perform public.pcd_core_register_toll('LONDRINA','MARINGA',v_ibge,10);raise exception 'Nonadmin register accepted';exception when insufficient_privilege then null;end;
end $test$;select 'PASS' as result;
ROLLBACK;
