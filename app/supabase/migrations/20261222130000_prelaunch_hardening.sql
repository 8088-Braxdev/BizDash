-- =============================================================================
-- BizDash — Pre-launch hardening (premium guard, product limit, record_sale)
-- =============================================================================
-- What this adds:
--   1. Premium columns on businesses/profiles can only be changed by the
--      server (service_role / SQL editor), never by a signed-in browser.
--   2. Free plan product limit (10) is enforced by the database, not only UI.
--   3. record_sale(...) writes a sale and decreases stock atomically, using
--      the product price stored in the database (not the price sent by client).
--   4. Check constraints for transactions/products (NOT VALID: old rows are
--      not scanned or changed, new writes are checked).
--
-- Design rules honoured:
--   * Existing rows are NOT updated, deleted, or back-filled.
--   * RLS policies on existing tables are NOT weakened or disabled.
--   * Premium activation flow is unchanged; admins using service_role or the
--     SQL editor can still set is_premium / premium_expires_at.
--
-- How to apply: paste the whole file into Supabase SQL Editor and run once.
-- It runs inside a transaction, so a failure leaves the database unchanged.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Guard premium columns (businesses + profiles)
-- -----------------------------------------------------------------------------
-- Direct REST calls from a signed-in user cannot grant themselves Premium.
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

-- -----------------------------------------------------------------------------
-- 2. Free product limit (10) enforced by the database
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER so the count sees all products of this business even if
-- the caller's RLS would hide some. It only counts rows; it returns no data.
-- Checks the JWT role: authenticated/anon are limited, service_role/SQL editor
-- are not.
create or replace function public.bizdash_enforce_product_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
  v_is_premium boolean;
begin
  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  );

  if v_jwt_role in ('authenticated', 'anon') then
    select
      (b.is_premium is true
       and b.premium_expires_at is not null
       and b.premium_expires_at > now())
    into v_is_premium
    from public.businesses b
    where b.id = new.business_id;

    if not coalesce(v_is_premium, false) then
      if (select count(*)
          from public.products p
          where p.business_id = new.business_id) >= 10 then
        raise exception 'Free accounts can save 10 products. Upgrade to Premium for unlimited products.'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists products_enforce_free_limit on public.products;
create trigger products_enforce_free_limit
  before insert on public.products
  for each row execute function public.bizdash_enforce_product_limit();

-- -----------------------------------------------------------------------------
-- 3. Atomic sale + stock write, server-side price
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
  end if;

  insert into public.transactions (
    business_id, type, amount, product_id, quantity, created_at, payment_method
  )
  values (
    p_business_id,
    'sale',
    v_amount,
    p_product_id,
    v_qty,
    coalesce(p_created_at, now()),
    p_payment_method
  )
  returning id into v_tx_id;

  return v_tx_id;
end;
$$;

revoke all on function public.record_sale(uuid, numeric, uuid, integer, timestamptz, text) from public;
grant execute on function public.record_sale(uuid, numeric, uuid, integer, timestamptz, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Check constraints (NOT VALID = old rows untouched, new rows checked)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'transactions_amount_positive'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_amount_positive
      check (amount > 0 and amount <= 1000000000000)
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'transactions_type_valid'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_type_valid
      check (type in ('sale', 'expense'))
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'transactions_quantity_valid'
      and conrelid = 'public.transactions'::regclass
  ) then
    alter table public.transactions
      add constraint transactions_quantity_valid
      check (
        quantity is null
        or (quantity > 0
            and quantity::numeric = trunc(quantity::numeric))
      )
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_price_positive'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_price_positive
      check (price > 0 and price <= 1000000000000)
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_stock_nonnegative'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_stock_nonnegative
      check (
        stock >= 0
        and stock::numeric = trunc(stock::numeric)
      )
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_name_length'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_name_length
      check (char_length(btrim(name)) between 1 and 120)
      not valid;
  end if;
end
$$;

-- Speed up the product limit count.
create index if not exists products_business_idx
  on public.products (business_id);

notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Verify after running (examples; run while signed in as a normal user)
-- =============================================================================
-- 1. Premium fields are protected (should fail with "Premium fields..."):
--    update public.businesses set is_premium = true where user_id = auth.uid();
--
-- 2. Free product limit is enforced after 10 products (11th insert should fail):
--    insert into public.products (business_id, name, price, stock)
--    values ('<your business id>', 'Test item', 1000, 1);
--
-- 3. record_sale uses the database price and decreases stock atomically:
--    select public.record_sale(
--      '<your business id>', null, '<product id>', 2, now(), 'cash'
--    );
--
-- 4. Constraints exist (convalidated may be false because of NOT VALID):
--    select conname, convalidated from pg_constraint
--    where conname in (
--      'transactions_amount_positive', 'transactions_type_valid',
--      'transactions_quantity_valid', 'products_price_positive',
--      'products_stock_nonnegative', 'products_name_length'
--    );
-- =============================================================================
