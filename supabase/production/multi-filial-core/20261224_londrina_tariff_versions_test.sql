-- 24 Dec 2026 initial tariff snapshot. No financial postings.
BEGIN;
DO $check$ declare a uuid;o uuid;j jsonb;total numeric; begin
 if (select count(*) from innova_mf_private.core_tariff_lines)<>440 or (select count(distinct city) from innova_mf_private.core_tariff_lines)<>222 then raise exception 'Tariff counts mismatch';end if;
 select user_id into a from public.innova_mf_access where active and role='ADMIN' limit 1;
 select user_id into o from public.innova_mf_access where active and role='OPERACAO' and branch_code='SUMARE' limit 1;
 if a is null or o is null then raise exception 'Missing regression users';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 j:=public.pcd_core_londrina_tariff_preview();
 select sum((r->>'tariff_reference')::numeric) into total from jsonb_array_elements(j->'rows') r;
 if total is distinct from 6764.60 or jsonb_array_length(j->'rows')<>3 or exists(select 1 from jsonb_array_elements(j->'rows') r where r->>'status'<>'PREVIA_CALCULADA') then raise exception 'Preview mismatch: %',j;end if;
 perform set_config('request.jwt.claim.sub',o::text,true);
 begin perform public.pcd_core_londrina_tariff_preview();raise exception 'Unauthorized preview';exception when insufficient_privilege then null;end;
 end $check$; select 'PASS' as result;
ROLLBACK;
