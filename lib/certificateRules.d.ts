export type CertificateCategory =
  | "course"
  | "challenge"
  | "learning_path"
  | "mock_interview";

export type CertificateStatus =
  | "valid"
  | "revoked"
  | "expired"
  | "not_found"
  | "invalid";

export interface CertificateRequirement {
  metric: keyof CertificateMetrics;
  min: number;
  label: string;
}

export interface CertificateRule {
  key: string;
  category: CertificateCategory;
  title: string;
  description: string;
  validityDays: number;
  requirements: CertificateRequirement[];
}

export interface CertificateMetrics {
  completedModules: number;
  completedCollectionModules: number;
  completedChallenges: number;
  bestInterviewScore: number;
  qualifiedInterviewReports: number;
}

export interface EligibilityCheck {
  metric: keyof CertificateMetrics;
  label: string;
  required: number;
  current: number;
  met: boolean;
  ratio: number;
}

export interface EligibilityResult {
  rule: CertificateRule | null;
  eligible: boolean;
  progressPercent: number;
  checks: EligibilityCheck[];
}

export const CERTIFICATE_CATEGORIES: CertificateCategory[];
export const CERTIFICATE_CATEGORY_LABELS: Record<CertificateCategory, string>;
export const CERTIFICATE_CODE_PATTERN: RegExp;
export const CERTIFICATE_SIGNATURE_PATTERN: RegExp;
export const CERTIFICATE_ISSUER: string;
export const CERTIFICATE_PAYLOAD_VERSION: number;
export const DEFAULT_RECIPIENT_NAME: string;
export const CERTIFICATE_RULES: CertificateRule[];

export function getCertificateRule(ruleKey: string): CertificateRule | null;
export function formatCertificateCategory(category: string): string;
export function normalizeCertificateMetrics(
  metrics?: Partial<CertificateMetrics>,
): CertificateMetrics;
export function evaluateEligibility(
  ruleKey: string,
  metrics?: Partial<CertificateMetrics>,
): EligibilityResult;
export function evaluateAllEligibility(
  metrics?: Partial<CertificateMetrics>,
): EligibilityResult[];
export function normalizeCertificateCode(value: unknown): string;
export function isValidCertificateCode(value: unknown): boolean;
export function normalizeRecipientName(value: unknown): string;
export function resolveCertificateStatus(
  record: { revoked_at?: string | null; expires_at?: string | null } | null,
  options?: { signatureValid?: boolean; now?: Date | string },
): CertificateStatus;
