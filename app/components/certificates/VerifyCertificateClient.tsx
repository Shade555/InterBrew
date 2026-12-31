"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  Check,
  Clock,
  Copy,
  Fingerprint,
  Loader2,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";
import CertificatePreview, {
  type PublicCertificateData,
} from "./CertificatePreview";

interface VerifyCertificateClientProps {
  initialCode?: string;
  initialStatus: "valid" | "revoked" | "expired" | "not_found" | "invalid" | "idle";
  initialCertificate?: PublicCertificateData | null;
}

const BANNER_COPY = {
  valid: {
    title: "Certificate Verified",
    description:
      "This certificate was issued by InterBrew and is currently valid.",
    className: "border-emerald-500/35 bg-emerald-500/10 text-emerald-200",
    Icon: ShieldCheck,
  },
  revoked: {
    title: "Certificate Revoked",
    description:
      "This certificate was previously issued by InterBrew and has since been revoked by its owner.",
    className: "border-red-500/35 bg-red-500/10 text-red-200",
    Icon: Ban,
  },
  expired: {
    title: "Certificate Expired",
    description:
      "This certificate was issued by InterBrew, but its validity period has ended.",
    className: "border-amber-500/35 bg-amber-500/10 text-amber-200",
    Icon: Clock,
  },
  invalid: {
    title: "Signature Verification Failed",
    description:
      "The stored payload did not pass cryptographic verification. Treat this record as untrusted.",
    className: "border-red-500/40 bg-red-500/15 text-red-200",
    Icon: ShieldAlert,
  },
  not_found: {
    title: "Certificate Not Found",
    description:
      "No verified InterBrew certificate matches this identifier. Check the ID and try again.",
    className: "border-white/15 bg-white/5 text-zinc-200",
    Icon: ShieldAlert,
  },
} as const;

export default function VerifyCertificateClient({
  initialCode = "",
  initialStatus,
  initialCertificate = null,
}: VerifyCertificateClientProps) {
  const router = useRouter();
  const [lookupCode, setLookupCode] = useState(initialCode);
  const [status, setStatus] = useState(initialStatus);
  const [certificate, setCertificate] = useState<PublicCertificateData | null>(
    initialCertificate,
  );
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupCode.trim().toUpperCase();
    if (!cleaned) return;

    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch(
        `/api/certificates/verify/${encodeURIComponent(cleaned)}`,
        { cache: "no-store" },
      );
      const data = await response.json().catch(() => null);
      if (response.status === 404 || data?.status === "not_found") {
        setCertificate(null);
        setStatus("not_found");
        router.replace(`/verify/${encodeURIComponent(cleaned)}`);
        return;
      }
      if (!response.ok || !data?.certificate) {
        setErrorMessage(data?.error || "Could not verify certificate right now.");
        return;
      }
      setCertificate(data.certificate);
      setStatus(data.certificate.status);
      router.replace(`/verify/${encodeURIComponent(cleaned)}`);
    } catch {
      setErrorMessage("Network error while verifying certificate.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLink = async () => {
    if (!certificate) return;
    const url = `${window.location.origin}/verify/${encodeURIComponent(
      certificate.certificate_code,
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Could not copy verification link.");
    }
  };

  const banner =
    status !== "idle" ? BANNER_COPY[status] ?? BANNER_COPY.not_found : null;

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        {/* Minimal public top header */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5 print:hidden">
          <Link
            href="/"
            className="text-2xl font-bold tracking-wide text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            InterBrew
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-zinc-200 hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              My Profile
            </Link>
          </div>
        </header>

        {/* Title & Lookup */}
        <div className="mb-8 text-center print:hidden">
          <p className="text-xs uppercase tracking-[0.22em] text-emerald-400 mb-2">
            Public Credential Registry
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">
            Verify an InterBrew Certificate
          </h1>
          <p className="mt-2 text-sm text-zinc-400 max-w-xl mx-auto">
            Enter a unique certificate ID to independently verify authenticity,
            issuance details, and current status. No private account data is
            displayed.
          </p>

          <form
            onSubmit={handleLookup}
            className="mt-6 mx-auto flex max-w-xl flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="IB-0123456789ABCDEF..."
                aria-label="Certificate ID"
                className="w-full rounded-xl border border-white/15 bg-black/50 py-2.5 pl-10 pr-4 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500/60"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !lookupCode.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                "Verify"
              )}
            </button>
          </form>
        </div>

        {errorMessage && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200 print:hidden">
            {errorMessage}
          </div>
        )}

        {/* Explicit loading state */}
        {loading && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-white/10 bg-black/40 p-10 text-center backdrop-blur-xl"
          >
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-emerald-400" />
            <p className="mt-3 text-sm text-zinc-300">
              Verifying certificate record and cryptographic signature...
            </p>
          </div>
        )}

        {/* Result states */}
        {!loading && banner && (
          <div
            className={`mb-6 flex items-start gap-3 rounded-2xl border p-4 sm:p-5 print:hidden ${banner.className}`}
          >
            <banner.Icon className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-semibold text-base">{banner.title}</h2>
              <p className="mt-0.5 text-sm opacity-90">{banner.description}</p>
            </div>
          </div>
        )}

        {!loading && certificate && (
          <div className="space-y-6">
            <CertificatePreview certificate={certificate} />

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm text-zinc-100 hover:bg-white/10 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      Link Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy Share Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm text-zinc-100 hover:bg-white/10 transition-colors"
                >
                  <Printer className="h-4 w-4" />
                  Print / Save PDF
                </button>
              </div>
              <span className="text-xs text-zinc-500">
                Public view — private account data is never exposed
              </span>
            </div>

            {/* Cryptographic Proof Details */}
            <section className="rounded-2xl border border-white/10 bg-black/40 p-5 sm:p-6 backdrop-blur-xl">
              <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-zinc-200 mb-4">
                <Fingerprint className="h-4 w-4 text-emerald-400" />
                Verification Proof
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-zinc-500">Certificate ID</dt>
                  <dd className="mt-1 font-mono text-zinc-200 break-all">
                    {certificate.certificate_code}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Status</dt>
                  <dd className="mt-1 font-medium capitalize text-zinc-200">
                    {certificate.status}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Achievement Rule</dt>
                  <dd className="mt-1 font-mono text-xs text-zinc-300">
                    {certificate.rule_key}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Payload Version</dt>
                  <dd className="mt-1 text-zinc-200">
                    v{certificate.payload_version}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">
                    HMAC-SHA256 Fingerprint
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-zinc-300 break-all">
                    {certificate.signature_fingerprint || "Unavailable"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Signature Integrity</dt>
                  <dd className="mt-1">
                    {certificate.signature_verified === true && (
                      <span className="text-emerald-400 font-medium">
                        Valid (matched server signature)
                      </span>
                    )}
                    {certificate.signature_verified === false && (
                      <span className="text-red-400 font-medium">
                        Invalid (payload mismatch)
                      </span>
                    )}
                    {certificate.signature_verified === null && (
                      <span className="text-amber-300 font-medium">
                        Signature check unavailable in this environment
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
