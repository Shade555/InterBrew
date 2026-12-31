import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  buildAuditEvent,
  buildCertificateSvg,
  canOwnerManageCertificate,
} from "@/lib/verifiedCertificates";
import {
  getCertificateSigningSecret,
  verifyStoredCertificateSignature,
} from "@/lib/verifiedCertificatesServer";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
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

  try {
    const admin = createSupabaseAdminClient();
    const { data: certificate, error } = await admin
      .from("verified_certificates")
      .select(
        "id, user_id, certificate_code, rule_key, category, title, recipient_name, issuer, issued_at, expires_at, revoked_at, payload_version, payload_json, signature",
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: "Could not load certificate" },
        { status: 500 },
      );
    }
    if (!certificate) {
      return NextResponse.json(
        { error: "Certificate not found" },
        { status: 404 },
      );
    }
    if (!canOwnerManageCertificate(certificate, authenticated.user.id)) {
      return NextResponse.json(
        { error: "You are not authorized to download this certificate" },
        { status: 403 },
      );
    }

    const secret = getCertificateSigningSecret();
    const signatureValid =
      verifyStoredCertificateSignature(certificate, secret) ?? true;

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin || "";
    const svg = buildCertificateSvg(certificate, {
      signatureValid,
      verifyBaseUrl: appUrl,
    });

    const auditEvent = buildAuditEvent({
      certificateId: certificate.id,
      ownerUserId: authenticated.user.id,
      actorUserId: authenticated.user.id,
      eventType: "downloaded",
      metadata: {
        certificate_code: certificate.certificate_code,
        format: "svg",
      },
    });
    const { error: auditError } = await admin
      .from("certificate_audit_events")
      .insert(auditEvent);
    if (auditError) {
      console.error(
        "Failed to record certificate download audit event:",
        auditError.message,
      );
    }

    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Disposition": `attachment; filename="interbrew-certificate-${certificate.certificate_code}.svg"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (err) {
    console.error("GET /api/certificates/[id]/download error:", err);
    return NextResponse.json(
      { error: "Could not download certificate" },
      { status: 500 },
    );
  }
}
