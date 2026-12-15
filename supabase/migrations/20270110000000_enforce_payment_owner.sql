begin;

-- Each payment must reference a parent owned by the same user.
create unique index accounts_id_user_id_uidx on public.accounts (id, user_id);
create unique index debts_id_user_id_uidx on public.debts (id, user_id);

-- Enforce new or changed relationships now. Reconcile historical rows before
-- validating these constraints in an existing database.
alter table public.account_payments
  add constraint account_payments_account_owner_fkey
  foreign key (account_id, user_id)
  references public.accounts (id, user_id)
  on delete cascade
  not valid;

alter table public.debt_payments
  add constraint debt_payments_debt_owner_fkey
  foreign key (debt_id, user_id)
  references public.debts (id, user_id)
  on delete cascade
  not valid;

commit;
