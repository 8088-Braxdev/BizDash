-- BizDash — Product unit and bigger pack unit (e.g. 1 Carton = 12 Bottle)
-- Stock stays in the base unit. A product can also have one bigger unit with
-- its own size and price. Sales in the bigger unit reduce stock by the size.
-- The app falls back gracefully when this migration has not been run yet.

begin;

alter table public.products
  add column if not exists unit text;

alter table public.products
  add column if not exists pack_unit text,
  add column if not exists pack_size integer,
  add column if not exists pack_price numeric(14, 2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_unit_valid'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_unit_valid
      check (unit is null or char_length(unit) between 1 and 30)
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_pack_valid'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_pack_valid
      check (
        (pack_unit is null and pack_size is null and pack_price is null)
        or (
          pack_unit is not null
          and char_length(pack_unit) between 1 and 30
          and pack_size between 2 and 100000
          and pack_price > 0
        )
      )
      not valid;
  end if;
end
$$;

alter table public.transactions
  add column if not exists unit text;

-- -----------------------------------------------------------------------------
-- record_sale(...) now takes p_unit_size (base units in one sold unit).
-- The old 6-argument signature is dropped so calls are never ambiguous.
-- -----------------------------------------------------------------------------
drop function if exists public.record_sale(
  uuid, numeric, uuid, integer, timestamptz, text
);

create or replace function public.record_sale(
  p_business_id uuid,
  p_amount numeric default null,
  p_product_id uuid default null,
  p_quantity integer default null,
  p_created_at timestamptz default now(),
  p_payment_method text default 'cash',
  p_unit_size integer default 1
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
  v_stock_qty bigint;
  v_item_name text;
  v_unit_price numeric(14, 2);
  v_unit_name text;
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

  if p_unit_size is null or p_unit_size < 1 or p_unit_size > 100000 then
    raise exception 'Invalid pack size' using errcode = '22023';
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

    if p_unit_size > 1 then
      if coalesce(v_product.pack_size, 0) <> p_unit_size
         or coalesce(v_product.pack_price, 0) <= 0
         or nullif(btrim(coalesce(v_product.pack_unit, '')), '') is null then
        raise exception 'Invalid pack size' using errcode = '22023';
      end if;
      v_unit_price := round(v_product.pack_price, 2);
      v_unit_name := nullif(left(btrim(v_product.pack_unit), 30), '');
      v_qty := p_quantity;
      v_stock_qty := p_quantity * p_unit_size;
    else
      if coalesce(v_product.price, 0) <= 0 then
        raise exception 'Product has no valid price' using errcode = '22023';
      end if;
      v_unit_price := round(v_product.price, 2);
      v_unit_name := nullif(left(btrim(coalesce(v_product.unit, '')), 30), '');
      v_qty := p_quantity;
      v_stock_qty := p_quantity;
    end if;

    if coalesce(v_product.stock, 0) < v_stock_qty then
      raise exception 'Not enough stock for this sale' using errcode = '22023';
    end if;

    v_amount := round(v_unit_price * v_qty, 2);
    v_item_name := nullif(left(btrim(coalesce(v_product.name, '')), 120), '');

    update public.products
    set stock = stock - v_stock_qty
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
    v_stock_qty := null;
    v_amount := round(p_amount, 2);
    v_item_name := null;
    v_unit_price := null;
    v_unit_name := null;
  end if;

  insert into public.transactions (
    business_id, type, amount, product_id, quantity, created_at,
    payment_method, item_name, unit_price, unit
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
    v_unit_price,
    v_unit_name
  )
  returning id into v_tx_id;

  return v_tx_id;
end;
$$;

revoke all on function public.record_sale(
  uuid, numeric, uuid, integer, timestamptz, text, integer
) from public;
grant execute on function public.record_sale(
  uuid, numeric, uuid, integer, timestamptz, text, integer
) to authenticated;

notify pgrst, 'reload schema';

commit;
