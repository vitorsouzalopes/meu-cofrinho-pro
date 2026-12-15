\set ON_ERROR_STOP on

-- Minimal fixture for the selected migrations. Supabase services and their
-- extensions are outside the scope of this database-only CI job.
do $$
begin
  if current_database() <> 'cofrinho_ci' or to_regnamespace('auth') is not null then
    raise exception 'This suite requires a fresh cofrinho_ci database.';
  end if;
end;
$$;

create role anon;
create role authenticated;
create role service_role bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb,
  raw_app_meta_data jsonb
);

create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null
);
alter table storage.objects enable row level security;

create function storage.foldername(name text) returns text[] language sql immutable as $$
  select parts[1:cardinality(parts) - 1] from (select string_to_array(name, '/') as parts) as parsed
$$;

grant usage on schema auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to anon, authenticated, service_role;

\ir ../migrations/20260324172549_fad8200e-905e-4899-b43b-631af3322d97.sql
\ir ../migrations/20260325160531_9fd0c3e2-8f0a-4f87-b9df-0830c288e373.sql
\ir ../migrations/20260327140432_fce6df0a-4718-4ace-bac1-eb804ac82313.sql
\ir ../migrations/20260327150000_add_recurring_expenses_and_telegram.sql
\ir ../migrations/20260328100000_add_accounts_and_investments.sql
\ir ../migrations/20260328103000_add_account_category_to_accounts.sql
\ir ../migrations/20260328114000_ensure_investments_table_exists.sql
\ir ../migrations/20260401144255_3141cfac-3687-4c4c-bcfa-94f027c2f345.sql
\ir ../migrations/20260420000000_add_account_payments_and_storage.sql
\ir ../migrations/20260420110000_add_extra_income_and_push.sql
\ir ../migrations/20260422170000_add_debt_columns_to_accounts.sql
\ir ../migrations/20260422201800_refactor_account_templates.sql
\ir ../migrations/20260424143706_make_month_year_nullable.sql
\echo Seeding financial history before replaying the legacy migrations

insert into auth.users (id, email) values
  ('eca00000-0000-4000-8000-000000000030', 'legacy-audit@example.test');

insert into public.extra_income (id, user_id, description, amount, month_year) values
  ('eca00000-0000-4000-8000-000000000031', 'eca00000-0000-4000-8000-000000000030',
   'Synthetic income', 50, '2027-01');

create view public.ci_extra_income_dependency as
select id from public.extra_income;

insert into public.accounts (id, user_id, name, billing_type, amount, is_template, month_year, remaining_months) values
  ('eca00000-0000-4000-8000-000000000032', 'eca00000-0000-4000-8000-000000000030',
   'Synthetic debt', 'debt', 50, true, null, 2),
  ('eca00000-0000-4000-8000-000000000033', 'eca00000-0000-4000-8000-000000000030',
   'Synthetic installment', 'debt', 50, false, '2027-01', null);

update public.accounts
set parent_id = 'eca00000-0000-4000-8000-000000000032', paid = true
where id = 'eca00000-0000-4000-8000-000000000033';

insert into public.account_payments (account_id, user_id, month_year, amount) values
  ('eca00000-0000-4000-8000-000000000033', 'eca00000-0000-4000-8000-000000000030', '2027-01', 50);

\ir ../migrations/20260501142026_f5bb72dc-2555-4e6a-8fe5-aeffd99139eb.sql
\ir ../migrations/20260501142625_eff188be-2300-4359-85cb-d3b6d26910c6.sql
\ir ../migrations/20260501144249_0fcb59b5-f5bf-4b1a-b7f8-9997a3c121df.sql
\ir ../migrations/20260502140827_7597d8d9-c7b8-4c18-8920-f614ea76ac2a.sql

\echo Checking that financial history and dependencies survived

do $$
begin
  if not exists (
    select 1 from public.ci_extra_income_dependency
    where id = 'eca00000-0000-4000-8000-000000000031'
  ) or not exists (
    select 1 from public.extra_income
    where id = 'eca00000-0000-4000-8000-000000000031' and amount = 50
  ) then
    raise exception 'The extra income migration lost existing financial history.';
  end if;

  if not exists (
    select 1
    from public.accounts source
    join public.debts debt on debt.account_id = source.id and debt.user_id = source.user_id
    join public.accounts installment on installment.parent_id = source.id
    join public.account_payments payment on payment.account_id = installment.id
    where source.id = 'eca00000-0000-4000-8000-000000000032'
      and not source.is_template and source.month_year is null
      and installment.id = 'eca00000-0000-4000-8000-000000000033'
      and installment.paid and payment.amount = 50
  ) then
    raise exception 'The debt migration lost an installment, its payment or its source link.';
  end if;
end;
$$;

\ir ../migrations/20260601200752_ff01c6a2-8e16-41a4-a5d7-de29b883bf1c.sql
\ir ../migrations/20260713134958_d552fb8d-302f-4f2a-a15d-8f4f5793043c.sql
\ir ../migrations/20270108000000_protect_profile_premium.sql
\ir ../migrations/20270109000000_remove_signup_admin_assignment.sql
\ir ../migrations/20270110000000_enforce_payment_owner.sql
\ir ../migrations/20270111000000_require_validated_receipt_upload.sql
\ir ../migrations/20270112000000_limit_notification_events.sql

\echo Testing Premium access
\ir profile_premium.sql
\echo Testing signup roles
\ir signup_roles.sql
\echo Testing payment ownership
\ir payment_owner.sql
\echo Testing notification quota
\ir notification_event_quota.sql

\echo Testing receipt storage policies
begin;

insert into storage.objects (bucket_id, name) values
  ('receipts', 'receipts/eca00000-0000-4000-8000-000000000010/existing.pdf');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'eca00000-0000-4000-8000-000000000010', true);

do $$
begin
  if not exists (select 1 from storage.objects where name = 'receipts/eca00000-0000-4000-8000-000000000010/existing.pdf') then
    raise exception 'The owner lost access to a previously uploaded receipt.';
  end if;

  begin
    insert into storage.objects (bucket_id, name) values
      ('receipts', 'receipts/eca00000-0000-4000-8000-000000000010/new.pdf');
    raise exception 'An authenticated client could upload a receipt directly.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
