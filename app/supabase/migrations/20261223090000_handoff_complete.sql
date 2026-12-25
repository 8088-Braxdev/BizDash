-- =============================================================================
-- BizDash — Handoff complete: suppliers, supplier debts, invoices, staff, audit
-- =============================================================================
-- What this adds:
--   1. suppliers + supplier_debts + supplier_payments + supplier_debt_balances
--      + record_supplier_payment(...)  (money the business owes suppliers)
--   2. invoices + invoice_items  (multi-line invoices with a printable document)
--   3. staff  (team roster and role labels for the owner's records)
--   4. audit_log  (append-only activity history)
--
-- Design rules honoured:
--   * Existing rows are NOT updated, deleted, or back-filled.
--   * Existing RLS policies are not weakened or disabled.
--   * Every new table has RLS enabled and is scoped to the business owner.
--   * supplier balances are always calculated (never stored).
--   * audit_log has no UPDATE or DELETE policy: history cannot be rewritten.
--   * Customers and suppliers are archived (is_active = false), not deleted.
--   * Nothing is opened to anon.
--
-- How to apply: paste this whole file into Supabase SQL Editor and run once.
-- It runs inside a transaction, so a failure leaves the database unchanged.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Ownership helper (same definition as the other migrations)
-- -----------------------------------------------------------------------------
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
-- 1. Suppliers
-- -----------------------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint suppliers_name_not_blank
    check (char_length(btrim(name)) between 1 and 120),
  constraint suppliers_id_business_key unique (id, business_id)
);

create index if not exists suppliers_business_idx
  on public.suppliers (business_id, is_active);

-- -----------------------------------------------------------------------------
-- 2. Supplier debts (bills the business owes a supplier)
-- -----------------------------------------------------------------------------
create table if not exists public.supplier_debts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_id uuid not null,
  principal_amount numeric(14, 2) not null,
  description text,
  due_date date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint supplier_debts_principal_positive check (principal_amount > 0),
  constraint supplier_debts_supplier_same_business
    foreign key (supplier_id, business_id)
    references public.suppliers (id, business_id)
    on delete restrict,
  constraint supplier_debts_id_business_key unique (id, business_id)
);

create index if not exists supplier_debts_business_idx
  on public.supplier_debts (business_id, due_date);
create index if not exists supplier_debts_supplier_idx
  on public.supplier_debts (supplier_id);

-- -----------------------------------------------------------------------------
-- 3. Supplier payments (append-only history)
-- -----------------------------------------------------------------------------
create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_debt_id uuid not null,
  amount numeric(14, 2) not null,
  method text not null default 'cash',
  paid_at timestamptz not null default now(),
  note text,
  idempotency_key uuid,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint supplier_payments_amount_positive check (amount > 0),
  constraint supplier_payments_method_valid check (
    method in ('cash', 'mpesa', 'mixx', 'airtel', 'halopesa', 'bank', 'other')
  ),
  constraint supplier_payments_debt_same_business
    foreign key (supplier_debt_id, business_id)
    references public.supplier_debts (id, business_id)
    on delete cascade
);

create index if not exists supplier_payments_debt_idx
  on public.supplier_payments (supplier_debt_id, paid_at desc);
create unique index if not exists supplier_payments_idempotency_idx
  on public.supplier_payments (business_id, idempotency_key)
  where idempotency_key is not null;

-- -----------------------------------------------------------------------------
-- 4. Supplier balances (calculated, never stored)
-- -----------------------------------------------------------------------------
create or replace view public.supplier_debt_balances
with (security_invoker = true) as
select
  d.id,
  d.business_id,
  d.supplier_id,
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
from public.supplier_debts d
left join public.supplier_payments p on p.supplier_debt_id = d.id
group by d.id;

-- -----------------------------------------------------------------------------
-- 5. Invoices
-- -----------------------------------------------------------------------------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  invoice_number text not null,
  customer_name text not null,
  customer_phone text,
  due_date date,
  note text,
  status text not null default 'open',
  paid_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invoices_number_not_blank
    check (char_length(btrim(invoice_number)) between 1 and 40),
  constraint invoices_customer_not_blank
    check (char_length(btrim(customer_name)) between 1 and 120),
  constraint invoices_status_valid check (status in ('open', 'paid', 'void')),
  constraint invoices_business_number_key unique (business_id, invoice_number),
  constraint invoices_id_business_key unique (id, business_id)
);

create index if not exists invoices_business_created_idx
  on public.invoices (business_id, created_at desc);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid not null,
  description text not null,
  quantity integer not null default 1,
  unit_price numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  constraint invoice_items_description_not_blank
    check (char_length(btrim(description)) between 1 and 200),
  constraint invoice_items_quantity_valid
    check (quantity >= 1 and quantity <= 100000),
  constraint invoice_items_price_positive
    check (unit_price > 0 and unit_price <= 1000000000000),
  constraint invoice_items_invoice_same_business
    foreign key (invoice_id, business_id)
    references public.invoices (id, business_id)
    on delete cascade
);

create index if not exists invoice_items_invoice_idx
  on public.invoice_items (invoice_id);

-- -----------------------------------------------------------------------------
-- 6. Staff roster
-- -----------------------------------------------------------------------------
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text,
  role text not null default 'sales',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint staff_name_not_blank
    check (char_length(btrim(name)) between 1 and 120),
  constraint staff_role_valid
    check (role in ('manager', 'cashier', 'sales', 'stock', 'other'))
);

create index if not exists staff_business_idx
  on public.staff (business_id, is_active);

-- -----------------------------------------------------------------------------
-- 7. Audit log (append-only)
-- -----------------------------------------------------------------------------
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  actor_id uuid default auth.uid() references auth.users (id) on delete set null,
  actor_name text,
  action text not null,
  entity text,
  detail text,
  created_at timestamptz not null default now(),
  constraint audit_log_action_not_blank
    check (char_length(btrim(action)) between 1 and 80)
);

create index if not exists audit_log_business_created_idx
  on public.audit_log (business_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 8. record_supplier_payment — the single safe write path for a payment
-- -----------------------------------------------------------------------------
create or replace function public.record_supplier_payment(
  p_supplier_debt_id uuid,
  p_amount numeric,
  p_method text default 'cash',
  p_paid_at timestamptz default now(),
  p_note text default null,
  p_idempotency_key uuid default null
)
returns public.supplier_payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt public.supplier_debts;
  v_paid numeric(14, 2);
  v_payment public.supplier_payments;
begin
  if (select auth.uid()) is null then
    raise exception 'You must be signed in to record a payment'
      using errcode = '28000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero'
      using errcode = '22023';
  end if;

  if p_method is null or p_method not in (
    'cash', 'mpesa', 'mixx', 'airtel', 'halopesa', 'bank', 'other'
  ) then
    raise exception 'Invalid payment method' using errcode = '22023';
  end if;

  select * into v_debt
  from public.supplier_debts
  where id = p_supplier_debt_id
  for update;

  if not found then
    raise exception 'Supplier bill not found' using errcode = 'P0002';
  end if;

  if not public.bizdash_owns_business(v_debt.business_id) then
    raise exception 'You are not allowed to record a payment on this bill'
      using errcode = '42501';
  end if;

  if p_idempotency_key is not null then
    select * into v_payment
    from public.supplier_payments
    where business_id = v_debt.business_id
      and idempotency_key = p_idempotency_key;

    if found then
      return v_payment;
    end if;
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.supplier_payments
  where supplier_debt_id = p_supplier_debt_id;

  if p_amount > (v_debt.principal_amount - v_paid) then
    raise exception 'Payment exceeds the remaining balance of %',
      (v_debt.principal_amount - v_paid)
      using errcode = '22023';
  end if;

  insert into public.supplier_payments (
    business_id, supplier_debt_id, amount, method, paid_at, note,
    idempotency_key, created_by
  )
  values (
    v_debt.business_id,
    p_supplier_debt_id,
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
    if p_idempotency_key is not null then
      select * into v_payment
      from public.supplier_payments
      where business_id = v_debt.business_id
        and idempotency_key = p_idempotency_key;

      if found then
        return v_payment;
      end if;
    end if;
    raise;
end;
$$;

revoke all on function public.record_supplier_payment(uuid, numeric, text, timestamptz, text, uuid) from public;
grant execute on function public.record_supplier_payment(uuid, numeric, text, timestamptz, text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.suppliers enable row level security;
alter table public.supplier_debts enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.staff enable row level security;
alter table public.audit_log enable row level security;

-- Suppliers: read/create/update own; no DELETE policy (archive instead).
drop policy if exists suppliers_select_own on public.suppliers;
create policy suppliers_select_own on public.suppliers
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists suppliers_insert_own on public.suppliers;
create policy suppliers_insert_own on public.suppliers
  for insert to authenticated
  with check (public.bizdash_owns_business(business_id));

drop policy if exists suppliers_update_own on public.suppliers;
create policy suppliers_update_own on public.suppliers
  for update to authenticated
  using (public.bizdash_owns_business(business_id))
  with check (public.bizdash_owns_business(business_id));

-- Supplier debts: read/create/delete own (DELETE is an explicit correction).
drop policy if exists supplier_debts_select_own on public.supplier_debts;
create policy supplier_debts_select_own on public.supplier_debts
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists supplier_debts_insert_own on public.supplier_debts;
create policy supplier_debts_insert_own on public.supplier_debts
  for insert to authenticated
  with check (
    public.bizdash_owns_business(business_id)
    and exists (
      select 1
      from public.suppliers s
      where s.id = supplier_id
        and s.business_id = business_id
    )
  );

drop policy if exists supplier_debts_delete_own on public.supplier_debts;
create policy supplier_debts_delete_own on public.supplier_debts
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

-- Supplier payments: read only; writes go through record_supplier_payment().
drop policy if exists supplier_payments_select_own on public.supplier_payments;
create policy supplier_payments_select_own on public.supplier_payments
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

-- Invoices
drop policy if exists invoices_select_own on public.invoices;
create policy invoices_select_own on public.invoices
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists invoices_insert_own on public.invoices;
create policy invoices_insert_own on public.invoices
  for insert to authenticated
  with check (public.bizdash_owns_business(business_id));

drop policy if exists invoices_update_own on public.invoices;
create policy invoices_update_own on public.invoices
  for update to authenticated
  using (public.bizdash_owns_business(business_id))
  with check (public.bizdash_owns_business(business_id));

drop policy if exists invoices_delete_own on public.invoices;
create policy invoices_delete_own on public.invoices
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

-- Invoice items
drop policy if exists invoice_items_select_own on public.invoice_items;
create policy invoice_items_select_own on public.invoice_items
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists invoice_items_insert_own on public.invoice_items;
create policy invoice_items_insert_own on public.invoice_items
  for insert to authenticated
  with check (
    public.bizdash_owns_business(business_id)
    and exists (
      select 1
      from public.invoices i
      where i.id = invoice_id
        and i.business_id = business_id
    )
  );

drop policy if exists invoice_items_delete_own on public.invoice_items;
create policy invoice_items_delete_own on public.invoice_items
  for delete to authenticated
  using (public.bizdash_owns_business(business_id));

-- Staff: read/create/update own; no DELETE policy (archive instead).
drop policy if exists staff_select_own on public.staff;
create policy staff_select_own on public.staff
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists staff_insert_own on public.staff;
create policy staff_insert_own on public.staff
  for insert to authenticated
  with check (public.bizdash_owns_business(business_id));

drop policy if exists staff_update_own on public.staff;
create policy staff_update_own on public.staff
  for update to authenticated
  using (public.bizdash_owns_business(business_id))
  with check (public.bizdash_owns_business(business_id));

-- Audit log: read and append only.
drop policy if exists audit_log_select_own on public.audit_log;
create policy audit_log_select_own on public.audit_log
  for select to authenticated
  using (public.bizdash_owns_business(business_id));

drop policy if exists audit_log_insert_own on public.audit_log;
create policy audit_log_insert_own on public.audit_log
  for insert to authenticated
  with check (public.bizdash_owns_business(business_id));

-- -----------------------------------------------------------------------------
-- 10. Privileges
-- -----------------------------------------------------------------------------
revoke all on public.suppliers from anon;
revoke all on public.supplier_debts from anon;
revoke all on public.supplier_payments from anon;
revoke all on public.supplier_debt_balances from anon;
revoke all on public.invoices from anon;
revoke all on public.invoice_items from anon;
revoke all on public.staff from anon;
revoke all on public.audit_log from anon;

grant select, insert, update on public.suppliers to authenticated;
grant select, insert, delete on public.supplier_debts to authenticated;
grant select on public.supplier_payments to authenticated;
grant select on public.supplier_debt_balances to authenticated;
grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert, delete on public.invoice_items to authenticated;
grant select, insert, update on public.staff to authenticated;
grant select, insert on public.audit_log to authenticated;

notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running
-- =============================================================================
-- 1. New tables have RLS enabled -> 7 rows, all rowsecurity = true
--    select relname, relrowsecurity from pg_class
--    where relname in (
--      'suppliers', 'supplier_debts', 'supplier_payments', 'invoices',
--      'invoice_items', 'staff', 'audit_log'
--    );
--
-- 2. Policies exist
--    select tablename, policyname, cmd from pg_policies
--    where tablename in (
--      'suppliers', 'supplier_debts', 'supplier_payments', 'invoices',
--      'invoice_items', 'staff', 'audit_log'
--    )
--    order by tablename, cmd;
--
-- 3. Cross-business isolation: signed in as another user, each select below
--    should return 0 rows:
--    select count(*) from public.suppliers;
--    select count(*) from public.supplier_debts;
--    select count(*) from public.invoices;
--    select count(*) from public.staff;
--    select count(*) from public.audit_log;
--
-- 4. Overpayment on a supplier bill is rejected:
--    select public.record_supplier_payment('<bill id>', 999999999);
--    -> ERROR: Payment exceeds the remaining balance of ...
-- =============================================================================
