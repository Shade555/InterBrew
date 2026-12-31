import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  buildAuditEvent,
  buildPublicCertificateRecord,
  buildSignedCertificateRecord,
  evaluateAllEligibility,
  getCertificateRule,
} from "@/lib/verifiedCertificates";
import {
  gatherUserCertificateEligibility,
  getCertificateSigningSecret,
  verifyStoredCertificateSignature,
} from "@/lib/verifiedCertificatesServer";

function isUniqueViolation(error: { code?: string } | null | undefined) {
  return error?.code === "23505";
}

function isMissingTableError(error: { code?: string } | null | undefined) {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

export async function GET(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  try {
    const admin = createSupabaseAdminClient();
    const userId = authenticated.user.id;
    const secret = getCertificateSigningSecret();

    const [{ metrics, recipientName }, certsRes, auditRes] = await Promise.all([
      gatherUserCertificateEligibility(admin, userId),
      admin
        .from("verified_certificates")
        .select(
          "id, certificate_code, rule_key, category, title, recipient_name, issuer, issued_at, expires_at, revoked_at, revocation_reason, payload_version, payload_json, signature",
        )
        .eq("user_id", userId)
        .order("issued_at", { ascending: false }),
      admin
        .from("certificate_audit_events")
        .select("id, certificate_id, event_type, metadata, created_at")
        .eq("certificate_owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (certsRes.error) {
      if (isMissingTableError(certsRes.error)) {
        return NextResponse.json(
          {
            error:
              "Verified certificate tables are not configured yet. Run scripts/create_verified_certificates.sql.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: "Could not load verified certificates" },
        { status: 500 },
      );
    }

    if (auditRes.error && !isMissingTableError(auditRes.error)) {
      return NextResponse.json(
        { error: "Could not load certificate audit trail" },
        { status: 500 },
      );
    }

    const certificates = (certsRes.data ?? []).map((row) => {
      const signatureValid = verifyStoredCertificateSignature(row, secret);
      const publicView = buildPublicCertificateRecord(row, { signatureValid });
      return {
        id: row.id,
        ...publicView,
        revocation_reason: row.revocation_reason ?? null,
        verify_path: `/verify/${encodeURIComponent(row.certificate_code)}`,
      };
    });

    const issuedRuleKeys = new Set(certificates.map((cert) => cert.rule_key));
    const eligibility = evaluateAllEligibility(metrics).map((item) => ({
      ...item,
      alreadyIssued: item.rule ? issuedRuleKeys.has(item.rule.key) : false,
    }));

    return NextResponse.json({
      recipientName,
      metrics,
      eligibility,
      certificates,
      auditEvents: auditRes.data ?? [],
      signingConfigured: Boolean(secret),
    });
  } catch (err) {
    console.error("GET /api/certificates error:", err);
    return NextResponse.json(
      { error: "Could not load certificates" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (
    (body.userId && body.userId !== authenticated.user.id) ||
    (body.requestedUserId && body.requestedUserId !== authenticated.user.id) ||
    (body.user_id && body.user_id !== authenticated.user.id)
  ) {
    return NextResponse.json(
      { error: "User ID does not match authenticated user" },
      { status: 403 },
    );
  }

  const ruleKey = typeof body.ruleKey === "string" ? body.ruleKey.trim() : "";
  if (!getCertificateRule(ruleKey)) {
    return NextResponse.json(
      { error: "Unknown certificate rule" },
      { status: 400 },
    );
  }

  const secret = getCertificateSigningSecret();
  if (!secret) {
    return NextResponse.json(
      {
        error:
          "Certificate signing is not configured on the server. Set CERTIFICATE_SIGNING_SECRET.",
      },
      { status: 503 },
    );
  }

  try {
    const admin = createSupabaseAdminClient();
    const userId = authenticated.user.id;

    const { data: existing, error: existingError } = await admin
      .from("verified_certificates")
      .select("id, certificate_code")
      .eq("user_id", userId)
      .eq("rule_key", ruleKey)
      .maybeSingle();

    if (existingError) {
      if (isMissingTableError(existingError)) {
        return NextResponse.json(
          {
            error:
              "Verified certificate tables are not configured yet. Run scripts/create_verified_certificates.sql.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: "Could not check existing certificates" },
        { status: 500 },
      );
    }

    if (existing) {
      return NextResponse.json(
        {
          error: "A certificate for this achievement has already been issued.",
          certificateCode: existing.certificate_code,
        },
        { status: 409 },
      );
    }

    const { metrics, recipientName } = await gatherUserCertificateEligibility(
      admin,
      userId,
    );

    let signedRecord;
    try {
      signedRecord = buildSignedCertificateRecord({
        userId,
        ruleKey,
        recipientName,
        metrics,
        secret,
      });
    } catch (err) {
      const typedErr = err as { code?: string; evaluation?: unknown; message?: string };
      if (typedErr?.code === "INELIGIBLE") {
        return NextResponse.json(
          {
            error: "Eligibility requirements have not been met for this certificate.",
            evaluation: typedErr.evaluation,
          },
          { status: 403 },
        );
      }
      throw err;
    }

    const { data: inserted, error: insertError } = await admin
      .from("verified_certificates")
      .insert(signedRecord)
      .select(
        "id, certificate_code, rule_key, category, title, recipient_name, issuer, issued_at, expires_at, revoked_at, payload_version, signature",
      )
      .single();

    if (insertError) {
      if (isUniqueViolation(insertError)) {
        return NextResponse.json(
          { error: "A certificate for this achievement has already been issued." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "Could not issue certificate" },
        { status: 500 },
      );
    }

    const auditEvent = buildAuditEvent({
      certificateId: inserted.id,
      ownerUserId: userId,
      actorUserId: userId,
      eventType: "issued",
      metadata: {
        rule_key: inserted.rule_key,
        certificate_code: inserted.certificate_code,
      },
    });
    const { error: auditError } = await admin
      .from("certificate_audit_events")
      .insert(auditEvent);
    if (auditError) {
      console.error("Failed to record certificate issued audit event:", auditError.message);
    }

    const publicView = buildPublicCertificateRecord(inserted, {
      signatureValid: true,
    });

    return NextResponse.json(
      {
        certificate: {
          id: inserted.id,
          ...publicView,
          verify_path: `/verify/${encodeURIComponent(inserted.certificate_code)}`,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("POST /api/certificates error:", err);
    return NextResponse.json(
      { error: "Could not issue certificate" },
      { status: 500 },
    );
  }
}
