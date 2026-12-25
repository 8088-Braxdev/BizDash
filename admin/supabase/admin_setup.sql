-- =============================================================================
-- BizDash Admin — database setup
-- =============================================================================
-- Run this once in the Supabase SQL Editor of the SAME project as BizDash.
-- Run it AFTER the main BizDash migration
--   20261225120000_trial_per_user_isolation.sql
-- (which adds businesses.trial_days and the per-user trial rules).
--
-- What this adds:
--   1. profiles.is_admin — safe admin flag. It can only be set in the SQL
--      editor / service_role, never from a browser session.
--   2. bizdash_is_admin() — true only for a signed-in profile with is_admin.
--   3. Admin RPCs (SECURITY DEFINER, each checks bizdash_is_admin()):
--        bizdash_admin_overview()
--        bizdash_admin_extend_plan(p_business_id, p_days)
--        bizdash_admin_reset_trial(p_business_id)
--        bizdash_admin_set_trial(p_business_id, p_days)
--        bizdash_admin_set_free(p_business_id)
--        bizdash_admin_delete_business(p_business_id)
--        bizdash_admin_payments(p_business_id)
--   4. profiles_guard_admin trigger so a normal signed-in browser cannot grant
--      itself admin.
--
-- The "Record payment" button keeps using the existing public.record_payment
-- RPC already in this project (payment ledger, receipt and notification logic
-- stay in the database). If that function is missing, or if it checks the old
-- single-admin UID, update it to check public.bizdash_is_admin() instead.
--
-- Make the first admin after running this file (replace the email):
--   update public.profiles set is_admin = true
--   where id = (select id from auth.users where email = 'YOUR_EMAIL');
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Admin flag + helper
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

create or replace function public.bizdash_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and coalesce(p.is_admin, false) is true
  );
$$;

revoke all on function public.bizdash_is_admin() from public;
grant execute on function public.bizdash_is_admin() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Guard: is_admin cannot be changed by a browser session
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_guard_admin_field()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if coalesce(new.is_admin, false) is true then
        raise exception 'Admin flag can only be changed by the server'
          using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.is_admin is distinct from old.is_admin then
        raise exception 'Admin flag can only be changed by the server'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_admin on public.profiles;
create trigger profiles_guard_admin
  before insert or update on public.profiles
  for each row execute function public.bizdash_guard_admin_field();

-- -----------------------------------------------------------------------------
-- 3. Admin RPC: overview list (every business, plan, usage and money)
--    Return type changed, so drop the old signature first.
-- -----------------------------------------------------------------------------
drop function if exists public.bizdash_admin_overview();

create function public.bizdash_admin_overview()
returns table (
  id uuid,
  name text,
  owner_name text,
  owner_email text,
  business_type text,
  currency text,
  is_premium boolean,
  premium_expires_at timestamptz,
  trial_started_at timestamptz,
  trial_days integer,
  created_at timestamptz,
  language text,
  last_seen_at timestamptz,
  product_count bigint,
  transaction_count bigint,
  sales_total numeric,
  expenses_total numeric,
  customer_count bigint,
  last_payment_at timestamptz,
  last_payment_amount numeric,
  last_payment_plan text,
  total_paid numeric,
  payment_count bigint,
  paid_this_month numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select
    b.id,
    b.name,
    b.owner_name,
    u.email::text,
    b.business_type,
    b.currency,
    coalesce(b.is_premium, false),
    b.premium_expires_at,
    b.trial_started_at,
    coalesce(b.trial_days, 7),
    b.created_at,
    b.language,
    b.last_seen_at,
    (select count(*) from public.products p where p.business_id = b.id),
    (select count(*) from public.transactions t where t.business_id = b.id),
    coalesce((
      select sum(t.amount) from public.transactions t
      where t.business_id = b.id and t.type = 'sale'
    ), 0),
    coalesce((
      select sum(t.amount) from public.transactions t
      where t.business_id = b.id and t.type = 'expense'
    ), 0),
    (select count(*) from public.customers c where c.business_id = b.id),
    (select max(pm.paid_at) from public.payments pm where pm.business_id = b.id),
    (
      select pm.amount from public.payments pm
      where pm.business_id = b.id
      order by pm.paid_at desc nulls last
      limit 1
    ),
    (
      select pm.plan from public.payments pm
      where pm.business_id = b.id
      order by pm.paid_at desc nulls last
      limit 1
    ),
    coalesce((
      select sum(pm.amount) from public.payments pm where pm.business_id = b.id
    ), 0),
    (select count(*) from public.payments pm where pm.business_id = b.id),
    coalesce((
      select sum(pm.amount) from public.payments pm
      where pm.business_id = b.id
        and pm.paid_at >= date_trunc('month', now())
    ), 0)
  from public.businesses b
  left join auth.users u on u.id = b.user_id
  order by b.created_at desc nulls last;
end;
$$;

revoke all on function public.bizdash_admin_overview() from public;
grant execute on function public.bizdash_admin_overview() to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Admin RPC: extend paid Premium (+30 / +90 / +365 or any custom days)
--    Adds days on top of the current expiry, or from now when already expired.
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_admin_extend_plan(
  p_business_id uuid,
  p_days integer
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expires timestamptz;
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 3650 then
    raise exception 'Invalid number of days' using errcode = '22023';
  end if;

  update public.businesses
  set is_premium = true,
      premium_expires_at =
        greatest(coalesce(premium_expires_at, now()), now())
        + make_interval(days => p_days)
  where id = p_business_id
  returning premium_expires_at into v_expires;

  if v_expires is null then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
  return v_expires;
end;
$$;

revoke all on function public.bizdash_admin_extend_plan(uuid, integer) from public;
grant execute on function public.bizdash_admin_extend_plan(uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Admin RPC: reset the free trial (7 days from now)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_admin_reset_trial(p_business_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_started timestamptz;
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  update public.businesses
  set trial_started_at = now(),
      trial_days = 7
  where id = p_business_id
  returning trial_started_at into v_started;

  if v_started is null then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
  return v_started;
end;
$$;

revoke all on function public.bizdash_admin_reset_trial(uuid) from public;
grant execute on function public.bizdash_admin_reset_trial(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Admin RPC: give a free trial of N days from now (1..90)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_admin_set_trial(
  p_business_id uuid,
  p_days integer
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ends timestamptz;
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 90 then
    raise exception 'Trial days must be between 1 and 90' using errcode = '22023';
  end if;

  update public.businesses
  set trial_started_at = now(),
      trial_days = p_days
  where id = p_business_id
  returning trial_started_at + make_interval(days => p_days) into v_ends;

  if v_ends is null then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
  return v_ends;
end;
$$;

revoke all on function public.bizdash_admin_set_trial(uuid, integer) from public;
grant execute on function public.bizdash_admin_set_trial(uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Admin RPC: remove paid Premium (refund / emergency override)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_admin_set_free(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  update public.businesses
  set is_premium = false,
      premium_expires_at = null
  where id = p_business_id;

  if not found then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.bizdash_admin_set_free(uuid) from public;
grant execute on function public.bizdash_admin_set_free(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Admin RPC: delete a business permanently
--    Child tables cascade where their foreign keys define ON DELETE CASCADE.
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_admin_delete_business(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  delete from public.businesses where id = p_business_id;

  if not found then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.bizdash_admin_delete_business(uuid) from public;
grant execute on function public.bizdash_admin_delete_business(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Admin RPC: payment history for one business (last 50 payments)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_admin_payments(p_business_id uuid)
returns table (
  amount numeric,
  plan text,
  paid_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.bizdash_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select pm.amount, pm.plan, pm.paid_at
  from public.payments pm
  where pm.business_id = p_business_id
  order by pm.paid_at desc nulls last
  limit 50;
end;
$$;

revoke all on function public.bizdash_admin_payments(uuid) from public;
grant execute on function public.bizdash_admin_payments(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running
-- =============================================================================
-- 1. Make yourself admin (replace the email):
--    update public.profiles set is_admin = true
--    where id = (select id from auth.users where email = 'you@example.com');
--
-- 2. Signed in as that admin, this must return your businesses:
--    select * from public.bizdash_admin_overview();
--
-- 3. Signed in as a normal account, the same call must fail with
--    "Admin access required".
-- =============================================================================
