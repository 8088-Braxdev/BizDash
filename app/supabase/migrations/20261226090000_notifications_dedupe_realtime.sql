-- =============================================================================
-- BizDash — clean notifications (no duplicates) + live updates
-- =============================================================================
-- What this adds:
--   1. One welcome notification when a new business is created, in the user's
--      language (Swahili or English).
--   2. A guard on notifications so the app never gets the same message twice:
--      - exact same message for the same business is skipped,
--      - two payment notifications close together are merged into one,
--      - only one "trial ending soon" reminder and one "trial ended" message,
--      - only one "Premium ending soon" reminder.
--      This covers both our triggers/RPCs and older payment RPCs.
--   3. businesses + notifications are added to Supabase Realtime (when the
--      publication exists), so the app updates without a reload when an admin
--      confirms a payment or a new notification arrives.
--
-- Run this once in Supabase SQL Editor after the previous migrations.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Make sure created_at always exists on new notifications
-- -----------------------------------------------------------------------------
alter table public.notifications
  alter column created_at set default now();

-- -----------------------------------------------------------------------------
-- 1. Dedupe guard
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_dedupe_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg text := coalesce(new.message, '');
  v_lower text := lower(coalesce(new.message, ''));
begin
  new.created_at := coalesce(new.created_at, now());

  -- 1) Exact same message already exists for this business.
  if exists (
    select 1 from public.notifications n
    where n.business_id = new.business_id
      and n.message = new.message
      and coalesce(n.created_at, now()) > now() - interval '90 days'
  ) then
    return null;
  end if;

  -- 2) Payment / renewal messages: keep only the first one in 15 minutes,
  --    even when an older payment RPC uses different words.
  if v_lower like '%malipo%' or v_lower like '%payment%' then
    if exists (
      select 1 from public.notifications n
      where n.business_id = new.business_id
        and coalesce(n.created_at, now()) > now() - interval '15 minutes'
        and (lower(n.message) like '%malipo%' or lower(n.message) like '%payment%')
    ) then
      return null;
    end if;
  end if;

  -- 3) "Trial ending soon": one reminder per trial phase (4 days).
  if v_lower like 'trial yako ya bure inaisha%'
     or v_lower like 'your free trial ends in%' then
    if exists (
      select 1 from public.notifications n
      where n.business_id = new.business_id
        and coalesce(n.created_at, now()) > now() - interval '4 days'
        and (lower(n.message) like 'trial yako ya bure inaisha%'
          or lower(n.message) like 'your free trial ends in%')
    ) then
      return null;
    end if;
  end if;

  -- 4) "Trial ended": one message only.
  if v_lower like 'trial yako ya bure ya siku%imeisha%'
     or (v_lower like 'your %-day free trial has ended%') then
    if exists (
      select 1 from public.notifications n
      where n.business_id = new.business_id
        and coalesce(n.created_at, now()) > now() - interval '120 days'
        and (lower(n.message) like 'trial yako ya bure ya siku%imeisha%'
          or lower(n.message) like 'your %-day free trial has ended%')
    ) then
      return null;
    end if;
  end if;

  -- 5) "Premium ending soon": one reminder per week.
  if v_lower like 'premium yako inaisha%'
     or v_lower like 'your premium expires in%' then
    if exists (
      select 1 from public.notifications n
      where n.business_id = new.business_id
        and coalesce(n.created_at, now()) > now() - interval '7 days'
        and (lower(n.message) like 'premium yako inaisha%'
          or lower(n.message) like 'your premium expires in%')
    ) then
      return null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists notifications_dedupe on public.notifications;
create trigger notifications_dedupe
  before insert on public.notifications
  for each row execute function public.bizdash_dedupe_notification();

-- -----------------------------------------------------------------------------
-- 2. Welcome notification for a new business
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_welcome_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days integer := coalesce(new.trial_days, 7);
  v_message text;
begin
  if exists (
    select 1 from public.notifications n
    where n.business_id = new.id
      and (n.message like 'Karibu BizDash!%' or n.message like 'Welcome to BizDash!%')
  ) then
    return new;
  end if;

  if lower(coalesce(new.language, 'en')) = 'sw' then
    v_message := 'Karibu BizDash! Trial yako ya bure ya siku ' || v_days
      || ' imeanza. Andika mauzo yako ya kwanza leo.';
  else
    v_message := 'Welcome to BizDash! Your ' || v_days
      || '-day free trial has started. Record your first sale today.';
  end if;

  insert into public.notifications (business_id, message)
  values (new.id, v_message);

  return new;
end;
$$;

drop trigger if exists businesses_welcome_notification on public.businesses;
create trigger businesses_welcome_notification
  after insert on public.businesses
  for each row execute function public.bizdash_welcome_notification();

-- -----------------------------------------------------------------------------
-- 3. Payment notification: skip if a payment message was just created by the
--    payment RPC, then insert the normal localized message.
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

  if exists (
    select 1 from public.notifications n
    where n.business_id = new.id
      and coalesce(n.created_at, now()) > now() - interval '15 minutes'
      and (lower(n.message) like '%malipo%' or lower(n.message) like '%payment%')
  ) then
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
-- 4. Realtime for live app updates (ignored if not available)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.businesses;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
