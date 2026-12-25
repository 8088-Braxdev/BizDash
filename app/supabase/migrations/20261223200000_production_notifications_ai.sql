-- =============================================================================
-- BizDash — production notifications, user language, AI daily limits
-- =============================================================================
-- What this adds:
--   1. businesses.language ('en' | 'sw') + businesses.last_seen_at.
--      The app syncs both on load and when the language changes, so reminders
--      and push notifications follow the user's language, and BizDash can
--      detect a user who has not opened the app for a while.
--   2. notifications.pushed_at — the cron sender pushes any notification that
--      has not been pushed yet (payment confirmed, expiry, inactivity, etc.).
--   3. Payment trigger: when Premium is activated or extended, a notification
--      is created in the user's language.
--   4. ai_usage — server-side daily AI limits per user (4 insights and 10
--      questions a day by default). Only the Edge Function (service role) can
--      call bizdash_ai_quota_consume; the browser cannot read or write it.
--
-- How to apply: paste the whole file into Supabase SQL Editor and run once.
-- Existing rows are not deleted. Old notifications are marked as already
-- pushed so they are not sent again.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Language + last seen on businesses
-- -----------------------------------------------------------------------------
alter table public.businesses
  add column if not exists language text not null default 'en';
alter table public.businesses
  add column if not exists last_seen_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'businesses_language_valid'
      and conrelid = 'public.businesses'::regclass
  ) then
    alter table public.businesses
      add constraint businesses_language_valid
      check (language in ('en', 'sw')) not valid;
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Push tracking on notifications
-- -----------------------------------------------------------------------------
-- Old notifications stay quiet: they are already in the in-app bell.
-- Backfill only when the column is first created (safe to re-run).
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'notifications'
      and column_name = 'pushed_at'
  ) then
    alter table public.notifications
      add column pushed_at timestamptz;
    update public.notifications
    set pushed_at = coalesce(created_at, now())
    where pushed_at is null;
  end if;
end
$$;

create index if not exists notifications_unpushed_idx
  on public.notifications (created_at)
  where pushed_at is null;

-- -----------------------------------------------------------------------------
-- 3. Payment / renewal notification in the user's language
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_notify_premium_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date text;
  v_message text;
  v_extended boolean;
begin
  if coalesce(new.is_premium, false) is not true
     or new.premium_expires_at is null
     or new.premium_expires_at <= now() then
    return new;
  end if;

  v_extended := coalesce(old.is_premium, false) is not true
    or old.premium_expires_at is null
    or new.premium_expires_at > old.premium_expires_at;

  if not v_extended then
    return new;
  end if;

  v_date := to_char(
    new.premium_expires_at at time zone 'Africa/Dar_es_Salaam',
    'DD/MM/YYYY'
  );

  if lower(coalesce(new.language, 'en')) = 'sw' then
    v_message := 'Asante kwa malipo! Premium yako imewashwa. Inaisha tarehe ' || v_date || '.';
  else
    v_message := 'Payment received! Your Premium is active until ' || v_date || '.';
  end if;

  insert into public.notifications (business_id, message)
  values (new.id, v_message);

  return new;
end;
$$;

drop trigger if exists businesses_notify_payment on public.businesses;
create trigger businesses_notify_payment
  after update of is_premium, premium_expires_at on public.businesses
  for each row execute function public.bizdash_notify_premium_payment();

-- -----------------------------------------------------------------------------
-- 4. AI daily usage counters (service role only)
-- -----------------------------------------------------------------------------
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  mode text not null check (mode in ('summary', 'ask')),
  used integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, day, mode)
);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.bizdash_ai_quota_consume(
  p_user_id uuid,
  p_mode text,
  p_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Africa/Dar_es_Salaam')::date;
  v_used integer;
  v_reset timestamptz;
begin
  if p_user_id is null
     or p_mode not in ('summary', 'ask')
     or p_limit is null
     or p_limit < 1 then
    raise exception 'Invalid quota request' using errcode = '22023';
  end if;

  v_reset := ((v_day + 1)::timestamp at time zone 'Africa/Dar_es_Salaam');

  insert into public.ai_usage (user_id, day, mode, used)
  values (p_user_id, v_day, p_mode, 0)
  on conflict (user_id, day, mode) do nothing;

  select used into v_used
  from public.ai_usage
  where user_id = p_user_id and day = v_day and mode = p_mode
  for update;

  if v_used >= p_limit then
    return jsonb_build_object(
      'allowed', false,
      'used', v_used,
      'limit', p_limit,
      'remaining', 0,
      'reset_at', v_reset
    );
  end if;

  update public.ai_usage
  set used = used + 1,
      updated_at = now()
  where user_id = p_user_id and day = v_day and mode = p_mode
  returning used into v_used;

  return jsonb_build_object(
    'allowed', true,
    'used', v_used,
    'limit', p_limit,
    'remaining', greatest(p_limit - v_used, 0),
    'reset_at', v_reset
  );
end;
$$;

revoke all on function public.bizdash_ai_quota_consume(uuid, text, integer) from public;
revoke all on function public.bizdash_ai_quota_consume(uuid, text, integer) from anon, authenticated;
grant execute on function public.bizdash_ai_quota_consume(uuid, text, integer) to service_role;

notify pgrst, 'reload schema';

commit;
