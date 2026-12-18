-- Row Level Security for public.user_dashboards, the table behind the main
-- dashboard UI (dashboard.tsx, TopNav, lib/streak.js, profile and lesson pages).
--
-- These policies limit signed-in users to their own row, which is all the app
-- needs (it reads, updates and upserts the row for the current user only).
--
-- Run after create_dashboard_table.sql. The signup trigger in
-- create_user_dashboard_trigger.sql runs as the table owner and the seed
-- script uses the service-role key, so neither is affected.

ALTER TABLE public.user_dashboards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own dashboard" ON public.user_dashboards;
CREATE POLICY "Users can read own dashboard"
  ON public.user_dashboards FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own dashboard" ON public.user_dashboards;
CREATE POLICY "Users can insert own dashboard"
  ON public.user_dashboards FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own dashboard" ON public.user_dashboards;
CREATE POLICY "Users can update own dashboard"
  ON public.user_dashboards FOR UPDATE
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
