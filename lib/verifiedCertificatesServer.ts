import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  buildPublicCertificateRecord,
  isValidCertificateCode,
  normalizeCertificateCode,
  normalizeRecipientName,
  verifyCertificateSignature,
  type CertificateMetrics,
  type PublicCertificateRecord,
} from "@/lib/verifiedCertificates";

export function getCertificateSigningSecret(): string | null {
  const secret = process.env.CERTIFICATE_SIGNING_SECRET;
  if (!secret || secret.trim().length < 16) return null;
  return secret;
}

export async function gatherUserCertificateEligibility(
  admin: SupabaseClient,
  userId: string,
): Promise<{ metrics: CertificateMetrics; recipientName: string }> {
  const [profileRes, moduleRes, collectionRes, leaderboardRes, perfRes, reportRes] =
    await Promise.all([
      admin.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
      admin
        .from("user_module_progress")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("completed", true),
      admin
        .from("user_collection_module_progress")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("completed", true),
      admin
        .from("leaderboard")
        .select("challenges_completed")
        .eq("user_id", userId),
      admin
        .from("performance_results")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("result_type", "challenge"),
      admin.from("user_ai_reports").select("score").eq("user_id", userId),
    ]);

  // If a core table isn't provisioned yet in a dev environment, fail loudly
  // rather than silently issuing unearned certificates.
  const firstError = [
    profileRes.error,
    moduleRes.error,
    collectionRes.error,
    leaderboardRes.error,
    perfRes.error,
    reportRes.error,
  ].find(Boolean);
  if (firstError) {
    throw new Error(`Could not verify certificate eligibility: ${firstError.message}`);
  }

  const leaderboardChallenges = (leaderboardRes.data ?? []).reduce(
    (sum, row) => sum + (Number(row.challenges_completed) || 0),
    0,
  );
  const perfChallenges = perfRes.count ?? 0;
  const scores = (reportRes.data ?? [])
    .map((row) => Number(row.score) || 0)
    .filter((score) => Number.isFinite(score) && score >= 0);

  return {
    recipientName: normalizeRecipientName(profileRes.data?.full_name),
    metrics: {
      completedModules: moduleRes.count ?? 0,
      completedCollectionModules: collectionRes.count ?? 0,
      completedChallenges: Math.max(leaderboardChallenges, perfChallenges),
      bestInterviewScore: scores.length ? Math.max(...scores) : 0,
      qualifiedInterviewReports: scores.filter((score) => score >= 70).length,
    },
  };
}

export function verifyStoredCertificateSignature(
  data: {
    certificate_code: string;
    rule_key: string;
    category: string;
    title: string;
    recipient_name: string;
    issuer: string;
    issued_at: string;
    expires_at: string | null;
    payload_version: number;
    payload_json?: Record<string, unknown> | null;
    signature: string;
  },
  secret: string | null,
): boolean | null {
  if (!secret) return null;
  const payloadMatches = data.payload_json
    ? verifyCertificateSignature(data.payload_json, data.signature, secret)
    : false;
  const columnsMatch = verifyCertificateSignature(
    {
      certificate_code: data.certificate_code,
      rule_key: data.rule_key,
      category: data.category,
      title: data.title,
      recipient_name: data.recipient_name,
      issuer: data.issuer,
      issued_at: data.issued_at,
      expires_at: data.expires_at,
      v: data.payload_version,
    },
    data.signature,
    secret,
  );
  return payloadMatches && columnsMatch;
}

export async function verifyCertificateByCode(
  rawCode: string,
): Promise<
  | { found: true; certificate: PublicCertificateRecord }
  | { found: false; reason: "invalid_code" | "not_found" }
> {
  const code = normalizeCertificateCode(rawCode);
  if (!isValidCertificateCode(code)) {
    return { found: false, reason: "invalid_code" };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("verified_certificates")
    .select(
      "certificate_code, rule_key, category, title, recipient_name, issuer, issued_at, expires_at, revoked_at, payload_version, payload_json, signature",
    )
    .eq("certificate_code", code)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not look up certificate: ${error.message}`);
  }
  if (!data) {
    return { found: false, reason: "not_found" };
  }

  const secret = getCertificateSigningSecret();
  const signatureValid = verifyStoredCertificateSignature(data, secret);

  const certificate = buildPublicCertificateRecord(data, { signatureValid });
  if (!certificate) {
    return { found: false, reason: "not_found" };
  }
  return { found: true, certificate };
}
