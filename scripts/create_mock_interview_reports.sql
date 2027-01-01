-- Persistent mock-interview report snapshots for side-by-side comparison.
-- Stores sanitized evaluation snapshots, tags, and owner-only private notes.
-- System prompts, raw secrets, and unrelated account data must never be stored here.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.mock_interview_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempt_id text NOT NULL
    CHECK (attempt_id ~ '^[A-Za-z0-9_-]{8,80}$'),
  topic text NOT NULL CHECK (char_length(btrim(topic)) BETWEEN 1 AND 160),
  difficulty text NOT NULL DEFAULT 'Intermediate'
    CHECK (char_length(btrim(difficulty)) BETWEEN 1 AND 40),
  overall_score integer NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
  category_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  strengths jsonb NOT NULL DEFAULT '[]'::jsonb,
  weaknesses jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai_feedback text NOT NULL DEFAULT '' CHECK (char_length(ai_feedback) <= 4000),
  question_count integer NOT NULL DEFAULT 0 CHECK (question_count >= 0 AND question_count <= 200),
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  private_notes text NOT NULL DEFAULT '' CHECK (char_length(private_notes) <= 2000),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, attempt_id)
);

CREATE INDEX IF NOT EXISTS idx_mock_interview_reports_user_completed
  ON public.mock_interview_reports(user_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_mock_interview_reports_user_topic
  ON public.mock_interview_reports(user_id, topic, completed_at DESC);

ALTER TABLE public.mock_interview_reports ENABLE ROW LEVEL SECURITY;

-- Owner-only access across all operations; anonymous users have no access.
REVOKE ALL ON TABLE public.mock_interview_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_interview_reports TO authenticated;

DROP POLICY IF EXISTS "Users can read own interview reports" ON public.mock_interview_reports;
CREATE POLICY "Users can read own interview reports"
  ON public.mock_interview_reports FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own interview reports" ON public.mock_interview_reports;
CREATE POLICY "Users can insert own interview reports"
  ON public.mock_interview_reports FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own interview reports" ON public.mock_interview_reports;
CREATE POLICY "Users can update own interview reports"
  ON public.mock_interview_reports FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own interview reports" ON public.mock_interview_reports;
CREATE POLICY "Users can delete own interview reports"
  ON public.mock_interview_reports FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
