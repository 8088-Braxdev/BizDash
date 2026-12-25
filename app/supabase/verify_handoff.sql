-- =============================================================================
-- BizDash — Full handoff verification (read-only checks)
-- =============================================================================
-- Run this whole file in Supabase SQL Editor. Every query only reads metadata
-- or a sample row; nothing is changed. Run part B while signed in as a normal
-- app user (or compare results in the app's Database health panel).
-- =============================================================================

-- A. RLS must be enabled on every app table.
-- Expected: every row has rowsecurity = true.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'v')
  and c.relname in (
    'businesses', 'profiles', 'products', 'transactions', 'notifications',
    'customers', 'debts', 'debt_payments', 'cash_closes',
    'suppliers', 'supplier_debts', 'supplier_payments',
    'invoices', 'invoice_items', 'staff', 'audit_log'
  )
order by c.relname;

-- B. Policies on the new tables.
-- Expected: SELECT/INSERT policies exist for all; audit_log has no UPDATE or
-- DELETE; staff/suppliers have no DELETE; supplier_payments has SELECT only.
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in (
    'customers', 'debts', 'debt_payments', 'cash_closes',
    'suppliers', 'supplier_debts', 'supplier_payments',
    'invoices', 'invoice_items', 'staff', 'audit_log'
  )
order by tablename, cmd, policyname;

-- C. Tables and views exist.
-- Expected: 13 rows.
select table_name, table_type
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'customers', 'debts', 'debt_payments', 'debt_balances', 'cash_closes',
    'suppliers', 'supplier_debts', 'supplier_payments',
    'supplier_debt_balances', 'invoices', 'invoice_items', 'staff', 'audit_log'
  )
order by table_name;

-- D. Required columns exist.
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'customers' and column_name in ('is_active', 'note'))
    or (table_name = 'products' and column_name = 'low_stock_threshold')
    or (table_name = 'transactions' and column_name in ('payment_method', 'item_name', 'unit_price'))
    or (table_name = 'staff' and column_name in ('role', 'is_active'))
    or (table_name = 'audit_log' and column_name in ('actor_name', 'action', 'detail'))
  )
order by table_name, column_name;

-- E. Functions exist and are executable by authenticated users only.
-- Expected: 3 functions, anon = false for execute.
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_run,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_run
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('record_sale', 'record_debt_payment', 'record_supplier_payment')
order by p.proname;

-- F. New tables must have NO anonymous grants.
-- Expected: 0 rows.
select table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee = 'anon'
  and table_name in (
    'customers', 'debts', 'debt_payments', 'debt_balances', 'cash_closes',
    'suppliers', 'supplier_debts', 'supplier_payments',
    'supplier_debt_balances', 'invoices', 'invoice_items', 'staff', 'audit_log'
  );

-- G. Cross-user isolation check (run from the app or SQL editor):
-- Replace the email below with a second, unrelated account's email. The row
-- count should be 0 for that user's business data if RLS is working.
-- select count(*) from public.customers
-- where business_id in (select id from public.businesses where user_id = (select id from auth.users where email = 'other@example.com'));
