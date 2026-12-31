"use client";

import { Award, ShieldAlert, ShieldCheck, Clock, Ban } from "lucide-react";

export interface PublicCertificateData {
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

const STATUS_META = {
  valid: {
    label: "Verified",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    watermark: null,
    watermarkClass: "",
    Icon: ShieldCheck,
  },
  revoked: {
    label: "Revoked",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/40",
    watermark: "REVOKED",
    watermarkClass: "text-red-500/15",
    Icon: Ban,
  },
  expired: {
    label: "Expired",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    watermark: "EXPIRED",
    watermarkClass: "text-amber-500/15",
    Icon: Clock,
  },
  invalid: {
    label: "Invalid Signature",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/40",
    watermark: "INVALID",
    watermarkClass: "text-red-500/15",
    Icon: ShieldAlert,
  },
  not_found: {
    label: "Not Found",
    badgeClass: "bg-zinc-500/15 text-zinc-300 border-zinc-500/40",
    watermark: null,
    watermarkClass: "",
    Icon: ShieldAlert,
  },
} as const;

function formatUtcDate(iso: string | null): string {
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

export default function CertificatePreview({
  certificate,
}: {
  certificate: PublicCertificateData;
}) {
  const meta = STATUS_META[certificate.status] ?? STATUS_META.valid;
  const StatusIcon = meta.Icon;

  return (
    <div className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-[#0b1210] via-[#111816] to-[#090c0b] p-6 sm:p-10 shadow-2xl shadow-black/60 print:border-zinc-700 print:shadow-none">
      {/* Subtle inner frame */}
      <div className="pointer-events-none absolute inset-3 rounded-2xl border border-white/10" />

      {/* Top accent line */}
      <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />

      {/* Watermark for non-valid states */}
      {meta.watermark && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden select-none"
        >
          <span
            className={`-rotate-18 text-6xl sm:text-8xl font-bold tracking-[0.2em] ${meta.watermarkClass}`}
          >
            {meta.watermark}
          </span>
        </div>
      )}

      <div className="relative z-10 flex flex-col gap-8">
        {/* Header row */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-bold tracking-wide text-emerald-400">
                {certificate.issuer}
              </div>
              <div className="text-[11px] uppercase tracking-[0.22em] text-zinc-400">
                Certificate of Achievement
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider ${meta.badgeClass}`}
          >
            <StatusIcon className="h-3.5 w-3.5" />
            {meta.label}
          </span>
        </div>

        {/* Center achievement block */}
        <div className="text-center py-4 sm:py-8">
          <p className="text-xs uppercase tracking-[0.22em] text-zinc-400 mb-3">
            This certifies that
          </p>
          <h2 className="text-3xl sm:text-5xl font-bold text-white tracking-tight break-words">
            {certificate.recipient_name}
          </h2>
          <div className="mx-auto my-5 h-px w-48 sm:w-72 bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
          <p className="text-sm sm:text-base text-zinc-300">
            has successfully completed the verified{" "}
            <span className="text-white font-semibold">
              {certificate.category_label}
            </span>{" "}
            achievement
          </p>
          <p className="mt-3 text-2xl sm:text-3xl font-bold text-emerald-300">
            {certificate.title}
          </p>
        </div>

        {/* Metadata footer */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/10 pt-6 text-sm">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-zinc-500">
              Issued
            </div>
            <div className="mt-1 text-zinc-100 font-medium">
              {formatUtcDate(certificate.issued_at)}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-widest text-zinc-500">
              {certificate.status === "revoked" && certificate.revoked_at
                ? "Revoked"
                : "Expires"}
            </div>
            <div className="mt-1 text-zinc-100 font-medium">
              {certificate.status === "revoked" && certificate.revoked_at
                ? formatUtcDate(certificate.revoked_at)
                : formatUtcDate(certificate.expires_at)}
            </div>
          </div>
          <div className="sm:text-right">
            <div className="text-[11px] uppercase tracking-widest text-zinc-500">
              Certificate ID
            </div>
            <div className="mt-1 font-mono text-xs sm:text-sm text-zinc-200 break-all">
              {certificate.certificate_code}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
