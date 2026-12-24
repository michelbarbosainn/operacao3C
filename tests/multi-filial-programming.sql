begin;
insert into auth.users(id,aud,role,email) values
('11111111-1111-4111-8111-111111111111','authenticated','authenticated','mf-test-l@invalid.example'),
('22222222-2222-4222-8222-222222222222','authenticated','authenticated','mf-test-s@invalid.example'),
('33333333-3333-4333-8333-333333333333','authenticated','authenticated','mf-test-g@invalid.example');
insert into public.innova_mf_access values ('11111111-1111-4111-8111-111111111111','OPERACAO','LONDRINA',true),('22222222-2222-4222-8222-222222222222','OPERACAO','SUMARE',true),('33333333-3333-4333-8333-333333333333','GESTAO',null,true);
insert into public.innova_mf_routes(branch_code,order_number,route_name,loading_date,source_label,imported_by) values
('LONDRINA','99999999','TESTE','2026-12-24','fixture','11111111-1111-4111-8111-111111111111'),
('SUMARE','99999999','TESTE','2026-12-24','fixture','22222222-2222-4222-8222-222222222222');
insert into public.innova_mf_drivers(branch_code,id,name,plate,profile,created_by) values ('SUMARE','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','TESTE SP','ABC1D23','VAN','22222222-2222-4222-8222-222222222222');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
do $$ declare d uuid; begin
 if (select count(*) from public.innova_mf_programming where order_number='99999999')<>1 then raise exception 'branch leak'; end if;
 if exists(select 1 from public.innova_mf_drivers where branch_code='SUMARE') then raise exception 'driver leak'; end if;
 d:=public.innova_mf_create_driver('LONDRINA','Teste PR','abc-1234','3/4');
 begin perform public.innova_mf_change_route('LONDRINA','99999999',0,'CARREGAR'); raise exception 'unassigned load accepted'; exception when others then if sqlerrm<>'route not ready to load' then raise; end if; end;
 begin perform public.innova_mf_change_route('LONDRINA','99999999',0,'PROGRAMAR','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-12-24','07:00'); raise exception 'cross branch driver accepted'; exception when no_data_found then null; end;
 if public.innova_mf_change_route('LONDRINA','99999999',0,'PROGRAMAR',d,'2026-12-24','07:00')<>1 then raise exception 'programming revision'; end if;
 if not exists(select 1 from public.innova_mf_programming where order_number='99999999' and status='PROGRAMADO' and plate='ABC1234' and driver_name='TESTE PR' and loading_time='07:00') then raise exception 'programming fields'; end if;
 begin perform public.innova_mf_change_route('LONDRINA','99999999',0,'CARREGAR'); raise exception 'stale accepted'; exception when others then if sqlerrm<>'stale route revision' then raise; end if; end;
 perform public.innova_mf_change_route('LONDRINA','99999999',1,'CARREGAR');
 begin perform public.innova_mf_change_route('LONDRINA','99999999',2,'NAO_EMBARCOU'); raise exception 'loaded no-board accepted'; exception when others then if sqlerrm<>'route locked for no-board' then raise; end if; end;
 begin perform public.innova_mf_change_route('LONDRINA','99999999',2,'PROGRAMAR',null,'2026-12-25',null); raise exception 'loaded reprogramming accepted'; exception when others then if sqlerrm<>'route locked for programming' then raise; end if; end;
 perform public.innova_mf_change_route('LONDRINA','99999999',2,'DESFAZER_CARREGAMENTO');
 perform public.innova_mf_change_route('LONDRINA','99999999',3,'NAO_EMBARCOU');
 perform public.innova_mf_change_route('LONDRINA','99999999',4,'REABRIR');
 if (select count(*) from public.innova_mf_ops_audit where order_number='99999999')<>5 then raise exception 'audit count'; end if;
 if not exists(select 1 from public.innova_mf_programming where order_number='99999999' and revision=5 and status='PROGRAMADO' and not is_loaded) then raise exception 'reopen state'; end if;
 begin perform public.innova_mf_change_route('SUMARE','99999999',0,'NAO_EMBARCOU'); raise exception 'cross branch write accepted'; exception when insufficient_privilege then null; end;
 begin update public.innova_mf_route_ops set status='EMPLACAR'; raise exception 'direct write accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}',true);
do $$ begin if (select count(*) from public.innova_mf_programming where order_number='99999999')<>2 then raise exception 'management branch visibility'; end if;
 begin perform public.innova_mf_change_route('LONDRINA','99999999',5,'CARREGAR');raise exception 'management write accepted';exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS' result,not has_table_privilege('anon','public.innova_mf_programming','SELECT') anon_blocked,not has_table_privilege('authenticated','public.innova_mf_route_ops','UPDATE') direct_write_blocked;

rollback;