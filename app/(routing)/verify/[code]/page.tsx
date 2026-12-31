import CertificateVerificationView from "@/app/components/certificates/CertificateVerificationView";

export const dynamic = "force-dynamic";

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <CertificateVerificationView code={decodeURIComponent(code)} />;
}
