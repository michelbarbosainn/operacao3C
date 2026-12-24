-- Run in an explicit transaction against the migrated schema. No persistent changes.
BEGIN;
DO $test$ declare v_admin uuid;v_op uuid;v_id bigint;v_total bigint; begin
 select user_id into v_admin from public.innova_mf_access where role='ADMIN' and active limit 1;
 select user_id into v_op from public.innova_mf_access where role='OPERACAO' and branch_code='SUMARE' and active limit 1;
 select count(*) into v_total from public.pcd_routes;
 select id into v_id from public.pcd_routes where branch_code='SUMARE' and is_active limit 1;
 if v_admin is null or v_op is null or v_id is null then raise exception 'Test fixtures unavailable'; end if;
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 if not innova_mf_private.core_branch_can_read('SUMARE') or not innova_mf_private.core_branch_can_read('LONDRINA') then raise exception 'Admin access failed';end if;
 if (public.pcd_dashboard()->>'total_routes')::bigint<>v_total then raise exception 'Admin totals mismatch';end if;
 perform innova_mf_private.core_assert_route_write(v_id);
 perform set_config('request.jwt.claim.sub',v_op::text,true);
 if not innova_mf_private.core_branch_can_read('SUMARE') or innova_mf_private.core_branch_can_read('LONDRINA') then raise exception 'Operator isolation failed';end if;
 if (public.pcd_v5_routes()->>'total')::bigint<>(select count(*) from public.pcd_routes where branch_code='SUMARE') then raise exception 'Legacy route total mismatch';end if;
 if (public.pcd_list_routes()->>'total')::bigint<>(select count(*) from public.pcd_routes where branch_code='SUMARE') then raise exception 'Legacy list mismatch';end if;
 perform innova_mf_private.core_assert_route_write(v_id);
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 begin perform public.pcd_v10_set_loaded(v_id,true);raise exception 'Unexpected permission'; exception when insufficient_privilege then null;end;
 if exists(select 1 from public.innova_mf_branches where code='LONDRINA' and operational_enabled) then raise exception 'Unexpected activation';end if;
 end $test$;
select 'PASS: admin, operador, não autorizado, totais, bloqueio de ativação' as result;
ROLLBACK;
