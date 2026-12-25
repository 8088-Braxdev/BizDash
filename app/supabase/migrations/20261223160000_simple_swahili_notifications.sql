-- =============================================================================
-- BizDash — simpler Swahili wording for the trial reminder notification
-- =============================================================================
-- Replaces only public.bizdash_trial_reminder(text) so the in-app + push trial
-- messages use everyday Swahili. Run once in Supabase SQL Editor if you
-- already applied 20261223120000_trial_premium_push.sql.
-- =============================================================================

begin;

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
