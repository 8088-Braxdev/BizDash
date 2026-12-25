-- =============================================================================
-- BizDash — Milestone 1: Customer debts
-- =============================================================================
-- What this creates:
--   customers      one row per person who owes the business money
--   debts          the principal a customer owes (created once, never edited)
--   debt_payments  every payment against a debt (append-only history)
--   debt_balances  a read-only view that computes paid/balance/status
--   record_debt_payment(...)  the only way to write a payment, so a payment can
--                             never push a debt past its principal
--
-- Design rules honoured here:
--   * Balances are always calculated (principal - sum(payments)). Nothing stores
--     a running balance that could drift out of sync.
--   * Existing tables (transactions, products, businesses, profiles) are NOT
--     touched or back-filled.
--   * Debt data is never mixed into sales/expenses, so a payment cannot be
--     double-counted as a sale.
--   * Customers are archived (is_active = false), not deleted, so historical
--     debts keep their owner. A customer with debts cannot be deleted at all
--     (the foreign key is ON DELETE RESTRICT).
--   * RLS is enabled and scoped to the business owner. Nothing is opened up.
--
-- How to apply: paste this whole file into the Supabase SQL Editor for the
-- project and run it once. It runs inside a transaction, so a failure leaves
-- the database unchanged. Verify with the checks at the bottom of this file.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Ownership helper
-- -----------------------------------------------------------------------------
-- One business per user is the current model (App.jsx relies on it), so
-- "owns this business" is simply "this business row has my user_id".
-- SECURITY INVOKER: the caller's own RLS on businesses still applies.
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
-- 1. Customers
-- -----------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint customers_name_not_blank check (length(btrim(name)) between 1 and 120),
  -- Required so debts can reference (customer_id, business_id) as one key.
  -- This is what makes it impossible to attach a customer from another
  -- business to this business's debt.
  constraint customers_id_business_key unique (id, business_id)
);

-- Compatibility for projects that already had an older `customers` table
-- before this migration. `create table if not exists` above does not add
-- missing columns to an existing table, so add them explicitly. Existing
-- rows keep their values; the new columns get safe defaults.
alter table public.customers
  add column if not exists phone text;
alter table public.customers
  add column if not exists note text;
alter table public.customers
  add column if not exists is_active boolean not null default true;
alter table public.customers
  add column if not exists created_at timestamptz not null default now();
alter table public.customers
  alter column id set default gen_random_uuid();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_name_not_blank'
      and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_name_not_blank
      check (length(btrim(name)) between 1 and 120)
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_id_business_key'
      and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_id_business_key unique (id, business_id);
  end if;
end
$$;

create index if not exists customers_business_idx
  on public.customers (business_id, is_active);

-- -----------------------------------------------------------------------------
-- 2. Debts (the principal)
-- -----------------------------------------------------------------------------
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null,
  principal_amount numeric(14, 2) not null,
  description text,
  due_date date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint debts_principal_positive check (principal_amount > 0),
  constraint debts_customer_same_business
    foreign key (customer_id, business_id)
    references public.customers (id, business_id)
    on delete restrict,
  constraint debts_id_business_key unique (id, business_id)
);

create index if not exists debts_business_idx
  on public.debts (business_id, due_date);
create index if not exists debts_customer_idx
  on public.debts (customer_id);

-- -----------------------------------------------------------------------------
-- 3. Debt payments (auditable history)
-- -----------------------------------------------------------------------------
create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  debt_id uuid not null,
  amount numeric(14, 2) not null,
  method text not null default 'cash',
  paid_at timestamptz not null default now(),
  note text,
  -- Supplied by the app per payment form. If the same form is submitted twice
  -- (double tap, flaky network retry) the second attempt is ignored instead of
  -- charging the customer twice.
  idempotency_key uuid,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint debt_payments_amount_positive check (amount > 0),
  constraint debt_payments_method_valid check (
    method in ('cash', 'mpesa', 'mixx', 'airtel', 'halopesa', 'bank', 'other')
  ),
  constraint debt_payments_debt_same_business
    foreign key (debt_id, business_id)
    references public.debts (id, business_id)
    on delete cascade
);

create index if not exists debt_payments_debt_idx
  on public.debt_payments (debt_id, paid_at desc);
create unique index if not exists debt_payments_idempotency_idx
  on public.debt_payments (business_id, idempotency_key)
  where idempotency_key is not null;

-- -----------------------------------------------------------------------------
-- 4. Balances (calculated, never stored)
-- -----------------------------------------------------------------------------
-- security_invoker = true means the querying user's RLS on debts and
-- debt_payments applies to this view too (Postgres 15+, which Supabase runs).
create or replace view public.debt_balances
with (security_invoker = true) as
select
  d.id,
  d.business_id,
  d.customer_id,
  d.principal_amount,
  d.description,
  d.due_date,
  d.created_at,
  coalesce(sum(p.amount), 0)::numeric(14, 2) as paid_amount,
  (d.principal_amount - coalesce(sum(p.amount), 0))::numeric(14, 2) as balance,
  case
    when coalesce(sum(p.amount), 0) >= d.principal_amount then 'paid'
    when d.due_date is not null and d.due_date < current_date then 'overdue'
    when coalesce(sum(p.amount), 0) > 0 then 'partial'
    else 'unpaid'
  end as status
from public.debts d
left join public.debt_payments p on p.debt_id = d.id
group by d.id;

-- -----------------------------------------------------------------------------
-- 5. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.customers enable row level security;
alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;

-- Customers: only the owning business can read/write them. No DELETE policy:
-- archive with is_active = false instead of removing financial history.
drop policy if exists customers_select_own on public.customers;
create policy customers_select_own on public.customers
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists customers_insert_own on public.customers;
create policy customers_insert_own on public.customers
  for insert to authenticated
  with check (public.bizdash_owns_business(business_id));

drop policy if exists customers_update_own on public.customers;
create policy customers_update_own on public.customers
  for update to authenticated
  using (public.bizdash_owns_business(business_id))
  with check (public.bizdash_owns_business(business_id));

-- Debts: read and create. Deliberately no UPDATE policy, so the principal
-- amount of a recorded debt cannot be silently rewritten later. DELETE is
-- allowed as an explicit correction (the UI asks for confirmation) and it
-- removes that debt's payments with it.
drop policy if exists debts_select_own on public.debts;
create policy debts_select_own on public.debts
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists debts_insert_own on public.debts;
create policy debts_insert_own on public.debts
  for insert to authenticated
  with check (
    public.bizdash_owns_business(business_id)
    and exists (
      select 1
      from public.customers c
      where c.id = customer_id
        and c.business_id = business_id
    )
  );

drop policy if exists debts_delete_own on public.debts;
create policy debts_delete_own on public.debts
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

-- Payments: read in the app, but NOT writable directly. Insert goes through
-- record_debt_payment() so the balance check cannot be bypassed and the write
-- is atomic. There is no UPDATE or DELETE policy: payment history is immutable.
drop policy if exists debt_payments_select_own on public.debt_payments;
create policy debt_payments_select_own on public.debt_payments
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

-- -----------------------------------------------------------------------------
-- 6. record_debt_payment — the single, safe write path for a payment
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER so it can insert into debt_payments (which has no insert
-- policy). It therefore checks ownership itself before doing anything.
create or replace function public.record_debt_payment(
  p_debt_id uuid,
  p_amount numeric,
  p_method text default 'cash',
  p_paid_at timestamptz default now(),
  p_note text default null,
  p_idempotency_key uuid default null
)
returns public.debt_payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt public.debts;
  v_paid numeric(14, 2);
  v_payment public.debt_payments;
begin
  if (select auth.uid()) is null then
    raise exception 'You must be signed in to record a payment'
      using errcode = '28000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero'
      using errcode = '22023';
  end if;

  -- FOR UPDATE locks this debt for the rest of the transaction, so two
  -- payments submitted at the same moment cannot both pass the balance check.
  select * into v_debt
  from public.debts
  where id = p_debt_id
  for update;

  if not found then
    raise exception 'Debt not found' using errcode = 'P0002';
  end if;

  if not public.bizdash_owns_business(v_debt.business_id) then
    raise exception 'You are not allowed to record a payment on this debt'
      using errcode = '42501';
  end if;

  -- Replay of the same form submission: return the original row untouched.
  if p_idempotency_key is not null then
    select * into v_payment
    from public.debt_payments
    where business_id = v_debt.business_id
      and idempotency_key = p_idempotency_key;

    if found then
      return v_payment;
    end if;
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.debt_payments
  where debt_id = p_debt_id;

  if p_amount > (v_debt.principal_amount - v_paid) then
    raise exception 'Payment exceeds the remaining balance of %',
      (v_debt.principal_amount - v_paid)
      using errcode = '22023';
  end if;

  insert into public.debt_payments (
    business_id, debt_id, amount, method, paid_at, note, idempotency_key, created_by
  )
  values (
    v_debt.business_id,
    p_debt_id,
    round(p_amount, 2),
    p_method,
    coalesce(p_paid_at, now()),
    nullif(btrim(coalesce(p_note, '')), ''),
    p_idempotency_key,
    (select auth.uid())
  )
  returning * into v_payment;

  return v_payment;

exception
  when unique_violation then
    -- Two identical submissions raced past the lookup above. Return the row
    -- the other call created instead of failing the user's retry.
    if p_idempotency_key is not null then
      select * into v_payment
      from public.debt_payments
      where business_id = v_debt.business_id
        and idempotency_key = p_idempotency_key;

      if found then
        return v_payment;
      end if;
    end if;
    raise;
end;
$$;

revoke all on function public.record_debt_payment(uuid, numeric, text, timestamptz, text, uuid) from public;
grant execute on function public.record_debt_payment(uuid, numeric, text, timestamptz, text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Privileges
-- -----------------------------------------------------------------------------
-- RLS already denies anonymous access (every policy is TO authenticated), but
-- revoking the table privileges keeps signed-out clients out before RLS runs.
revoke all on public.customers from anon;
revoke all on public.debts from anon;
revoke all on public.debt_payments from anon;
revoke all on public.debt_balances from anon;

grant select, insert, update on public.customers to authenticated;
grant select, insert, delete on public.debts to authenticated;
grant select on public.debt_payments to authenticated;
grant select on public.debt_balances to authenticated;

-- Make PostgREST pick up the new tables and the view immediately.
notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running (each query should return what the comment says)
-- =============================================================================
-- 1. All three tables have RLS enabled  -> 3 rows, all rowsecurity = true
--    select relname, relrowsecurity
--    from pg_class
--    where relname in ('customers', 'debts', 'debt_payments');
--
-- 2. Policies exist  -> 8 rows
--    select policyname, cmd from pg_policies
--    where tablename in ('customers', 'debts', 'debt_payments')
--    order by tablename, cmd;
--
-- 3. Cross-business isolation (run while signed in as any user):
--    any debt row belonging to a business you do not own must not be returned.
--    select count(*) from public.debts;   -- compared with Supabase table editor
--
-- 4. Overpayment is rejected:
--    select public.record_debt_payment('<a real debt id>', 999999999);
--    -> ERROR: Payment exceeds the remaining balance of ...
-- =============================================================================
