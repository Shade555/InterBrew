import { NextRequest, NextResponse } from "next/server";
import { verifyCertificateByCode } from "@/lib/verifiedCertificatesServer";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  try {
    const result = await verifyCertificateByCode(decodeURIComponent(code));
    if (!result.found) {
      return NextResponse.json(
        {
          status: "not_found",
          error: "Certificate not found",
        },
        {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    return NextResponse.json(
      {
        status: result.certificate.status,
        certificate: result.certificate,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    console.error("GET /api/certificates/verify/[code] error:", err);
    return NextResponse.json(
      { error: "Unable to verify certificate right now" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
