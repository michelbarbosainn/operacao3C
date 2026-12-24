-- Snapshot regression test: 24 Dec 2026; expects the existing staged batch, before activation.
BEGIN;
DO $test$ declare v_admin uuid;v_op uuid;j jsonb; row_data jsonb; begin
select user_id into v_admin from public.innova_mf_access where active and role='ADMIN' limit 1;
select user_id into v_op from public.innova_mf_access where active and role='OPERACAO' limit 1;
if v_admin is null or v_op is null then raise exception 'Missing test users'; end if;
perform set_config('request.jwt.claim.sub',v_admin::text,true);
j:=public.pcd_core_import_review();
select r into row_data from jsonb_array_elements(j->'rows') r where r->>'order_number'='6103401179';
if row_data is null or (row_data->>'delivery_count')::int<>2 or (row_data->>'invoice_count')::int<>3 or row_data->>'fiscal_status'<>'CONCILIADO_FISCAL' or (row_data->>'invoice_value')::numeric<>106644.36 or (row_data->>'verified_xml')::int<>3 or (j->>'operational_enabled')::boolean then raise exception 'Unexpected reconciliation result';end if;
if not exists(select 1 from jsonb_array_elements(j->'mail_batches') b where b->>'status'='DIVERGENCIA' and (b->>'invoice_count')::int=65) then raise exception 'Divergent batch not identified';end if;
perform set_config('request.jwt.claim.sub',v_op::text,true);
begin perform public.pcd_core_import_review();raise exception 'Unexpected operator permission';exception when insufficient_privilege then null;end;
end $test$; select 'PASS' as result;
ROLLBACK;
