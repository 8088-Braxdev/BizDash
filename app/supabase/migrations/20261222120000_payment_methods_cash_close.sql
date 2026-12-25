-- =============================================================================
-- BizDash — Milestone 3: Payment methods + end-of-day cash close
-- =============================================================================
-- What this adds:
--   1. transactions.payment_method  which method was used (cash, M-Pesa, ...).
--      Nullable: existing rows stay NULL ("Not recorded") and are not changed.
--   2. cash_closes  one row each time the owner closes the day's cash.
--      Append-only: a correction is a new row, so old closes stay in history.
--
-- Design rules honoured here:
--   * Existing transaction rows are NOT touched or back-filled.
--   * Expected cash and difference are stored as a snapshot of what the owner
--     saw at close time. Later transaction edits cannot rewrite history.
--   * RLS is enabled and scoped to the business owner. This file creates the
--     bizdash_owns_business helper itself when it is missing, so it can run
--     before or after the customer-debts migration.
--   * Nothing is opened to anon. No UPDATE/DELETE policy on cash_closes.
--
-- How to apply: paste this whole file into the Supabase SQL Editor and run it
-- once. It runs inside a transaction, so a failure leaves the database
-- unchanged. Verify with the checks at the bottom of this file.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Ownership helper (same definition as the customer-debts migration)
-- -----------------------------------------------------------------------------
-- Makes this migration safe to run on its own. If the customer-debts
-- migration already created the function, this simply replaces it with the
-- same code.
create or replace function public.bizdash_owns_business(target_business_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses b
    where b.id = target_business_id
      and b.user_id = (select auth.uid())
  );
$$;

revoke all on function public.bizdash_owns_business(uuid) from public;
grant execute on function public.bizdash_owns_business(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Payment method on transactions
-- -----------------------------------------------------------------------------
alter table public.transactions
  add column if not exists payment_method text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'transactions_payment_method_valid'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_payment_method_valid
      check (
        payment_method is null
        or payment_method in (
          'cash', 'mpesa', 'mixx', 'airtel', 'halopesa', 'bank', 'other'
        )
      );
  end if;
end
$$;

create index if not exists transactions_business_method_idx
  on public.transactions (business_id, payment_method, created_at);

-- -----------------------------------------------------------------------------
-- 2. Cash closes (append-only day reconciliation)
-- -----------------------------------------------------------------------------
create table if not exists public.cash_closes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  close_date date not null,
  opening_cash numeric(14, 2) not null default 0,
  expected_cash numeric(14, 2) not null default 0,
  counted_cash numeric(14, 2) not null,
  difference numeric(14, 2) generated always as (counted_cash - expected_cash) stored,
  note text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint cash_closes_amounts_valid check (
    opening_cash >= 0 and expected_cash >= 0 and counted_cash >= 0
  )
);

create index if not exists cash_closes_business_date_idx
  on public.cash_closes (business_id, close_date desc, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.cash_closes enable row level security;

create policy cash_closes_select_own on public.cash_closes
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

create policy cash_closes_insert_own on public.cash_closes
  for insert to authenticated
  with check (public.bizdash_owns_business(business_id));

-- No UPDATE or DELETE policy: a correction is a new close row for the same
-- date, so the earlier record stays in the history.

-- -----------------------------------------------------------------------------
-- 4. Privileges
-- -----------------------------------------------------------------------------
revoke all on public.cash_closes from anon;
grant select, insert on public.cash_closes to authenticated;

-- Make PostgREST pick up the new column and table immediately.
notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running (each query should return what the comment says)
-- =============================================================================
-- 1. New column exists and existing rows are unchanged (NULL):
--    select count(*) from public.transactions where payment_method is not null;
--    -> 0 right after the migration
--
-- 2. cash_closes has RLS enabled -> rowsecurity = true
--    select relname, relrowsecurity
--    from pg_class
--    where relname in ('transactions', 'cash_closes');
--
-- 3. Policies on cash_closes -> 2 rows (SELECT, INSERT)
--    select policyname, cmd from pg_policies
--    where tablename = 'cash_closes'
--    order by cmd;
--
-- 4. Another business/user cannot read or write cash_closes: signed in as a
--    different user, select count(*) from public.cash_closes; -> 0
--
-- 5. Invalid method is rejected:
--    update public.transactions set payment_method = 'bitcoin'
--    where id = '<a real transaction id>';
--    -> ERROR: violates check constraint "transactions_payment_method_valid"
-- =============================================================================
