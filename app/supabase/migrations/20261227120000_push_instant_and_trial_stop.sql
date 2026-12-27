-- =============================================================================
-- BizDash — instant browser push + trial stops when Premium is paid
-- =============================================================================
-- What this adds:
--   1. When a notification is created (payment confirmed, trial reminder,
--      admin changes the plan, etc.), the database calls the
--      `trial-reminders` Edge Function at once through pg_net. The browser
--      notification no longer waits for the daily cron (08:00).
--      It uses the same vault secrets as the cron job:
--        bizdash_reminders_url  -> https://<project>.supabase.co/functions/v1/trial-reminders
--        bizdash_cron_secret    -> the CRON_SECRET value
--      If pg_net or the secrets are missing, nothing happens (old cron only).
--   2. Paid Premium rule reminder: once a business has active Premium, the
--      trial stops. The app already hides trial reminders for paid accounts;
--      the Edge Function deletes them server-side too.
--
-- Safe to run more than once. Run it in Supabase SQL Editor after the
-- previous migrations, then redeploy the Edge Function:
--   supabase functions deploy trial-reminders --no-verify-jwt
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Ask the push sender to run right after a new notification is inserted
-- -----------------------------------------------------------------------------
create or replace function public.bizdash_push_notification_soon()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  begin
    select decrypted_secret into v_url
    from vault.decrypted_secrets
    where name = 'bizdash_reminders_url'
    limit 1;

    select decrypted_secret into v_secret
    from vault.decrypted_secrets
    where name = 'bizdash_cron_secret'
    limit 1;
  exception when others then
    return new;
  end;

  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return new;
  end if;

  begin
    perform net.http_post(
      url := v_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', v_secret
      ),
      body := '{}'::jsonb
    );
  exception when others then
    null;
  end;

  return new;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_net') then
    drop trigger if exists notifications_push_soon on public.notifications;
    create trigger notifications_push_soon
      after insert on public.notifications
      for each row
      when (new.pushed_at is null)
      execute function public.bizdash_push_notification_soon();
  end if;
end
$$;

commit;
