-- =============================================================================
-- BizDash — trial per user, admin-set trial length, own-data isolation
-- =============================================================================
-- What this fixes / adds:
--   1. Every NEW business starts its own trial when it is created.
--      Before: the migration stamped one shared time on old rows and a client
--      or older trigger could keep an old trial date. Now a BEFORE INSERT
--      trigger always sets trial_started_at = now() on the server.
--   2. Existing businesses whose trial was stamped later than their creation
--      (the shared trial) get trial_started_at = created_at, so each one is
--      counted from the day it joined. Active paid Premium rows are untouched.
--   3. businesses.trial_days (default 7). The admin can give a different trial
--      length (e.g. 14 days). Normal browsers cannot change it.
--   4. bizdash_has_premium_access + bizdash_trial_reminder use trial_days.
--   5. Core tables keep RLS on. If a core table has no policy at all, a strict
--      own-data policy is added (business owner only). Existing policies are
--      not changed or weakened.
--
-- Safe to run more than once. Run it in Supabase SQL Editor, then run the
-- admin setup file from BizDash-Admin.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Trial length column
-- -----------------------------------------------------------------------------
alter table public.businesses
  add column if not exists trial_days integer not null default 7;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'businesses_trial_days_valid'
      and conrelid = 'public.businesses'::regclass
  ) then
    alter table public.businesses
      add constraint businesses_trial_days_valid
      check (trial_days between 1 and 365) not valid;
  end if;
end
$$;

alter table public.businesses
  alter column trial_started_at set default now();

-- -----------------------------------------------------------------------------
-- 2. Server-side rule: a brand-new business always starts its trial now
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_start_trial_on_insert()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.trial_started_at := now();
  if new.trial_days is null or new.trial_days < 1 or new.trial_days > 365 then
    new.trial_days := 7;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_trial_on_insert on public.businesses;
create trigger businesses_trial_on_insert
  before insert on public.businesses
  for each row execute function public.bizdash_start_trial_on_insert();

-- -----------------------------------------------------------------------------
-- 3. Guard: trial_started_at and trial_days cannot be changed by a browser
-- -----------------------------------------------------------------------------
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
      if new.trial_started_at is distinct from old.trial_started_at
         or new.trial_days is distinct from old.trial_days then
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
-- 4. Give old shared-trial rows their own trial start (their join date)
-- -----------------------------------------------------------------------------
update public.businesses
set trial_started_at = coalesce(created_at, now())
where (
    trial_started_at is null
    or trial_started_at > coalesce(created_at, trial_started_at) + interval '1 hour'
  )
  and not (
    coalesce(is_premium, false) is true
    and premium_expires_at is not null
    and premium_expires_at > now()
  );

-- -----------------------------------------------------------------------------
-- 5. Premium access helper uses trial_days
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
          and b.trial_started_at
            + make_interval(days => coalesce(b.trial_days, 7)) > now())
      )
  );
$$;

revoke all on function public.bizdash_has_premium_access(uuid) from public;
grant execute on function public.bizdash_has_premium_access(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Trial reminder uses trial_days (same Swahili wording as before)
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
  v_total integer;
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

  v_total := coalesce(v_biz.trial_days, 7);
  v_days := ceil(extract(epoch from (
    (v_biz.trial_started_at + make_interval(days => v_total)) - now()
  )) / 86400.0);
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
      v_message := 'Trial yako ya bure ya siku ' || v_total || ' imeisha. Lipia ili kufungua Madeni, Risiti, Invoice, Stats na AI.';
    else
      v_message := 'Your ' || v_total || '-day free trial has ended. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.';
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

-- -----------------------------------------------------------------------------
-- 7. Own-data isolation: RLS on for every core table, with a strict fallback
--    policy only if that table has no policy at all.
-- -----------------------------------------------------------------------------
alter table public.businesses enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.transactions enable row level security;
alter table public.notifications enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'businesses'
  ) then
    create policy businesses_own_only on public.businesses
      for all to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
  ) then
    create policy profiles_own_only on public.profiles
      for select to authenticated
      using (id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'products'
  ) then
    create policy products_own_only on public.products
      for all to authenticated
      using (public.bizdash_owns_business(business_id))
      with check (public.bizdash_owns_business(business_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'transactions'
  ) then
    create policy transactions_own_only on public.transactions
      for all to authenticated
      using (public.bizdash_owns_business(business_id))
      with check (public.bizdash_owns_business(business_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'notifications'
  ) then
    create policy notifications_own_only on public.notifications
      for all to authenticated
      using (public.bizdash_owns_business(business_id))
      with check (public.bizdash_owns_business(business_id));
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
