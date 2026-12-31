import type {
  CertificateCategory,
  CertificateMetrics,
  CertificateRule,
  CertificateStatus,
  EligibilityResult,
} from "./certificateRules";

export interface CanonicalCertificatePayload {
  category: CertificateCategory;
  certificate_code: string;
  expires_at: string | null;
  issued_at: string;
  issuer: string;
  recipient_name: string;
  rule_key: string;
  title: string;
  v: number;
}

export interface StoredCertificateRecord {
  id?: string;
  user_id: string;
  certificate_code: string;
  rule_key: string;
  category: string;
  title: string;
  recipient_name: string;
  issuer: string;
  issued_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  revocation_reason?: string | null;
  payload_version: number;
  payload_json: CanonicalCertificatePayload;
  signature: string;
  evidence_snapshot?: Record<string, unknown>;
}

export interface PublicCertificateRecord {
  certificate_code: string;
  rule_key: string;
  category: string;
  category_label: string;
  title: string;
  recipient_name: string;
  issuer: string;
  issued_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  status: CertificateStatus;
  payload_version: number;
  signature_fingerprint: string;
  signature_verified: boolean | null;
}

export const CERTIFICATE_ISSUER: string;
export const CERTIFICATE_PAYLOAD_VERSION: number;
export const MIN_SIGNING_SECRET_LENGTH: number;

export function assertSigningSecret(secret: string | undefined): string;
export function generateCertificateCode(): string;
export function buildCanonicalPayload(
  input: Record<string, unknown>,
): CanonicalCertificatePayload;
export function serializeCanonicalPayload(
  payload: Record<string, unknown>,
): string;
export function signCertificatePayload(
  payload: Record<string, unknown>,
  secret: string,
): string;
export function verifyCertificateSignature(
  recordOrPayload: Record<string, unknown>,
  signature: unknown,
  secret: string | undefined,
): boolean;
export function buildSignedCertificateRecord(params: {
  userId: string;
  ruleKey: string;
  recipientName?: string | null;
  metrics: Partial<CertificateMetrics>;
  secret: string;
  now?: Date | string;
  certificateCode?: string;
}): StoredCertificateRecord;
export function buildPublicCertificateRecord(
  record: Record<string, unknown> | null,
  options?: {
    signatureValid?: boolean | null;
    secret?: string;
    now?: Date | string;
  },
): PublicCertificateRecord | null;
export function canOwnerManageCertificate(
  record: Record<string, unknown> | null,
  actorUserId: string | undefined,
): boolean;
export function sanitizeRevocationReason(value: unknown): string | null;
export function buildAuditEvent(params: {
  certificateId: string;
  ownerUserId: string;
  actorUserId?: string | null;
  eventType: "issued" | "revoked" | "downloaded";
  metadata?: Record<string, unknown>;
}): {
  certificate_id: string;
  certificate_owner_id: string;
  actor_user_id: string | null;
  event_type: "issued" | "revoked" | "downloaded";
  metadata: Record<string, unknown>;
};
export function escapeXml(value: unknown): string;
export function buildCertificateSvg(
  record: Record<string, unknown>,
  options?: {
    signatureValid?: boolean;
    now?: Date | string;
    verifyBaseUrl?: string;
  },
): string;

export {
  evaluateAllEligibility,
  evaluateEligibility,
  formatCertificateCategory,
  getCertificateRule,
  isValidCertificateCode,
  normalizeCertificateCode,
  normalizeCertificateMetrics,
  normalizeRecipientName,
  resolveCertificateStatus,
} from "./certificateRules";
export type { CertificateMetrics, CertificateRule, EligibilityResult };
