begin;

alter table public.debt_payments
  add column if not exists month_year varchar(7);

create unique index if not exists debt_payments_debt_month_uidx
  on public.debt_payments (debt_id, month_year)
  where month_year is not null and tipo_pagamento = 'parcela';

create function public.pay_debt_installment(
  p_debt_id uuid,
  p_month_year text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_debt public.debts%rowtype;
  v_amount numeric;
  v_paid_at timestamptz := now();
  v_paid_on date := (v_paid_at at time zone 'America/Sao_Paulo')::date;
  v_balance numeric;
begin
  if v_user_id is null then
    raise exception 'Faça login para registrar o pagamento.' using errcode = '42501';
  end if;

  if p_month_year is null or p_month_year !~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$' then
    raise exception 'Mês de referência inválido.' using errcode = '22023';
  end if;

  select debt.*
  into v_debt
  from public.debts debt
  where debt.id = p_debt_id and debt.user_id = v_user_id
  for update;

  if not found then
    raise exception 'Dívida indisponível para pagamento.' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.debt_payments payment
    where payment.debt_id = p_debt_id
      and payment.user_id = v_user_id
      and payment.tipo_pagamento = 'parcela'
      and payment.valor_pago > 0
      and coalesce(payment.month_year, to_char(payment.data_pagamento, 'YYYY-MM')) = p_month_year
  ) then
    return false;
  end if;

  v_balance := coalesce(v_debt.valor_restante, v_debt.valor_total);
  v_amount := least(v_debt.parcela_mensal, v_balance);
  if v_amount is null or v_amount <= 0 then
    raise exception 'A dívida precisa ter saldo e parcela positivos.' using errcode = '22023';
  end if;

  insert into public.debt_payments (
    user_id, debt_id, valor_pago, data_pagamento, month_year,
    tipo_pagamento, parcelas_quitadas
  ) values (v_user_id, p_debt_id, v_amount, v_paid_on, p_month_year, 'parcela', 1);

  update public.debts
  set valor_restante = v_balance - v_amount,
      parcelas_restantes = case
        when v_balance = v_amount then 0
        when v_debt.parcelas_restantes is null then null
        else greatest(v_debt.parcelas_restantes - 1, 0)
      end,
      updated_at = v_paid_at
  where id = p_debt_id and user_id = v_user_id;

  insert into public.accounts (
    user_id, name, amount, billing_type, due_day, account_type,
    account_category, bank, month_year, start_date, is_template, paid, paid_at
  ) values (
    v_user_id, v_debt.nome, v_amount, 'debt', v_debt.dia_vencimento, 'Dívida',
    'expense', 'Dívida', p_month_year, v_paid_on, false, true, v_paid_at
  );

  return true;
end;
$$;

revoke all on function public.pay_debt_installment(uuid, text) from public, anon;
grant execute on function public.pay_debt_installment(uuid, text) to authenticated;

commit;
