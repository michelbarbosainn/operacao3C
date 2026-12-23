-- Payment ledger: must precede fortnight summary and batch payment migrations.
begin;
create table public.pcd_labor_payments (
 id uuid primary key default gen_random_uuid(),
 entry_id uuid not null references public.pcd_labor_entries(id),
 request_id uuid not null,
 amount numeric(14,2) not null check(amount>0 and amount::text not in ('NaN','Infinity','-Infinity')),
 paid_on date not null,
 receipt_path text,
 actor uuid not null,
 created_at timestamptz not null default now(),
 unique(entry_id,request_id)
);
alter table public.pcd_labor_payments enable row level security;
revoke all on public.pcd_labor_payments from public,anon,authenticated;
grant select on public.pcd_labor_payments to authenticated;
create policy labor_payments_read on public.pcd_labor_payments for select to authenticated using(public.pcd_payment_is_admin());
create function public.pcd_labor_record_payment(p_entry uuid,p_request uuid,p_amount numeric,p_date date,p_receipt text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_total numeric; v_paid numeric; v_existing public.pcd_labor_payments%rowtype; v_id uuid;
begin
 if auth.uid() is null or public.pcd_payment_is_admin() is distinct from true then raise exception 'access denied'; end if;
 if p_request is null or p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or p_amount<>round(p_amount,2) or p_date is null then raise exception 'invalid payment'; end if;
 select amount into strict v_total from public.pcd_labor_entries where id=p_entry for update;
 if v_total is null or v_total::text in ('NaN','Infinity','-Infinity') or v_total<=0 or v_total<>round(v_total,2) then raise exception 'invalid entry amount'; end if;
 select * into v_existing from public.pcd_labor_payments where entry_id=p_entry and request_id=p_request;
 if found then
  if v_existing.amount<>p_amount or v_existing.paid_on<>p_date or v_existing.receipt_path is distinct from p_receipt then raise exception 'request mismatch'; end if;
  return v_existing.id;
 end if;
 select coalesce(sum(amount),0) into v_paid from public.pcd_labor_payments where entry_id=p_entry;
 if p_amount>v_total-v_paid then raise exception 'payment exceeds balance'; end if;
 insert into public.pcd_labor_payments(entry_id,request_id,amount,paid_on,receipt_path,actor) values(p_entry,p_request,p_amount,p_date,p_receipt,auth.uid()) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.pcd_labor_record_payment(uuid,uuid,numeric,date,text) from public,anon,authenticated;
grant execute on function public.pcd_labor_record_payment(uuid,uuid,numeric,date,text) to authenticated;
create function public.pcd_labor_guard_paid_entry() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.pcd_labor_payments where entry_id=old.id) then raise exception 'paid entry is immutable'; end if;
 return new;
end $$;
revoke all on function public.pcd_labor_guard_paid_entry() from public,anon,authenticated;
create trigger labor_guard_paid_entry before update on public.pcd_labor_entries for each row execute function public.pcd_labor_guard_paid_entry();
ALTER TABLE public.pcd_labor_entries ADD CONSTRAINT pcd_labor_entries_amount_valid CHECK (amount IS NOT NULL AND amount::text NOT IN ('NaN','Infinity','-Infinity') AND amount > 0 AND amount = round(amount,2));

commit;
