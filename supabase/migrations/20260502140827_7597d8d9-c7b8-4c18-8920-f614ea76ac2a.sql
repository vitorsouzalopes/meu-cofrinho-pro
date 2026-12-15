BEGIN;

-- Keep the source account ID as a link to the original template and payments.
ALTER TABLE public.debts ADD COLUMN IF NOT EXISTS account_id uuid;

-- Migra dívidas existentes de accounts (apenas templates) para debts
INSERT INTO public.debts (
  user_id, nome, tipo, valor_total, valor_restante,
  parcela_mensal, total_parcelas, parcelas_restantes,
  juros_mensal, dia_vencimento, account_id
)
SELECT
  a.user_id,
  a.name,
  'credito',
  COALESCE(a.amount, 0) * COALESCE(a.remaining_months, 1),
  COALESCE(a.amount, 0) * COALESCE(a.remaining_months, 1),
  COALESCE(a.amount, 0),
  a.remaining_months,
  a.remaining_months,
  0,
  COALESCE(a.due_day, 1),
  a.id
FROM public.accounts a
WHERE a.billing_type = 'debt'
  AND a.is_template = true
  AND NOT EXISTS (
    SELECT 1 FROM public.debts d WHERE d.account_id = a.id AND d.user_id = a.user_id
  );

-- Retire only the templates represented in debts. Keep their IDs, linked
-- payments and month-specific child accounts intact for the financial history.
-- A retired template has no month, so it cannot be listed as a monthly entry.
UPDATE public.accounts AS source
SET is_template = false,
    month_year = NULL
WHERE source.billing_type = 'debt'
  AND source.is_template = true
  AND EXISTS (
    SELECT 1 FROM public.debts AS debt
    WHERE debt.account_id = source.id AND debt.user_id = source.user_id
  );

-- Índice
CREATE INDEX IF NOT EXISTS debts_user_id_idx ON public.debts(user_id);

COMMIT;
