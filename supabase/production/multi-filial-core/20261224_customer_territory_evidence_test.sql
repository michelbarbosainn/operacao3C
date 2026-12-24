-- Snapshot validation after authenticated-source attachment reprocessing; 24 Dec 2026.
BEGIN;
DO $check$ declare a uuid;o uuid; j jsonb; v_id bigint; v_key text; begin
if (select count(*) from innova_mf_private.core_customers where branch_code='SUMARE')<>1789 then raise exception 'Historical customer count mismatch';end if;
if (select count(*) from innova_mf_private.core_customers where branch_code='LONDRINA')<>40 then raise exception 'Londrina customers count mismatch';end if;
if (select count(*) from innova_mf_private.core_verified_mail_documents)<>68 or (select count(*) from innova_mf_private.core_verified_mail_documents where is_bonus)<>20 then raise exception 'Verified notes count mismatch';end if;
if (select count(*) from innova_mf_private.core_verified_mail_routes)<>3 then raise exception 'Verified route count mismatch';end if;
select id into v_id from public.pcd_v8_invoices where branch_code='SUMARE' limit 1;
begin update public.pcd_v8_invoices set destination_uf='PR' where id=v_id;raise exception 'Wrong UF accepted';exception when insufficient_privilege then null;end;
select access_key into v_key from innova_mf_private.core_verified_mail_documents limit 1;
begin update innova_mf_private.core_verified_mail_documents set destination_uf='SP' where access_key=v_key;raise exception 'Wrong staged UF accepted';exception when insufficient_privilege then null;end;
select user_id into a from public.innova_mf_access where active and role='ADMIN' limit 1;
select user_id into o from public.innova_mf_access where active and role='OPERACAO' and branch_code='SUMARE' limit 1;
if a is null or o is null then raise exception 'Test users unavailable';end if;
perform set_config('request.jwt.claim.sub',a::text,true);
j:=public.pcd_core_verified_import_review();
if jsonb_array_length(j->'rows')<>3 or (j->>'operational_enabled')::boolean then raise exception 'Bad verified review';end if;
if (public.pcd_core_customer_catalog()->>'total')::int<>1829 then raise exception 'Admin catalog count mismatch';end if;
perform set_config('request.jwt.claim.sub',o::text,true);
if (public.pcd_core_customer_catalog('LONDRINA')->>'total')::int<>0 or (public.pcd_core_customer_catalog()->>'total')::int<>1789 then raise exception 'Branch catalog leak';end if;
begin perform public.pcd_core_verified_import_review();raise exception 'Unauthorized review';exception when insufficient_privilege then null;end;
end $check$; select 'PASS' as result;
ROLLBACK;
