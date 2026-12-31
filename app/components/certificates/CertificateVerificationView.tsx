"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  Check,
  Clock,
  Copy,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from "lucide-react";

interface PublicCertificate {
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
  status: "valid" | "revoked" | "expired" | "not_found" | "invalid";
  payload_version: number;
  signature_fingerprint: string;
  signature_verified: boolean | null;
}

type ViewState =
  | { kind: "loading" }
  | { kind: "ready"; certificate: PublicCertificate }
  | { kind: "not_found"; message: string }
  | { kind: "error"; message: string };

function formatDate(iso: string | null) {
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

const STATUS_META = {
  valid: {
    label: "Verified Certificate",
    shortLabel: "VERIFIED",
    description:
      "This certificate was issued by InterBrew and its cryptographic signature passed verification.",
    badgeClass:
      "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40",
    bannerClass:
      "bg-emerald-500/10 border-emerald-500/30 text-emerald-200",
    watermarkColor: null,
    Icon: ShieldCheck,
  },
  revoked: {
    label: "Certificate Revoked",
    shortLabel: "REVOKED",
    description:
      "This certificate was previously issued by InterBrew but has been revoked by its owner and is no longer active.",
    badgeClass: "bg-red-500/15 text-red-300 border border-red-500/40",
    bannerClass: "bg-red-500/10 border-red-500/30 text-red-200",
    watermarkColor: "text-red-500/15",
    Icon: ShieldX,
  },
  expired: {
    label: "Certificate Expired",
    shortLabel: "EXPIRED",
    description:
      "This certificate was issued by InterBrew but has passed its validity window.",
    badgeClass: "bg-amber-500/15 text-amber-300 border border-amber-500/40",
    bannerClass: "bg-amber-500/10 border-amber-500/30 text-amber-200",
    watermarkColor: "text-amber-500/15",
    Icon: Clock,
  },
  invalid: {
    label: "Signature Verification Failed",
    shortLabel: "INVALID",
    description:
      "This record failed cryptographic integrity verification and should not be trusted.",
    badgeClass: "bg-red-500/15 text-red-300 border border-red-500/40",
    bannerClass: "bg-red-500/10 border-red-500/30 text-red-200",
    watermarkColor: "text-red-500/15",
    Icon: ShieldAlert,
  },
  not_found: {
    label: "Certificate Not Found",
    shortLabel: "NOT FOUND",
    description: "No InterBrew certificate matches this identifier.",
    badgeClass: "bg-zinc-500/15 text-zinc-300 border border-zinc-500/40",
    bannerClass: "bg-zinc-500/10 border-zinc-500/30 text-zinc-200",
    watermarkColor: null,
    Icon: AlertTriangle,
  },
} as const;

export default function CertificateVerificationView({
  code,
}: {
  code: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<ViewState>({ kind: "loading" });
  const [lookupInput, setLookupInput] = useState(code);
  const [copied, setCopied] = useState(false);

  const verify = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const response = await fetch(
        `/api/certificates/verify/${encodeURIComponent(code)}`,
        { cache: "no-store" },
      );
      const data = await response.json().catch(() => null);

      if (response.status === 404) {
        setState({
          kind: "not_found",
          message:
            data?.error ||
            "No verified InterBrew certificate matches that identifier.",
        });
        return;
      }

      if (!response.ok || !data?.certificate) {
        setState({
          kind: "error",
          message: data?.error || "Unable to verify this certificate right now.",
        });
        return;
      }

      setState({ kind: "ready", certificate: data.certificate });
    } catch {
      setState({
        kind: "error",
        message: "Network error while verifying certificate. Please try again.",
      });
    }
  }, [code]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void verify();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [verify]);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupInput.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/verify/${encodeURIComponent(cleaned)}`);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="min-h-screen max-w-4xl mx-auto px-4 py-8 md:py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 mb-8 print:hidden">
        <Link
          href="/"
          className="flex items-center gap-2 text-2xl font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
        >
          <Award className="w-6 h-6" />
          <span>InterBrew</span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/verify"
            className="text-sm text-zinc-300 hover:text-white px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 transition-colors"
          >
            Verify another ID
          </Link>
          <Link
            href="/dashboard"
            className="text-sm text-emerald-300 hover:text-emerald-200 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors"
          >
            Go to Dashboard
          </Link>
        </div>
      </header>

      {state.kind === "loading" && (
        <div
          className="rounded-2xl border border-white/10 bg-black/50 backdrop-blur-xl p-8 md:p-10 shadow-2xl"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-3 text-emerald-300 mb-6">
            <RefreshCw className="w-5 h-5 animate-spin" />
            <span className="text-sm font-medium tracking-wide uppercase">
              Verifying certificate authenticity…
            </span>
          </div>
          <div className="animate-pulse space-y-5">
            <div className="h-6 w-48 rounded bg-white/10" />
            <div className="h-12 w-3/4 rounded bg-white/10" />
            <div className="h-4 w-1/2 rounded bg-white/10" />
            <div className="h-40 w-full rounded-xl bg-white/5 border border-white/10" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="h-12 rounded bg-white/10" />
              <div className="h-12 rounded bg-white/10" />
              <div className="h-12 rounded bg-white/10" />
            </div>
          </div>
        </div>
      )}

      {state.kind === "not_found" && (
        <div className="rounded-2xl border border-white/10 bg-black/55 backdrop-blur-xl p-8 md:p-10 shadow-2xl text-center">
          <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-zinc-500/15 border border-zinc-500/30 flex items-center justify-center">
            <AlertTriangle className="w-8 h-8 text-zinc-300" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white mb-2">
            Certificate Not Found
          </h1>
          <p className="text-zinc-400 max-w-lg mx-auto mb-6">{state.message}</p>
          <p className="text-xs font-mono text-zinc-500 mb-6 break-all">
            Checked ID: {code}
          </p>
          <form
            onSubmit={handleLookupSubmit}
            className="max-w-md mx-auto flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="IB-0123456789ABCDEF..."
              aria-label="Certificate ID"
              className="flex-1 rounded-lg border border-white/15 bg-black/60 px-3 py-2.5 text-sm font-mono text-white placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2.5 transition-colors"
            >
              <Search className="w-4 h-4" />
              Verify
            </button>
          </form>
        </div>
      )}

      {state.kind === "error" && (
        <div className="rounded-2xl border border-red-500/30 bg-black/55 backdrop-blur-xl p-8 md:p-10 shadow-2xl text-center">
          <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center">
            <ShieldAlert className="w-8 h-8 text-red-300" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">
            Verification Unavailable
          </h1>
          <p className="text-zinc-400 max-w-md mx-auto mb-6">{state.message}</p>
          <button
            type="button"
            onClick={() => void verify()}
            className="inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 px-4 py-2 text-sm text-white transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Try Again
          </button>
        </div>
      )}

      {state.kind === "ready" && (() => {
        const cert = state.certificate;
        const meta = STATUS_META[cert.status] || STATUS_META.invalid;
        const StatusIcon = meta.Icon;

        return (
          <div className="space-y-6">
            <div
              className={`rounded-xl border px-4 py-3.5 flex items-start gap-3 ${meta.bannerClass}`}
            >
              <StatusIcon className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-semibold text-sm">{meta.label}</p>
                <p className="text-xs opacity-90 mt-0.5">{meta.description}</p>
                {cert.status === "revoked" && cert.revoked_at && (
                  <p className="text-xs mt-1 opacity-80">
                    Revoked on {formatDate(cert.revoked_at)}
                  </p>
                )}
              </div>
            </div>

            <article className="relative overflow-hidden rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#0b1110] via-[#111816] to-[#090c0b] p-7 md:p-12 shadow-2xl">
              <div className="absolute inset-3 rounded-2xl border border-white/10 pointer-events-none" />
              {meta.watermarkColor && (
                <div
                  className={`absolute inset-0 flex items-center justify-center pointer-events-none select-none ${meta.watermarkColor}`}
                  aria-hidden="true"
                >
                  <span className="text-6xl md:text-8xl font-bold tracking-[0.2em] -rotate-12">
                    {meta.shortLabel}
                  </span>
                </div>
              )}

              <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-white/10">
                <div>
                  <p className="text-emerald-400 text-xl md:text-2xl font-bold tracking-wide">
                    {cert.issuer}
                  </p>
                  <p className="text-[11px] uppercase tracking-[0.22em] text-zinc-400 mt-1">
                    Certificate of Achievement
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold tracking-wider ${meta.badgeClass}`}
                >
                  <StatusIcon className="w-3.5 h-3.5" />
                  {meta.shortLabel}
                </span>
              </div>

              <div className="relative z-10 text-center py-10 md:py-14">
                <p className="text-xs uppercase tracking-[0.25em] text-zinc-400 mb-3">
                  This certifies that
                </p>
                <h1 className="text-3xl md:text-5xl font-bold text-white mb-4">
                  {cert.recipient_name}
                </h1>
                <div className="w-48 h-0.5 mx-auto bg-gradient-to-r from-transparent via-emerald-400 to-transparent mb-5" />
                <p className="text-sm md:text-base text-zinc-300 mb-3">
                  has successfully completed the verified{" "}
                  <span className="text-white font-medium">
                    {cert.category_label}
                  </span>{" "}
                  achievement
                </p>
                <p className="text-xl md:text-3xl font-bold text-emerald-300">
                  {cert.title}
                </p>
              </div>

              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-white/10 text-sm">
                <div>
                  <p className="text-[11px] uppercase tracking-widest text-zinc-500">
                    Issued
                  </p>
                  <p className="text-zinc-100 mt-1">{formatDate(cert.issued_at)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-widest text-zinc-500">
                    Expires
                  </p>
                  <p className="text-zinc-100 mt-1">
                    {formatDate(cert.expires_at)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-widest text-zinc-500">
                    Certificate ID
                  </p>
                  <p className="text-zinc-100 font-mono text-xs mt-1.5 break-all">
                    {cert.certificate_code}
                  </p>
                </div>
              </div>
            </article>

            <section className="rounded-2xl border border-white/10 bg-black/50 backdrop-blur-xl p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
              <div className="space-y-1 min-w-0">
                <p className="text-xs uppercase tracking-widest text-zinc-400">
                  Cryptographic Proof
                </p>
                <p className="text-sm text-zinc-200 font-mono break-all">
                  {cert.signature_fingerprint || "Unavailable"}
                </p>
                <p className="text-xs text-zinc-500">
                  {cert.signature_verified === true
                    ? "HMAC-SHA256 signature verified by InterBrew"
                    : cert.signature_verified === false
                      ? "Signature mismatch detected"
                      : "Signing key not configured in this environment"}
                  {" · "}Payload v{cert.payload_version}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-sm text-white transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-sm font-medium text-white transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  Print / Save PDF
                </button>
              </div>
            </section>

            <p className="text-center text-xs text-zinc-500 print:hidden">
              This public verification page displays only approved certificate
              fields and never exposes private account details.
            </p>
          </div>
        );
      })()}
    </div>
  );
}
