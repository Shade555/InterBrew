-- Shareable, server-issued verified certificates and immutable audit trail.
-- Run after scripts/create_learning_tables.sql, scripts/create_challenge_tables.sql,
-- scripts/create_user_module_progress_table.sql, scripts/create_user_ai_reports_table.sql,
-- scripts/create_collections_support_tables.sql, and scripts/create_performance_analytics.sql.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.verified_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  certificate_code text NOT NULL UNIQUE
    CHECK (certificate_code ~ '^IB-[A-F0-9]{32}$'),
  rule_key text NOT NULL
    CHECK (rule_key IN (
      'course-module-foundations',
      'challenge-problem-solver',
      'learning-path-collections',
      'learning-path-architect',
      'mock-interview-readiness'
    )),
  category text NOT NULL
    CHECK (category IN ('course', 'challenge', 'learning_path', 'mock_interview')),
  title text NOT NULL,
  recipient_name text NOT NULL,
  issuer text NOT NULL DEFAULT 'InterBrew',
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revocation_reason text,
  payload_version integer NOT NULL DEFAULT 1,
  payload_json jsonb NOT NULL,
  signature text NOT NULL CHECK (signature ~ '^[a-f0-9]{64}$'),
  evidence_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR expires_at > issued_at),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at),
  UNIQUE (user_id, rule_key)
);

CREATE TABLE IF NOT EXISTS public.certificate_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL REFERENCES public.verified_certificates(id) ON DELETE CASCADE,
  certificate_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('issued', 'revoked', 'downloaded')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verified_certificates_user_issued
  ON public.verified_certificates(user_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_verified_certificates_code
  ON public.verified_certificates(certificate_code);
CREATE INDEX IF NOT EXISTS idx_certificate_audit_events_cert_created
  ON public.certificate_audit_events(certificate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_certificate_audit_events_owner
  ON public.certificate_audit_events(certificate_owner_id, created_at DESC);

ALTER TABLE public.verified_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_audit_events ENABLE ROW LEVEL SECURITY;

-- Restrict browser roles strictly to read-only access on their own records.
-- All issuance, revocation, and audit writes must execute on the server via
-- the service-role client after validating eligibility and ownership.
-- Public verification runs through the server API/page so non-owners cannot
-- enumerate records or read private columns (user_id, revocation_reason, evidence_snapshot).
REVOKE ALL ON TABLE public.verified_certificates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.verified_certificates TO authenticated;

REVOKE ALL ON TABLE public.certificate_audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.certificate_audit_events TO authenticated;

DROP POLICY IF EXISTS "Owners can read own verified certificates" ON public.verified_certificates;
CREATE POLICY "Owners can read own verified certificates"
  ON public.verified_certificates FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owners can read own certificate audit events" ON public.certificate_audit_events;
CREATE POLICY "Owners can read own certificate audit events"
  ON public.certificate_audit_events FOR SELECT
  TO authenticated
  USING (auth.uid() = certificate_owner_id);
