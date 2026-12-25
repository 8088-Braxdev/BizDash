-- =============================================================================
-- BizDash — 7-day trial, Premium feature guards, push subscriptions
-- =============================================================================
-- What this adds:
--   1. businesses.trial_started_at — every business gets a 7-day free trial.
--      Existing businesses start their trial when this migration runs.
--   2. bizdash_has_premium_access(business_id) — true when paid Premium is
--      active OR the 7-day trial is still running.
--   3. Server-side Premium guard: free accounts after trial cannot write
--      Debts, People (customers/suppliers/staff), Receipts or Invoices.
--      Sales, expenses and stock stay free. Product limit uses the helper,
--      so trial users get unlimited products during the trial.
--   4. push_subscriptions — Web Push (VAPID) subscriptions, one row per device.
--   5. bizdash_trial_reminder(lang) — creates one notification when the trial
--      has 3 days or less (or has ended); used by the app + local notification.
--
-- Design rules honoured:
--   * Existing rows are NOT deleted. Only trial_started_at is filled once.
--   * Existing RLS policies are not weakened.
--   * Premium/trial fields are still protected from browser writes.
--   * Admin actions live in the separate BizDash-Admin repo
--     (supabase/admin_setup.sql). This app has no admin code.
-- How to apply: paste the whole file into Supabase SQL Editor and run once.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Trial column
-- -----------------------------------------------------------------------------
alter table public.businesses
  add column if not exists trial_started_at timestamptz;

update public.businesses
set trial_started_at = now()
where trial_started_at is null;

alter table public.businesses
  alter column trial_started_at set default now();
alter table public.businesses
  alter column trial_started_at set not null;

-- -----------------------------------------------------------------------------
-- 2. Premium access helper: paid Premium OR active 7-day trial
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_has_premium_access(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses b
    where b.id = target_business_id
      and (
        (coalesce(b.is_premium, false) is true
          and b.premium_expires_at is not null
          and b.premium_expires_at > now())
        or (b.trial_started_at is not null
          and b.trial_started_at + interval '7 days' > now())
      )
  );
$$;

revoke all on function public.bizdash_has_premium_access(uuid) from public;
grant execute on function public.bizdash_has_premium_access(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Guards: premium fields and trial field
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_guard_premium_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if coalesce(new.is_premium, false) is true
         or new.premium_expires_at is not null then
        raise exception 'Premium fields can only be changed by the server'
          using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.is_premium is distinct from old.is_premium
         or new.premium_expires_at is distinct from old.premium_expires_at then
        raise exception 'Premium fields can only be changed by the server'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_guard_premium on public.businesses;
create trigger businesses_guard_premium
  before insert or update on public.businesses
  for each row execute function public.bizdash_guard_premium_fields();

drop trigger if exists profiles_guard_premium on public.profiles;
create trigger profiles_guard_premium
  before insert or update on public.profiles
  for each row execute function public.bizdash_guard_premium_fields();

-- Trial start cannot be moved by a normal signed-in browser.
create or replace function public.bizdash_guard_trial_field()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.trial_started_at is not null and new.trial_started_at > now() + interval '1 minute' then
        raise exception 'Plan fields can only be changed by the server'
          using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.trial_started_at is distinct from old.trial_started_at then
        raise exception 'Plan fields can only be changed by the server'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_guard_trial on public.businesses;
create trigger businesses_guard_trial
  before insert or update on public.businesses
  for each row execute function public.bizdash_guard_trial_field();

-- -----------------------------------------------------------------------------
-- 4. Free product limit uses trial + premium helper (10 products after trial)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_enforce_product_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
begin
  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  );

  if v_jwt_role in ('authenticated', 'anon')
     and not public.bizdash_has_premium_access(new.business_id) then
    if (select count(*)
        from public.products p
        where p.business_id = new.business_id) >= 10 then
      raise exception 'Free accounts can save 10 products. Upgrade to Premium for unlimited products.'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Premium feature guard: Debts, People, Receipts, Invoices, Staff
--    (Log sales/expenses and Stock stay free for everyone.)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_require_premium_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_business_id uuid;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  );

  if v_role in ('authenticated', 'anon') then
    v_business_id := case
      when tg_op = 'DELETE' then old.business_id
      else new.business_id
    end;

    if not public.bizdash_has_premium_access(v_business_id) then
      raise exception 'Premium required. Your free trial has ended — upgrade in Settings to use this feature.'
        using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

do $$
declare
  tbl text;
  protected_tables text[] := array[
    'customers', 'debts', 'debt_payments',
    'suppliers', 'supplier_debts', 'supplier_payments',
    'invoices', 'invoice_items', 'staff'
  ];
begin
  foreach tbl in array protected_tables loop
    if to_regclass('public.' || tbl) is not null then
      execute format('drop trigger if exists %I on public.%I', tbl || '_premium_guard', tbl);
      execute format(
        'create trigger %I before insert or update or delete on public.%I for each row execute function public.bizdash_require_premium_access()',
        tbl || '_premium_guard', tbl
      );
    end if;
  end loop;
end
$$;

-- -----------------------------------------------------------------------------
-- 5. Push subscriptions (Web Push / VAPID)
-- -----------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_business_idx
  on public.push_subscriptions (business_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()) and public.bizdash_owns_business(business_id));

drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.bizdash_owns_business(business_id));

drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()) and public.bizdash_owns_business(business_id))
  with check (user_id = (select auth.uid()) and public.bizdash_owns_business(business_id));

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.bizdash_owns_business(business_id));

revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Keep updated_at fresh on upsert.
create or replace function public.bizdash_touch_push_subscription()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists push_subscriptions_touch on public.push_subscriptions;
create trigger push_subscriptions_touch
  before update on public.push_subscriptions
  for each row execute function public.bizdash_touch_push_subscription();

-- -----------------------------------------------------------------------------
-- 6. Trial reminder notification (3 days or less, or ended)
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_trial_reminder(p_lang text default 'en')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz public.businesses;
  v_days integer;
  v_message text;
  v_sw boolean;
begin
  if (select auth.uid()) is null then
    return null;
  end if;

  select * into v_biz
  from public.businesses
  where user_id = (select auth.uid())
  limit 1;

  if not found then
    return null;
  end if;

  if coalesce(v_biz.is_premium, false) is true
     and v_biz.premium_expires_at is not null
     and v_biz.premium_expires_at > now() then
    return null;
  end if;

  if v_biz.trial_started_at is null then
    return null;
  end if;

  v_days := ceil(extract(epoch from ((v_biz.trial_started_at + interval '7 days') - now())) / 86400.0);
  if v_days > 3 then
    return null;
  end if;

  v_sw := lower(coalesce(p_lang, 'en')) = 'sw';

  if v_days >= 1 then
    if v_sw then
      v_message := 'Trial yako ya bure inaisha baada ya siku ' || v_days
        || '. Lipia ili kuendelea na Madeni, Risiti, Invoice, Stats na AI.';
    else
      v_message := 'Your free trial ends in ' || v_days || ' day'
        || case when v_days = 1 then '' else 's' end
        || '. Upgrade to keep Debts, Receipts, Invoices, Stats and AI.';
    end if;
  else
    if v_sw then
      v_message := 'Trial yako ya bure ya siku 7 imeisha. Lipia ili kufungua Madeni, Risiti, Invoice, Stats na AI.';
    else
      v_message := 'Your 7-day free trial has ended. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.';
    end if;
  end if;

  if not exists (
    select 1 from public.notifications n
    where n.business_id = v_biz.id
      and n.message = v_message
  ) then
    insert into public.notifications (business_id, message)
    values (v_biz.id, v_message);
  end if;

  return v_message;
end;
$$;

revoke all on function public.bizdash_trial_reminder(text) from public;
grant execute on function public.bizdash_trial_reminder(text) to authenticated;

notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running
-- =============================================================================
-- 1. Trial column exists:
--    select column_name, column_default from information_schema.columns
--    where table_name = 'businesses' and column_name = 'trial_started_at';
--
-- 2. Premium guard blocks free accounts after the trial:
--    update public.businesses set trial_started_at = now() - interval '8 days'
--    where user_id = auth.uid();  -- run as postgres (SQL editor)
--    insert into public.customers (business_id, name) values ('<id>', 'Test');
--    -> ERROR: Premium required...
--
-- Admin setup and admin actions: see the separate BizDash-Admin repo
-- (supabase/admin_setup.sql).
-- =============================================================================
