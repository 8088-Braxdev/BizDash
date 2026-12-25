-- BizDash — Product unit (piece, kilogram, sack, packet and more)
-- Lets shop owners record stock in the unit they count with, e.g. gunia 3 or
-- pakiti 12. The column is optional; the app falls back to "Piece" when it is
-- not set or the migration has not been run yet.

begin;

alter table public.products
  add column if not exists unit text;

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
end
$$;

notify pgrst, 'reload schema';

commit;
