-- Create a user_dashboards table to store per-user dashboard data
-- Run this in Supabase SQL editor

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.user_dashboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  readiness_score jsonb DEFAULT '{}'::jsonb,
  streak integer DEFAULT 0,
  favourite_questions jsonb DEFAULT '[]'::jsonb,
  this_week jsonb DEFAULT '{}'::jsonb,
  graph_data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- one dashboard per user (user_id may be NULL for seeded/test rows)
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_dashboards_user_id ON public.user_dashboards(user_id);

ALTER TABLE public.user_dashboards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own dashboard" ON public.user_dashboards;
CREATE POLICY "Users can read own dashboard"
  ON public.user_dashboards
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own dashboard" ON public.user_dashboards;
CREATE POLICY "Users can insert own dashboard"
  ON public.user_dashboards
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own dashboard" ON public.user_dashboards;
CREATE POLICY "Users can update own dashboard"
  ON public.user_dashboards
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Optional foreign key to auth.users (requires proper privileges)
-- ALTER TABLE public.user_dashboards
--   ADD CONSTRAINT fk_user_dashboards_user FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
