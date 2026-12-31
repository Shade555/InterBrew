import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAuditEvent,
  buildCanonicalPayload,
  buildCertificateSvg,
  buildPublicCertificateRecord,
  buildSignedCertificateRecord,
  canOwnerManageCertificate,
  evaluateAllEligibility,
  evaluateEligibility,
  generateCertificateCode,
  isValidCertificateCode,
  normalizeCertificateCode,
  normalizeRecipientName,
  resolveCertificateStatus,
  sanitizeRevocationReason,
  signCertificatePayload,
  verifyCertificateSignature,
} from "../lib/verifiedCertificates.js";

const TEST_SECRET = "test-only-certificate-signing-secret-123456";
const FIXED_NOW = new Date("2026-12-31T10:00:00.000Z");

const ELIGIBLE_METRICS = {
  completedModules: 4,
  completedCollectionModules: 6,
  completedChallenges: 5,
  bestInterviewScore: 84,
  qualifiedInterviewReports: 2,
};

test("generates unpredictable unique certificate identifiers", () => {
  const codes = new Set();
  for (let i = 0; i < 200; i += 1) {
    const code = generateCertificateCode();
    assert.equal(isValidCertificateCode(code), true, `invalid code: ${code}`);
    assert.equal(codes.has(code), false, "duplicate certificate code generated");
    codes.add(code);
  }

  assert.equal(normalizeCertificateCode("  ib-0123456789abcdef0123456789abcdef  "), "IB-0123456789ABCDEF0123456789ABCDEF");
  assert.equal(isValidCertificateCode("IB-SHORT"), false);
  assert.equal(isValidCertificateCode("IB-0123456789ABCDEF0123456789ABCDEG"), false);
  assert.equal(isValidCertificateCode("../etc/passwd"), false);
  assert.equal(isValidCertificateCode(""), false);
});

test("evaluates eligibility rules accurately including boundaries and bad inputs", () => {
  assert.equal(evaluateEligibility("course-module-foundations", { completedModules: 2 }).eligible, false);
  assert.equal(evaluateEligibility("course-module-foundations", { completedModules: 3 }).eligible, true);

  assert.equal(evaluateEligibility("challenge-problem-solver", { completedChallenges: 2 }).eligible, false);
  assert.equal(evaluateEligibility("challenge-problem-solver", { completedChallenges: 3 }).eligible, true);

  assert.equal(evaluateEligibility("learning-path-collections", { completedCollectionModules: 4 }).eligible, false);
  assert.equal(evaluateEligibility("learning-path-collections", { completedCollectionModules: 5 }).eligible, true);

  assert.equal(evaluateEligibility("mock-interview-readiness", { bestInterviewScore: 74 }).eligible, false);
  assert.equal(evaluateEligibility("mock-interview-readiness", { bestInterviewScore: 75 }).eligible, true);

  assert.equal(
    evaluateEligibility("learning-path-architect", {
      completedModules: 3,
      completedChallenges: 3,
      qualifiedInterviewReports: 0,
    }).eligible,
    false,
  );
  assert.equal(
    evaluateEligibility("learning-path-architect", {
      completedModules: 3,
      completedChallenges: 3,
      qualifiedInterviewReports: 1,
    }).eligible,
    true,
  );

  // Unknown rule & invalid metrics fail safely
  assert.equal(evaluateEligibility("non-existent-rule", ELIGIBLE_METRICS).eligible, false);
  assert.equal(
    evaluateEligibility("course-module-foundations", { completedModules: -10 }).progressPercent,
    0,
  );
  assert.equal(
    evaluateEligibility("course-module-foundations", { completedModules: "not-a-number" }).eligible,
    false,
  );
  assert.equal(evaluateAllEligibility(ELIGIBLE_METRICS).every((item) => item.eligible), true);
});

test("signs and verifies canonical payloads and rejects tampering", () => {
  const code = generateCertificateCode();
  const payload = buildCanonicalPayload({
    certificate_code: code,
    rule_key: "course-module-foundations",
    category: "course",
    title: "Core Interview Foundations",
    recipient_name: "Ada Lovelace",
    issuer: "InterBrew",
    issued_at: FIXED_NOW.toISOString(),
    expires_at: new Date(FIXED_NOW.getTime() + 365 * 86400000).toISOString(),
    v: 1,
  });

  const signature = signCertificatePayload(payload, TEST_SECRET);
  assert.equal(verifyCertificateSignature(payload, signature, TEST_SECRET), true);

  // Wrong secret fails verification
  assert.equal(
    verifyCertificateSignature(payload, signature, "different-secret-value-123456789"),
    false,
  );

  // Missing or too-short secret fails
  assert.throws(() => signCertificatePayload(payload, "short"));
  assert.equal(verifyCertificateSignature(payload, signature, "short"), false);
  assert.equal(verifyCertificateSignature(payload, "not-hex", TEST_SECRET), false);

  // Tampering any signed field fails verification
  const tamperedFields = [
    { recipient_name: "Mallory" },
    { title: "Fake Certificate" },
    { rule_key: "challenge-problem-solver" },
    { category: "challenge" },
    { issuer: "EvilCorp" },
    { issued_at: "2020-01-01T00:00:00.000Z" },
    { expires_at: "2099-01-01T00:00:00.000Z" },
    { certificate_code: generateCertificateCode() },
  ];
  for (const patch of tamperedFields) {
    assert.equal(
      verifyCertificateSignature({ ...payload, ...patch }, signature, TEST_SECRET),
      false,
      `tampered field was accepted: ${JSON.stringify(patch)}`,
    );
  }
});

test("issues signed certificates only when eligibility passes and hides email recipient names", () => {
  assert.throws(
    () =>
      buildSignedCertificateRecord({
        userId: "user-123",
        ruleKey: "challenge-problem-solver",
        recipientName: "Ada Lovelace",
        metrics: { completedChallenges: 1 },
        secret: TEST_SECRET,
        now: FIXED_NOW,
      }),
    (err) => err.code === "INELIGIBLE",
  );

  assert.equal(normalizeRecipientName("ada@example.com"), "Anonymous Architect");
  assert.equal(normalizeRecipientName("   "), "Anonymous Architect");
  assert.equal(normalizeRecipientName("  Ada   Lovelace  "), "Ada Lovelace");

  const record = buildSignedCertificateRecord({
    userId: "user-123",
    ruleKey: "course-module-foundations",
    recipientName: "ada@example.com",
    metrics: ELIGIBLE_METRICS,
    secret: TEST_SECRET,
    now: FIXED_NOW,
  });

  assert.equal(record.recipient_name, "Anonymous Architect");
  assert.equal(isValidCertificateCode(record.certificate_code), true);
  assert.equal(verifyCertificateSignature(record.payload_json, record.signature, TEST_SECRET), true);
  assert.equal(record.revoked_at, null);
  assert.ok(record.expires_at);
  assert.equal(record.evidence_snapshot.metrics.completedModules, 4);
});

test("resolves valid, revoked, expired, invalid, and not_found statuses accurately", () => {
  const futureExpiry = "2028-01-01T00:00:00.000Z";
  const pastExpiry = "2025-01-01T00:00:00.000Z";

  assert.equal(resolveCertificateStatus(null), "not_found");
  assert.equal(
    resolveCertificateStatus({ revoked_at: null, expires_at: futureExpiry }, { now: FIXED_NOW }),
    "valid",
  );
  assert.equal(
    resolveCertificateStatus({ revoked_at: null, expires_at: pastExpiry }, { now: FIXED_NOW }),
    "expired",
  );
  assert.equal(
    resolveCertificateStatus(
      { revoked_at: "2026-06-01T00:00:00.000Z", expires_at: pastExpiry },
      { now: FIXED_NOW },
    ),
    "revoked",
  );
  assert.equal(
    resolveCertificateStatus(
      { revoked_at: null, expires_at: futureExpiry },
      { now: FIXED_NOW, signatureValid: false },
    ),
    "invalid",
  );
});

test("public projection exposes only approved public fields", () => {
  const record = buildSignedCertificateRecord({
    userId: "private-user-uuid",
    ruleKey: "course-module-foundations",
    recipientName: "Ada Lovelace",
    metrics: ELIGIBLE_METRICS,
    secret: TEST_SECRET,
    now: FIXED_NOW,
  });

  const dbRow = {
    id: "private-row-uuid",
    ...record,
    email: "ada@example.com",
    revocation_reason: "Private internal note",
  };

  const publicRecord = buildPublicCertificateRecord(dbRow, {
    secret: TEST_SECRET,
    now: FIXED_NOW,
  });

  assert.equal(publicRecord.status, "valid");
  assert.equal(publicRecord.signature_verified, true);
  assert.equal(publicRecord.recipient_name, "Ada Lovelace");
  assert.equal(Object.hasOwn(publicRecord, "id"), false);
  assert.equal(Object.hasOwn(publicRecord, "user_id"), false);
  assert.equal(Object.hasOwn(publicRecord, "email"), false);
  assert.equal(Object.hasOwn(publicRecord, "revocation_reason"), false);
  assert.equal(Object.hasOwn(publicRecord, "evidence_snapshot"), false);
  assert.equal(Object.hasOwn(publicRecord, "payload_json"), false);
  assert.equal(Object.hasOwn(publicRecord, "signature"), false);
  assert.ok(publicRecord.signature_fingerprint.includes("..."));
});

test("enforces owner authorization and sanitizes revocation reason and audit events", () => {
  const record = { user_id: "owner-1" };
  assert.equal(canOwnerManageCertificate(record, "owner-1"), true);
  assert.equal(canOwnerManageCertificate(record, "other-2"), false);
  assert.equal(canOwnerManageCertificate(record, ""), false);
  assert.equal(canOwnerManageCertificate(null, "owner-1"), false);

  assert.equal(sanitizeRevocationReason("   Reissued   after name update  "), "Reissued after name update");
  assert.equal(sanitizeRevocationReason("   "), null);
  assert.equal(sanitizeRevocationReason("x".repeat(400)).length, 240);

  const event = buildAuditEvent({
    certificateId: "cert-1",
    ownerUserId: "owner-1",
    actorUserId: "owner-1",
    eventType: "revoked",
    metadata: {
      certificate_code: "IB-TEST",
      email: "hidden@example.com",
      token: "secret-token",
      signature: "raw-sig",
      secret: "top-secret",
      reason_provided: true,
    },
  });

  assert.deepEqual(event.metadata, {
    certificate_code: "IB-TEST",
    reason_provided: true,
  });
  assert.throws(() =>
    buildAuditEvent({
      certificateId: "cert-1",
      ownerUserId: "owner-1",
      eventType: "tampered",
    }),
  );
});

test("generates XSS-safe SVG certificates with status watermarks", () => {
  const record = buildSignedCertificateRecord({
    userId: "user-123",
    ruleKey: "course-module-foundations",
    recipientName: '<script>alert("xss")</script> & Ada',
    metrics: ELIGIBLE_METRICS,
    secret: TEST_SECRET,
    now: FIXED_NOW,
  });

  const validSvg = buildCertificateSvg(record, {
    verifyBaseUrl: "https://interbrew.example",
    now: FIXED_NOW,
  });
  assert.ok(validSvg.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; Ada"));
  assert.equal(validSvg.includes("<script>"), false);
  assert.ok(validSvg.includes(record.certificate_code));
  assert.ok(validSvg.includes("VERIFIED"));

  const revokedSvg = buildCertificateSvg(
    { ...record, revoked_at: "2026-12-31T10:05:00.000Z" },
    { now: FIXED_NOW },
  );
  assert.ok(revokedSvg.includes("REVOKED"));

  const expiredSvg = buildCertificateSvg(
    { ...record, expires_at: "2025-01-01T00:00:00.000Z" },
    { now: FIXED_NOW },
  );
  assert.ok(expiredSvg.includes("EXPIRED"));
});
