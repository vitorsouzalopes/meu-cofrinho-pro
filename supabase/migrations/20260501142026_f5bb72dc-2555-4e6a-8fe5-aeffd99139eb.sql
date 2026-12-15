
-- Preserve extra_income and its dependencies when the April migration ran.
CREATE TABLE IF NOT EXISTS public.extra_income (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  description text NOT NULL,
  amount numeric NOT NULL,
  month_year varchar(7) NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.extra_income ENABLE ROW LEVEL SECURITY;

-- Replace the earlier ownership policies with the authenticated-only versions.
DROP POLICY IF EXISTS "Users can view their own extra income" ON public.extra_income;
DROP POLICY IF EXISTS "Users can insert their own extra income" ON public.extra_income;
DROP POLICY IF EXISTS "Users can update their own extra income" ON public.extra_income;
DROP POLICY IF EXISTS "Users can delete their own extra income" ON public.extra_income;

CREATE POLICY "Users can read own extra income" ON public.extra_income FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own extra income" ON public.extra_income FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own extra income" ON public.extra_income FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own extra income" ON public.extra_income FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Criar tabela goals (não existia no banco, apenas nos types)
CREATE TABLE IF NOT EXISTS public.goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  target_amount numeric NOT NULL,
  monthly_amount numeric NOT NULL DEFAULT 0,
  priority integer NOT NULL DEFAULT 0,
  is_auto boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own goals" ON public.goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own goals" ON public.goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own goals" ON public.goals FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own goals" ON public.goals FOR DELETE TO authenticated USING (auth.uid() = user_id);
