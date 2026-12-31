import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  buildAuditEvent,
  buildPublicCertificateRecord,
  canOwnerManageCertificate,
  sanitizeRevocationReason,
} from "@/lib/verifiedCertificates";
import {
  getCertificateSigningSecret,
  verifyStoredCertificateSignature,
} from "@/lib/verifiedCertificatesServer";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json(
      { error: "Invalid certificate ID" },
      { status: 400 },
    );
  }

  const body = await req.json().catch(() => ({}));
  const reason = sanitizeRevocationReason(
    body && typeof body === "object" ? body.reason : null,
  );

  try {
    const admin = createSupabaseAdminClient();
    const { data: existing, error: fetchError } = await admin
      .from("verified_certificates")
      .select(
        "id, user_id, certificate_code, rule_key, category, title, recipient_name, issuer, issued_at, expires_at, revoked_at, payload_version, payload_json, signature",
      )
      .eq("id", id)
      .maybeSingle();

    if (fetchError) {
      return NextResponse.json(
        { error: "Could not load certificate" },
        { status: 500 },
      );
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Certificate not found" },
        { status: 404 },
      );
    }
    if (!canOwnerManageCertificate(existing, authenticated.user.id)) {
      return NextResponse.json(
        { error: "You are not authorized to revoke this certificate" },
        { status: 403 },
      );
    }
    if (existing.revoked_at) {
      return NextResponse.json(
        { error: "Certificate is already revoked" },
        { status: 409 },
      );
    }

    const revokedAt = new Date().toISOString();
    const { data: updated, error: updateError } = await admin
      .from("verified_certificates")
      .update({
        revoked_at: revokedAt,
        revocation_reason: reason,
        updated_at: revokedAt,
      })
      .eq("id", id)
      .eq("user_id", authenticated.user.id)
      .is("revoked_at", null)
      .select(
        "id, certificate_code, rule_key, category, title, recipient_name, issuer, issued_at, expires_at, revoked_at, revocation_reason, payload_version, payload_json, signature",
      )
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        { error: "Could not revoke certificate" },
        { status: 500 },
      );
    }
    if (!updated) {
      return NextResponse.json(
        { error: "Certificate is already revoked" },
        { status: 409 },
      );
    }

    const auditEvent = buildAuditEvent({
      certificateId: updated.id,
      ownerUserId: authenticated.user.id,
      actorUserId: authenticated.user.id,
      eventType: "revoked",
      metadata: {
        certificate_code: updated.certificate_code,
        reason_provided: Boolean(reason),
        ...(reason ? { reason } : {}),
      },
    });
    const { error: auditError } = await admin
      .from("certificate_audit_events")
      .insert(auditEvent);
    if (auditError) {
      console.error("Failed to record certificate revoked audit event:", auditError.message);
    }

    const secret = getCertificateSigningSecret();
    const signatureValid = verifyStoredCertificateSignature(updated, secret);

    return NextResponse.json({
      certificate: {
        id: updated.id,
        ...buildPublicCertificateRecord(updated, { signatureValid }),
        revocation_reason: updated.revocation_reason ?? null,
        verify_path: `/verify/${encodeURIComponent(updated.certificate_code)}`,
      },
    });
  } catch (err) {
    console.error("POST /api/certificates/[id]/revoke error:", err);
    return NextResponse.json(
      { error: "Could not revoke certificate" },
      { status: 500 },
    );
  }
}
