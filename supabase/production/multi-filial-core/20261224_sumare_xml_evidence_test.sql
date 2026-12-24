-- 24 Dec 2026 snapshot, after verified original attachments are loaded. Transactional test; synthetic invoice is rolled back.
BEGIN;
DO $t$ declare d innova_mf_private.core_verified_mail_documents%rowtype; n public.pcd_v8_invoices%rowtype; v_actor uuid; v_admin uuid; v_op uuid; j jsonb; begin
 if (select count(*) from innova_mf_private.core_verified_mail_documents where branch_code='SUMARE')<>87 or (select count(*) from innova_mf_private.core_verified_mail_documents where branch_code='SUMARE' and is_bonus)<>10 then raise exception 'Sumare document counts mismatch';end if;
 if (select count(*) from innova_mf_private.core_verified_mail_documents where branch_code='LONDRINA')<>68 then raise exception 'Londrina evidence changed';end if;
 if (select count(*) from innova_mf_private.core_customers where branch_code='SUMARE')<>1848 or (select count(*) from innova_mf_private.core_customers where branch_code='SUMARE' and provenance='XML_VERIFIED')<>73 then raise exception 'Customer counts mismatch';end if;
 if (select count(*) from innova_mf_private.core_customers where branch_code='LONDRINA')<>40 then raise exception 'Londrina directory changed';end if;
 begin update public.innova_mf_mail_batches set status='PROCESSANDO' where message_id='1a2a4e6b5708b045';raise exception 'Legacy workflow opened';exception when insufficient_privilege then null;end;
 select * into d from innova_mf_private.core_verified_mail_documents where branch_code='SUMARE' and is_bonus limit 1;
 select imported_by into v_actor from public.pcd_v8_invoices where branch_code='SUMARE' limit 1;
 if d.access_key is null or v_actor is null then raise exception 'Test fixture unavailable';end if;
 begin
  insert into public.pcd_v8_invoices(invoice_number,invoiced_on,customer_code,customer_name,plan_number,city,invoice_value,imported_by,branch_code)
  values('000'||d.invoice_number,d.invoice_date,d.customer_code,d.customer_name,d.plan_number,d.destination_city,d.commercial_value,v_actor,'SUMARE') returning * into n;
  if n.destination_uf is distinct from 'SP' or n.destination_ibge is distinct from d.destination_ibge or n.access_key is distinct from d.access_key or n.invoice_value is distinct from d.commercial_value or n.fiscal_value is distinct from d.fiscal_value or n.is_bonus is distinct from true then raise exception 'Enrichment incorrect';end if;
  begin update public.pcd_v8_invoices set destination_uf='PR' where id=n.id;raise exception 'Wrong UF accepted';exception when insufficient_privilege then null;end;
  raise exception 'rollback test insert' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;
 end;
 select user_id into v_admin from public.innova_mf_access where role='ADMIN' and active limit 1;
 select user_id into v_op from public.innova_mf_access where role='OPERACAO' and branch_code='SUMARE' and active limit 1;
 if v_admin is null or v_op is null then raise exception 'Test users unavailable';end if;
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 j:=public.pcd_core_verified_import_review('SUMARE');
 if jsonb_array_length(j->'rows')<>8 or exists(select 1 from jsonb_array_elements(j->'rows') r where r->>'financial_review'<>'SEM_RESUMO_PROGRAMACAO') then raise exception 'Report mislabeled as programming';end if;
 if (public.pcd_core_customer_catalog()->>'total')::int<>1888 then raise exception 'Consolidated count mismatch';end if;
 perform set_config('request.jwt.claim.sub',v_op::text,true);
 if (public.pcd_core_customer_catalog()->>'total')::int<>1848 or (public.pcd_core_customer_catalog('LONDRINA')->>'total')::int<>0 then raise exception 'Cross branch customer visibility';end if;
 end $t$; select 'PASS' as result;
ROLLBACK;
