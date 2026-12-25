-- =============================================================================
-- BizDash — Handoff next: low-stock threshold + receipt item snapshots
-- =============================================================================
-- What this adds:
--   1. products.low_stock_threshold (nullable). NULL means "use the app default
--      of 5". Existing product rows are NOT changed.
--   2. transactions.item_name and transactions.unit_price (nullable). New
--      sales store the product name and price at sale time, so editing a
--      product later does not rewrite old receipts. Existing rows stay NULL
--      and the app falls back to the linked product.
--   3. record_sale(...) updated to save those two snapshot fields.
--   4. Indexes used by the daily briefing and reorder suggestions.
--
-- Design rules honoured:
--   * No existing row is updated, deleted, or back-filled.
--   * RLS policies are not weakened or disabled.
--   * Safe to run after the customer-debts, cash-close and prelaunch
--     migrations. It also creates bizdash_owns_business if it is missing.
--
-- How to apply: paste this whole file into Supabase SQL Editor and run once.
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
-- 1. Product low-stock threshold
-- -----------------------------------------------------------------------------
alter table public.products
  add column if not exists low_stock_threshold integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_low_stock_threshold_valid'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_low_stock_threshold_valid
      check (
        low_stock_threshold is null
        or (low_stock_threshold >= 0 and low_stock_threshold <= 100000)
      )
      not valid;
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Receipt item snapshot columns
-- -----------------------------------------------------------------------------
alter table public.transactions
  add column if not exists item_name text;
alter table public.transactions
  add column if not exists unit_price numeric(14, 2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'transactions_unit_price_valid'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_unit_price_valid
      check (unit_price is null or (unit_price > 0 and unit_price <= 1000000000000))
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'transactions_item_name_length'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_item_name_length
      check (item_name is null or char_length(btrim(item_name)) between 1 and 120)
      not valid;
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 3. record_sale(...) with item snapshot
-- -----------------------------------------------------------------------------
create or replace function public.record_sale(
  p_business_id uuid,
  p_amount numeric default null,
  p_product_id uuid default null,
  p_quantity integer default null,
  p_created_at timestamptz default now(),
  p_payment_method text default 'cash'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products;
  v_amount numeric(14, 2);
  v_qty integer;
  v_item_name text;
  v_unit_price numeric(14, 2);
  v_tx_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'You must be signed in to record a sale'
      using errcode = '28000';
  end if;

  if p_business_id is null
     or not public.bizdash_owns_business(p_business_id) then
    raise exception 'You are not allowed to record a sale for this business'
      using errcode = '42501';
  end if;

  if p_payment_method is not null
     and p_payment_method not in (
       'cash', 'mpesa', 'mixx', 'airtel', 'halopesa', 'bank', 'other'
     ) then
    raise exception 'Invalid payment method' using errcode = '22023';
  end if;

  if p_product_id is not null then
    if p_quantity is null or p_quantity < 1 or p_quantity > 100000 then
      raise exception 'Quantity must be a whole number between 1 and 100000'
        using errcode = '22023';
    end if;

    -- FOR UPDATE locks the product row so two sales at the same time cannot
    -- both pass the stock check.
    select * into v_product
    from public.products
    where id = p_product_id
      and business_id = p_business_id
    for update;

    if not found then
      raise exception 'Product not found' using errcode = 'P0002';
    end if;

    if coalesce(v_product.price, 0) <= 0 then
      raise exception 'Product has no valid price' using errcode = '22023';
    end if;

    if coalesce(v_product.stock, 0) < p_quantity then
      raise exception 'Not enough stock for this sale' using errcode = '22023';
    end if;

    v_qty := p_quantity;
    v_amount := round(v_product.price * v_qty, 2);
    v_item_name := nullif(left(btrim(coalesce(v_product.name, '')), 120), '');
    v_unit_price := round(v_product.price, 2);

    update public.products
    set stock = stock - v_qty
    where id = p_product_id
      and business_id = p_business_id;
  else
    if p_amount is null
       or p_amount <= 0
       or p_amount > 1000000000000 then
      raise exception 'Sale amount must be greater than zero'
        using errcode = '22023';
    end if;

    v_qty := null;
    v_amount := round(p_amount, 2);
    v_item_name := null;
    v_unit_price := null;
  end if;

  insert into public.transactions (
    business_id, type, amount, product_id, quantity, created_at,
    payment_method, item_name, unit_price
  )
  values (
    p_business_id,
    'sale',
    v_amount,
    p_product_id,
    v_qty,
    coalesce(p_created_at, now()),
    p_payment_method,
    v_item_name,
    v_unit_price
  )
  returning id into v_tx_id;

  return v_tx_id;
end;
$$;

revoke all on function public.record_sale(uuid, numeric, uuid, integer, timestamptz, text) from public;
grant execute on function public.record_sale(uuid, numeric, uuid, integer, timestamptz, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Indexes for briefing and reorder queries
-- -----------------------------------------------------------------------------
create index if not exists transactions_business_type_created_idx
  on public.transactions (business_id, type, created_at desc);
create index if not exists transactions_business_product_created_idx
  on public.transactions (business_id, product_id, created_at desc)
  where product_id is not null;

notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running
-- =============================================================================
-- 1. New columns exist and old rows are unchanged (NULL):
--    select count(*) from public.products where low_stock_threshold is not null;
--    select count(*) from public.transactions where item_name is not null;
--    -> 0 right after the migration
--
-- 2. record_sale stores the snapshot:
--    select public.record_sale(
--      '<your business id>', null, '<product id>', 1, now(), 'cash'
--    );
--    select item_name, unit_price from public.transactions order by created_at desc limit 1;
-- =============================================================================
