-- Run against a local or staging database containing only synthetic data.
-- Any nonzero result needs reconciliation before validating the owner constraints.
begin transaction read only;

select 'account_payments' as relation, count(*) as invalid_links
from public.account_payments as payment
where not exists (
  select 1
  from public.accounts as account
  where account.id = payment.account_id
    and account.user_id = payment.user_id
)
union all
select 'debt_payments', count(*)
from public.debt_payments as payment
where not exists (
  select 1
  from public.debts as debt
  where debt.id = payment.debt_id
    and debt.user_id = payment.user_id
);

rollback;
