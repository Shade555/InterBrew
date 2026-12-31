import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  CERTIFICATE_ISSUER,
  CERTIFICATE_PAYLOAD_VERSION,
  CERTIFICATE_SIGNATURE_PATTERN,
  evaluateAllEligibility,
  evaluateEligibility,
  formatCertificateCategory,
  getCertificateRule,
  isValidCertificateCode,
  normalizeCertificateCode,
  normalizeCertificateMetrics,
  normalizeRecipientName,
  resolveCertificateStatus,
} from "./certificateRules.js";

export {
  CERTIFICATE_ISSUER,
  CERTIFICATE_PAYLOAD_VERSION,
  evaluateAllEligibility,
  evaluateEligibility,
  formatCertificateCategory,
  getCertificateRule,
  isValidCertificateCode,
  normalizeCertificateCode,
  normalizeCertificateMetrics,
  normalizeRecipientName,
  resolveCertificateStatus,
};

export const MIN_SIGNING_SECRET_LENGTH = 16;

export function assertSigningSecret(secret) {
  if (typeof secret !== "string" || secret.trim().length < MIN_SIGNING_SECRET_LENGTH) {
    throw new Error(
      "CERTIFICATE_SIGNING_SECRET must be set to a server-only secret of at least 16 characters.",
    );
  }
  return secret;
}

export function generateCertificateCode() {
  return `IB-${randomBytes(16).toString("hex").toUpperCase()}`;
}

function toIsoOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid certificate timestamp");
  }
  return date.toISOString();
}

export function buildCanonicalPayload(input) {
  if (!input || typeof input !== "object") {
    throw new Error("Certificate payload input is required");
  }

  const certificateCode = normalizeCertificateCode(input.certificate_code);
  if (!isValidCertificateCode(certificateCode)) {
    throw new Error("Invalid certificate code");
  }

  const rule = getCertificateRule(input.rule_key);
  if (!rule) {
    throw new Error("Unknown certificate rule");
  }

  const issuedAt = toIsoOrNull(input.issued_at);
  if (!issuedAt) {
    throw new Error("Certificate issued_at timestamp is required");
  }

  const expiresAt = toIsoOrNull(input.expires_at);
  if (expiresAt && new Date(expiresAt).getTime() <= new Date(issuedAt).getTime()) {
    throw new Error("Certificate expires_at must be after issued_at");
  }

  return {
    category: input.category ?? rule.category,
    certificate_code: certificateCode,
    expires_at: expiresAt,
    issued_at: issuedAt,
    issuer: String(input.issuer ?? CERTIFICATE_ISSUER),
    recipient_name: normalizeRecipientName(input.recipient_name),
    rule_key: rule.key,
    title: String(input.title ?? rule.title),
    v: Number(input.v ?? CERTIFICATE_PAYLOAD_VERSION),
  };
}

export function serializeCanonicalPayload(payload) {
  const canonical = buildCanonicalPayload(payload);
  return JSON.stringify({
    category: canonical.category,
    certificate_code: canonical.certificate_code,
    expires_at: canonical.expires_at,
    issued_at: canonical.issued_at,
    issuer: canonical.issuer,
    recipient_name: canonical.recipient_name,
    rule_key: canonical.rule_key,
    title: canonical.title,
    v: canonical.v,
  });
}

export function signCertificatePayload(payload, secret) {
  const validSecret = assertSigningSecret(secret);
  const serialized = serializeCanonicalPayload(payload);
  return createHmac("sha256", validSecret).update(serialized).digest("hex");
}

export function verifyCertificateSignature(recordOrPayload, signature, secret) {
  if (
    typeof signature !== "string" ||
    !CERTIFICATE_SIGNATURE_PATTERN.test(signature)
  ) {
    return false;
  }

  let validSecret;
  try {
    validSecret = assertSigningSecret(secret);
  } catch {
    return false;
  }

  let expected;
  try {
    expected = signCertificatePayload(recordOrPayload, validSecret);
  } catch {
    return false;
  }

  const actualBuf = Buffer.from(signature, "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function buildSignedCertificateRecord({
  userId,
  ruleKey,
  recipientName,
  metrics,
  secret,
  now = new Date(),
  certificateCode = generateCertificateCode(),
}) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("Authenticated user ID is required");
  }

  const evaluation = evaluateEligibility(ruleKey, metrics);
  if (!evaluation.rule) {
    throw new Error("Unknown certificate rule");
  }
  if (!evaluation.eligible) {
    const error = new Error("User does not meet certificate eligibility requirements");
    error.code = "INELIGIBLE";
    error.evaluation = evaluation;
    throw error;
  }

  const issuedDate = now instanceof Date ? now : new Date(now);
  const expiresDate = evaluation.rule.validityDays
    ? new Date(issuedDate.getTime() + evaluation.rule.validityDays * 86400000)
    : null;

  const payload = buildCanonicalPayload({
    certificate_code: certificateCode,
    rule_key: evaluation.rule.key,
    category: evaluation.rule.category,
    title: evaluation.rule.title,
    recipient_name: recipientName,
    issuer: CERTIFICATE_ISSUER,
    issued_at: issuedDate.toISOString(),
    expires_at: expiresDate ? expiresDate.toISOString() : null,
    v: CERTIFICATE_PAYLOAD_VERSION,
  });

  const signature = signCertificatePayload(payload, secret);

  return {
    user_id: userId,
    certificate_code: payload.certificate_code,
    rule_key: payload.rule_key,
    category: payload.category,
    title: payload.title,
    recipient_name: payload.recipient_name,
    issuer: payload.issuer,
    issued_at: payload.issued_at,
    expires_at: payload.expires_at,
    revoked_at: null,
    revocation_reason: null,
    payload_version: payload.v,
    payload_json: payload,
    signature,
    evidence_snapshot: {
      metrics: normalizeCertificateMetrics(metrics),
      checks: evaluation.checks.map(({ metric, required, current, met }) => ({
        metric,
        required,
        current,
        met,
      })),
    },
  };
}

/**
 * Projects a database certificate row onto the strict allowlist of fields safe
 * to expose on the public verification endpoint/page. Private columns such as
 * user_id, email, revocation_reason, and evidence_snapshot are never returned.
 */
export function buildPublicCertificateRecord(record, options = {}) {
  if (!record || typeof record !== "object") return null;

  const signatureValid =
    typeof options.signatureValid === "boolean"
      ? options.signatureValid
      : options.secret
        ? verifyCertificateSignature(record, record.signature, options.secret)
        : null;

  const status = resolveCertificateStatus(record, {
    signatureValid: signatureValid === false ? false : true,
    now: options.now,
  });

  return {
    certificate_code: normalizeCertificateCode(record.certificate_code),
    rule_key: String(record.rule_key || ""),
    category: String(record.category || ""),
    category_label: formatCertificateCategory(record.category),
    title: String(record.title || ""),
    recipient_name: normalizeRecipientName(record.recipient_name),
    issuer: String(record.issuer || CERTIFICATE_ISSUER),
    issued_at: record.issued_at ? new Date(record.issued_at).toISOString() : null,
    expires_at: record.expires_at ? new Date(record.expires_at).toISOString() : null,
    revoked_at: record.revoked_at ? new Date(record.revoked_at).toISOString() : null,
    status,
    payload_version: Number(record.payload_version || CERTIFICATE_PAYLOAD_VERSION),
    signature_fingerprint:
      typeof record.signature === "string" && record.signature.length >= 16
        ? `${record.signature.slice(0, 12)}...${record.signature.slice(-8)}`
        : "",
    signature_verified: signatureValid,
  };
}

export function canOwnerManageCertificate(record, actorUserId) {
  if (!record || typeof record !== "object") return false;
  if (typeof actorUserId !== "string" || !actorUserId.trim()) return false;
  return record.user_id === actorUserId;
}

export function sanitizeRevocationReason(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ").slice(0, 240);
  return cleaned || null;
}

export function buildAuditEvent({
  certificateId,
  ownerUserId,
  actorUserId,
  eventType,
  metadata = {},
}) {
  if (!["issued", "revoked", "downloaded"].includes(eventType)) {
    throw new Error("Invalid certificate audit event type");
  }

  const safeMetadata = {};
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    for (const [key, value] of Object.entries(metadata)) {
      if (["email", "password", "token", "secret", "signature"].includes(key)) {
        continue;
      }
      safeMetadata[key] = value;
    }
  }

  return {
    certificate_id: certificateId,
    certificate_owner_id: ownerUserId,
    actor_user_id: actorUserId ?? null,
    event_type: eventType,
    metadata: safeMetadata,
  };
}

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDateLabel(iso) {
  if (!iso) return "No expiration";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function buildCertificateSvg(record, options = {}) {
  const status = resolveCertificateStatus(record, {
    signatureValid: options.signatureValid !== false,
    now: options.now,
  });
  const baseUrl = String(options.verifyBaseUrl || "").replace(/\/+$/, "");
  const verifyPath = `/verify/${encodeURIComponent(normalizeCertificateCode(record.certificate_code))}`;
  const verifyUrl = baseUrl ? `${baseUrl}${verifyPath}` : verifyPath;

  const recipient = escapeXml(normalizeRecipientName(record.recipient_name));
  const title = escapeXml(record.title || "InterBrew Certificate");
  const category = escapeXml(formatCertificateCategory(record.category));
  const issuer = escapeXml(record.issuer || CERTIFICATE_ISSUER);
  const code = escapeXml(normalizeCertificateCode(record.certificate_code));
  const issuedLabel = escapeXml(formatDateLabel(record.issued_at));
  const expiresLabel = escapeXml(formatDateLabel(record.expires_at));
  const fingerprint = escapeXml(
    typeof record.signature === "string" && record.signature.length >= 16
      ? `${record.signature.slice(0, 12)}...${record.signature.slice(-8)}`
      : "unverified",
  );
  const verifyDisplay = escapeXml(verifyUrl);

  const badgeColors = {
    valid: { fill: "#064e3b", stroke: "#10b981", text: "#6ee7b7", label: "VERIFIED" },
    revoked: { fill: "#450a0a", stroke: "#ef4444", text: "#fca5a5", label: "REVOKED" },
    expired: { fill: "#451a03", stroke: "#f59e0b", text: "#fcd34d", label: "EXPIRED" },
    invalid: { fill: "#450a0a", stroke: "#ef4444", text: "#fca5a5", label: "INVALID SIGNATURE" },
  };
  const badge = badgeColors[status] || badgeColors.valid;

  const watermark =
    status === "revoked" || status === "expired" || status === "invalid"
      ? `<text x="600" y="385" text-anchor="middle" fill="${badge.stroke}" fill-opacity="0.12" font-family="Georgia, serif" font-size="110" font-weight="700" transform="rotate(-18 600 385)">${badge.label}</text>`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760" viewBox="0 0 1200 760" role="img" aria-label="${title} certificate for ${recipient}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1110" />
      <stop offset="50%" stop-color="#111816" />
      <stop offset="100%" stop-color="#090c0b" />
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#10b981" />
      <stop offset="50%" stop-color="#34d399" />
      <stop offset="100%" stop-color="#059669" />
    </linearGradient>
  </defs>
  <rect width="1200" height="760" rx="28" fill="url(#bg)" />
  <rect x="28" y="28" width="1144" height="704" rx="20" fill="none" stroke="url(#accent)" stroke-opacity="0.45" stroke-width="2" />
  <rect x="44" y="44" width="1112" height="672" rx="14" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="1" />
  ${watermark}
  <text x="84" y="118" fill="#10b981" font-family="Georgia, serif" font-size="28" font-weight="700" letter-spacing="2">${issuer}</text>
  <text x="84" y="148" fill="#9ca3af" font-family="Arial, sans-serif" font-size="14" letter-spacing="3">CERTIFICATE OF ACHIEVEMENT</text>
  <rect x="936" y="88" width="180" height="44" rx="22" fill="${badge.fill}" stroke="${badge.stroke}" stroke-width="1.5" />
  <text x="1026" y="116" text-anchor="middle" fill="${badge.text}" font-family="Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="2">${badge.label}</text>
  <line x1="84" y1="184" x2="1116" y2="184" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1" />
  <text x="600" y="264" text-anchor="middle" fill="#9ca3af" font-family="Arial, sans-serif" font-size="16" letter-spacing="2">THIS CERTIFIES THAT</text>
  <text x="600" y="344" text-anchor="middle" fill="#f9fafb" font-family="Georgia, serif" font-size="56" font-weight="700">${recipient}</text>
  <line x1="280" y1="376" x2="920" y2="376" stroke="url(#accent)" stroke-opacity="0.65" stroke-width="2" />
  <text x="600" y="432" text-anchor="middle" fill="#d1d5db" font-family="Arial, sans-serif" font-size="18">has successfully completed the verified ${category} achievement</text>
  <text x="600" y="494" text-anchor="middle" fill="#6ee7b7" font-family="Georgia, serif" font-size="38" font-weight="700">${title}</text>
  <line x1="84" y1="560" x2="1116" y2="560" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1" />
  <text x="84" y="602" fill="#9ca3af" font-family="Arial, sans-serif" font-size="12" letter-spacing="1.5">ISSUED</text>
  <text x="84" y="628" fill="#f3f4f6" font-family="Arial, sans-serif" font-size="17">${issuedLabel}</text>
  <text x="340" y="602" fill="#9ca3af" font-family="Arial, sans-serif" font-size="12" letter-spacing="1.5">EXPIRES</text>
  <text x="340" y="628" fill="#f3f4f6" font-family="Arial, sans-serif" font-size="17">${expiresLabel}</text>
  <text x="640" y="602" fill="#9ca3af" font-family="Arial, sans-serif" font-size="12" letter-spacing="1.5">CERTIFICATE ID</text>
  <text x="640" y="628" fill="#f3f4f6" font-family="monospace" font-size="16">${code}</text>
  <text x="84" y="678" fill="#6b7280" font-family="monospace" font-size="12">Verify: ${verifyDisplay}</text>
  <text x="1116" y="678" text-anchor="end" fill="#6b7280" font-family="monospace" font-size="12">Signature: ${fingerprint}</text>
</svg>
`;
}
