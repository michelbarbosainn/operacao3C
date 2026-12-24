begin;
insert into auth.users(id,aud,role,email) values
('11111111-1111-4111-8111-111111111111','authenticated','authenticated','mf-test-l@invalid.example'),
('22222222-2222-4222-8222-222222222222','authenticated','authenticated','mf-test-s@invalid.example'),
('33333333-3333-4333-8333-333333333333','authenticated','authenticated','mf-test-g@invalid.example'),
('44444444-4444-4444-8444-444444444444','authenticated','authenticated','mf-test-u@invalid.example');
insert into public.innova_mf_access values
('11111111-1111-4111-8111-111111111111','OPERACAO','LONDRINA',true),
('22222222-2222-4222-8222-222222222222','OPERACAO','SUMARE',true),
('33333333-3333-4333-8333-333333333333','GESTAO',null,true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
do $$ begin
 if (select count(*) from public.innova_mf_branches)<>1 or not exists(select 1 from public.innova_mf_branches where code='LONDRINA') then raise exception 'branch isolation'; end if;
 perform public.innova_mf_import('LONDRINA','[{"order_number":"99999999","route_name":"SYNTHETIC","loading_date":"2026-12-23","source_label":"fixture","merchandise_value":100}]','[{"order_number":"99999999","invoice_number":"1","customer":"SYNTHETIC","city":"LONDRINA","merchandise_value":100}]');
 if (select count(*) from public.innova_mf_invoices)<>1 then raise exception 'import failed'; end if;
 begin
 perform public.innova_mf_import('SUMARE','[{"order_number":"99999999","route_name":"SYNTHETIC","loading_date":"2026-12-23","source_label":"fixture","merchandise_value":100}]','[{"order_number":"99999999","invoice_number":"1","customer":"SYNTHETIC","city":"SUMARE","merchandise_value":100}]');
 raise exception 'cross branch write accepted';
 exception when insufficient_privilege then null; end;
 begin
 update public.innova_mf_access set role='ADMIN';
 raise exception 'privilege escalation accepted';
 exception when insufficient_privilege then null; end;
 begin
 perform public.innova_mf_import('LONDRINA','[{"order_number":"99999999","route_name":"SYNTHETIC","loading_date":"2026-12-23","source_label":"fixture","merchandise_value":100}]','[{"order_number":"99999999","invoice_number":"1","customer":"SYNTHETIC","city":"LONDRINA","merchandise_value":100}]');
 raise exception 'duplicate accepted';
 exception when unique_violation then null; end;
begin
 perform public.innova_mf_import('LONDRINA','[{"order_number":"99999998","route_name":"SYNTHETIC","loading_date":"2026-12-23","source_label":"fixture","merchandise_value":200}]','[{"order_number":"99999998","invoice_number":"2","customer":"SYNTHETIC","city":"LONDRINA","merchandise_value":100}]');
 raise exception 'unbalanced import accepted'; exception when others then if sqlerrm<>'invoice value reconciliation failed' then raise; end if; end;
 if exists(select 1 from public.innova_mf_routes where order_number='99999998') then raise exception 'unbalanced persisted'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
do $$ begin if (select count(*) from public.innova_mf_branches)<>1 or exists(select 1 from public.innova_mf_routes) or exists(select 1 from public.innova_mf_invoices) then raise exception 'Sumare cross branch read'; end if; end $$;
select set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}',true);
do $$ begin
 if (select count(*) from public.innova_mf_branches)<>2 or (select count(*) from public.innova_mf_routes)<>1 then raise exception 'management cannot view both'; end if;
 begin
 insert into public.innova_mf_routes(branch_code,order_number,route_name,loading_date,source_label) values('SUMARE','123456','TEST','2026-12-23','fixture');
 raise exception 'management write accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}',true);
do $$ begin if exists(select 1 from public.innova_mf_branches) or exists(select 1 from public.innova_mf_routes) then raise exception 'unassigned access'; end if; end $$;
reset role;
select 'PASS' result,not has_table_privilege('anon','public.innova_mf_routes','SELECT') anon_blocked,not has_function_privilege('anon','public.innova_mf_import(text,jsonb,jsonb)','EXECUTE') anon_import_blocked;
rollback;