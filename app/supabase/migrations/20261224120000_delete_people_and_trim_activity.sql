-- BizDash — Delete people, clear related activity, and trim old activity.
--
-- What this adds:
--   1. Owners can delete their own customers, suppliers and staff.
--      The app deletes the person's debts/bills first (the foreign keys stay
--      ON DELETE RESTRICT), then the person.
--   2. Owners can delete activity entries of their own business (used when a
--      debt, bill or person is deleted).
--   3. audit_log keeps the newest 200 entries per business; older entries are
--      removed automatically after each insert.
--
-- Existing rows are NOT changed before the trim step.
-- Run after 20261223200000_production_notifications_ai.sql.

begin;

-- 1. Delete policies for people --------------------------------------------
drop policy if exists customers_delete_own on public.customers;
create policy customers_delete_own on public.customers
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists suppliers_delete_own on public.suppliers;
create policy suppliers_delete_own on public.suppliers
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists staff_delete_own on public.staff;
create policy staff_delete_own on public.staff
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

-- 2. Delete policy for own activity -----------------------------------------
drop policy if exists audit_log_delete_own on public.audit_log;
create policy audit_log_delete_own on public.audit_log
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

grant delete on public.customers to authenticated;
grant delete on public.suppliers to authenticated;
grant delete on public.staff to authenticated;
grant delete on public.audit_log to authenticated;

-- 3. Keep the newest 200 activity entries per business ----------------------
create or replace function public.trim_audit_log(
  p_business_id uuid,
  p_keep integer default 200
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keep integer := greatest(coalesce(p_keep, 200), 20);
begin
  if p_business_id is null then
    return;
  end if;

  delete from public.audit_log
  where id in (
    select id
    from public.audit_log
    where business_id = p_business_id
    order by created_at desc, id desc
    offset v_keep
  );
end;
$$;

revoke all on function public.trim_audit_log(uuid, integer) from public;
grant execute on function public.trim_audit_log(uuid, integer) to authenticated;

create or replace function public.audit_log_trim_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.trim_audit_log(new.business_id, 200);
  return new;
end;
$$;

revoke all on function public.audit_log_trim_trigger() from public;

drop trigger if exists audit_log_trim on public.audit_log;
create trigger audit_log_trim
  after insert on public.audit_log
  for each row execute function public.audit_log_trim_trigger();

-- 4. Trim existing activity to the newest 200 rows per business --------------
do $$
declare
  r record;
begin
  for r in select distinct business_id from public.audit_log loop
    perform public.trim_audit_log(r.business_id, 200);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
