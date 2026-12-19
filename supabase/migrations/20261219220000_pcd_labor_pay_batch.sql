create function public.pcd_labor_pay_batch(p_person uuid,p_entries uuid[],p_request uuid,p_expected numeric,p_date date,p_receipt text default null)
returns uuid[] language plpgsql security definer set search_path='' as $$
declare e record; v_ids uuid[] := '{}'; v_total numeric:=0; v_count integer:=0; v_balance numeric; v_existing public.pcd_labor_payments%rowtype;
begin
 if auth.uid() is null or public.pcd_payment_is_admin() is distinct from true then raise exception 'access denied'; end if;
 if p_person is null or p_request is null or p_date is null or p_expected is null or p_expected::text in ('NaN','Infinity','-Infinity') or p_expected<=0 or p_expected<>round(p_expected,2) or coalesce(cardinality(p_entries),0) not between 1 and 500 then raise exception 'invalid batch'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,0));
 if exists(select 1 from public.pcd_labor_payments where request_id=p_request and not (entry_id=any(p_entries))) then raise exception 'request mismatch'; end if;
 for e in select id,person_id,amount from public.pcd_labor_entries where id=any(p_entries) order by id for update loop
  v_count:=v_count+1;
  if e.person_id is distinct from p_person then raise exception 'person mismatch'; end if;
  select * into v_existing from public.pcd_labor_payments where entry_id=e.id and request_id=p_request;
  if found then
   if v_existing.paid_on<>p_date or v_existing.receipt_path is distinct from p_receipt then raise exception 'request mismatch'; end if;
   v_balance:=v_existing.amount;
  else
   select e.amount-coalesce(sum(amount),0) into v_balance from public.pcd_labor_payments where entry_id=e.id;
   if v_balance<=0 then raise exception 'entry already paid'; end if;
  end if;
  v_total:=v_total+v_balance;
  v_ids:=array_append(v_ids,public.pcd_labor_record_payment(e.id,p_request,v_balance,p_date,p_receipt));
 end loop;
 if v_count<>cardinality(p_entries) or v_total<>p_expected then raise exception 'batch mismatch'; end if;
 return v_ids;
end $$;
revoke all on function public.pcd_labor_pay_batch(uuid,uuid[],uuid,numeric,date,text) from public,anon;
grant execute on function public.pcd_labor_pay_batch(uuid,uuid[],uuid,numeric,date,text) to authenticated;
