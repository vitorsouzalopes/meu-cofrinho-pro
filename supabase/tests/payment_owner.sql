-- Run against a local or staging database containing only test data.
begin;

insert into auth.users (id, email) values
  ('eca00000-0000-4000-8000-000000000005', 'payment-owner-a@example.test'),
  ('eca00000-0000-4000-8000-000000000006', 'payment-owner-b@example.test');

insert into public.accounts (id, user_id, name, bank, account_type, amount, start_date, month_year) values
  ('eca00000-0000-4000-8000-000000000015', 'eca00000-0000-4000-8000-000000000005',
   'Conta A', 'Despesa', 'Outros', 10, '2027-01-01', '2027-01'),
  ('eca00000-0000-4000-8000-000000000016', 'eca00000-0000-4000-8000-000000000006',
   'Conta B', 'Despesa', 'Outros', 10, '2027-01-01', '2027-01');

insert into public.debts (id, user_id, nome) values
  ('eca00000-0000-4000-8000-000000000025', 'eca00000-0000-4000-8000-000000000005', 'Dívida A'),
  ('eca00000-0000-4000-8000-000000000026', 'eca00000-0000-4000-8000-000000000006', 'Dívida B');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'eca00000-0000-4000-8000-000000000005', true);

do $$
declare
  owned_account constant uuid := 'eca00000-0000-4000-8000-000000000015';
  other_account constant uuid := 'eca00000-0000-4000-8000-000000000016';
  owned_debt constant uuid := 'eca00000-0000-4000-8000-000000000025';
  other_debt constant uuid := 'eca00000-0000-4000-8000-000000000026';
  account_payment_id uuid;
  debt_payment_id uuid;
begin
  insert into public.account_payments (user_id, account_id, month_year, amount)
  values (auth.uid(), owned_account, '2027-01', 10) returning id into account_payment_id;

  insert into public.debt_payments (user_id, debt_id, valor_pago)
  values (auth.uid(), owned_debt, 10) returning id into debt_payment_id;

  update public.account_payments set amount = 8 where id = account_payment_id;
  update public.debt_payments set valor_pago = 8 where id = debt_payment_id;

  if not exists (select 1 from public.account_payments where id = account_payment_id and amount = 8)
     or not exists (select 1 from public.debt_payments where id = debt_payment_id and valor_pago = 8) then
    raise exception 'Could not update payments owned by the current user.';
  end if;

  begin
    insert into public.account_payments (user_id, account_id, month_year, amount)
    values (auth.uid(), other_account, '2027-02', 10);
    raise exception 'Account payment accepted a different owner.';
  exception when foreign_key_violation then
    null;
  end;

  begin
    update public.account_payments set account_id = other_account where id = account_payment_id;
    raise exception 'Account payment update accepted a different owner.';
  exception when foreign_key_violation then
    null;
  end;

  begin
    insert into public.debt_payments (user_id, debt_id, valor_pago)
    values (auth.uid(), other_debt, 10);
    raise exception 'Debt payment accepted a different owner.';
  exception when foreign_key_violation then
    null;
  end;

  begin
    update public.debt_payments set debt_id = other_debt where id = debt_payment_id;
    raise exception 'Debt payment update accepted a different owner.';
  exception when foreign_key_violation then
    null;
  end;
end;
$$;

rollback;
