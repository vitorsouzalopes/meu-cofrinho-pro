
-- Extend the accounts table created by the March migration.
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS account_category VARCHAR NOT NULL DEFAULT 'expense',
  ADD COLUMN IF NOT EXISTS billing_type VARCHAR NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS due_day INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS month_year VARCHAR,
  ADD COLUMN IF NOT EXISTS paid BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ALTER COLUMN bank SET DEFAULT 'Despesa',
  ALTER COLUMN account_type SET DEFAULT 'Outros',
  ALTER COLUMN start_date SET DEFAULT CURRENT_DATE;

UPDATE public.accounts
SET month_year = to_char(start_date, 'YYYY-MM')
WHERE month_year IS NULL;

ALTER TABLE public.accounts ALTER COLUMN month_year SET NOT NULL;

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own accounts" ON public.accounts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can create own accounts" ON public.accounts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own accounts" ON public.accounts FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own accounts" ON public.accounts FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Keep the existing investments table and its ownership constraints.
ALTER TABLE public.investments
  ALTER COLUMN bank SET DEFAULT 'Itaú',
  ALTER COLUMN investment_type SET DEFAULT 'CDB',
  ALTER COLUMN start_date SET DEFAULT CURRENT_DATE;

ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own investments" ON public.investments FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can create own investments" ON public.investments FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own investments" ON public.investments FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own investments" ON public.investments FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- The March migration already created telegram_config and its ownership policies.

-- Add missing columns to expenses table
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS type VARCHAR DEFAULT 'unique';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS frequency VARCHAR;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS due_date INTEGER;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS next_due_date DATE;
