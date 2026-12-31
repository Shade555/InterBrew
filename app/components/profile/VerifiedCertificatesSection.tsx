"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  History,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from "lucide-react";

interface EligibilityCheck {
  metric: string;
  label: string;
  required: number;
  current: number;
  met: boolean;
}

interface EligibilityItem {
  rule: {
    key: string;
    category: string;
    title: string;
    description: string;
    validityDays: number;
  };
  eligible: boolean;
  alreadyIssued: boolean;
  progressPercent: number;
  checks: EligibilityCheck[];
}

interface OwnedCertificate {
  id: string;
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
  revocation_reason: string | null;
  status: "valid" | "revoked" | "expired" | "invalid" | "not_found";
  signature_fingerprint: string;
  signature_verified: boolean | null;
  verify_path: string;
}

interface AuditEvent {
  id: string;
  certificate_id: string;
  event_type: "issued" | "revoked" | "downloaded";
  metadata: Record<string, unknown>;
  created_at: string;
}

function formatDate(iso: string | null) {
  if (!iso) return "No expiration";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({ status }: { status: OwnedCertificate["status"] }) {
  if (status === "valid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
        <ShieldCheck className="w-3 h-3" /> Valid
      </span>
    );
  }
  if (status === "revoked") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/35 px-2.5 py-0.5 text-[11px] font-medium text-red-300">
        <ShieldX className="w-3 h-3" /> Revoked
      </span>
    );
  }
  if (status === "expired") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/35 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
        <Clock className="w-3 h-3" /> Expired
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/35 px-2.5 py-0.5 text-[11px] font-medium text-red-300">
      <ShieldAlert className="w-3 h-3" /> Invalid
    </span>
  );
}

export default function VerifiedCertificatesSection() {
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [signingConfigured, setSigningConfigured] = useState(true);
  const [eligibility, setEligibility] = useState<EligibilityItem[]>([]);
  const [certificates, setCertificates] = useState<OwnedCertificate[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [issuingKey, setIssuingKey] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revokeTargetId, setRevokeTargetId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [openAuditId, setOpenAuditId] = useState<string | null>(null);

  const getAccessToken = useCallback(async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setSignedOut(true);
        setLoading(false);
        return;
      }
      setSignedOut(false);

      const response = await fetch("/api/certificates", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error || "Could not load verified certificates.");
        return;
      }

      setEligibility(data?.eligibility ?? []);
      setCertificates(data?.certificates ?? []);
      setAuditEvents(data?.auditEvents ?? []);
      setSigningConfigured(data?.signingConfigured !== false);
    } catch {
      setError("Network error while loading verified certificates.");
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const handleIssue = async (ruleKey: string) => {
    setIssuingKey(ruleKey);
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setSignedOut(true);
        return;
      }
      const response = await fetch("/api/certificates", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ruleKey }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error || "Could not issue certificate.");
        return;
      }
      setNotice("Verified certificate issued! You can now share or download it.");
      await loadData();
    } catch {
      setError("Network error while issuing certificate.");
    } finally {
      setIssuingKey(null);
    }
  };

  const handleCopyShareLink = async (cert: OwnedCertificate) => {
    const shareUrl = `${window.location.origin}${cert.verify_path}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(cert.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError("Could not copy share link to clipboard.");
    }
  };

  const handleDownload = async (cert: OwnedCertificate) => {
    setDownloadingId(cert.id);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setSignedOut(true);
        return;
      }
      const response = await fetch(
        `/api/certificates/${encodeURIComponent(cert.id)}/download`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setError(data?.error || "Could not download certificate.");
        return;
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `interbrew-certificate-${cert.certificate_code}.svg`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      await loadData();
    } catch {
      setError("Network error while downloading certificate.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRevoke = async (certId: string) => {
    setRevokingId(certId);
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setSignedOut(true);
        return;
      }
      const response = await fetch(
        `/api/certificates/${encodeURIComponent(certId)}/revoke`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: revokeReason.trim() || undefined }),
        },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error || "Could not revoke certificate.");
        return;
      }
      setRevokeTargetId(null);
      setRevokeReason("");
      setNotice("Certificate revoked. Public verification now displays its revoked status.");
      await loadData();
    } catch {
      setError("Network error while revoking certificate.");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div id="verified-certificates" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-white text-xl font-semibold flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-400" />
            Verified Shareable Certificates
          </h2>
          <p className="text-gray-400 text-xs mt-1">
            Server-verified credentials with tamper-resistant signatures, public
            verification links, and full owner revocation control.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/verify"
            className="text-xs text-zinc-300 hover:text-white px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 transition-colors"
          >
            Public Verifier
          </Link>
          {!signedOut && (
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {!signingConfigured && !loading && !signedOut && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Server signing secret (<code>CERTIFICATE_SIGNING_SECRET</code>) is
            not configured yet. New issuance and signature checks require it.
          </span>
        </div>
      )}

      {loading ? (
        <div className="animate-pulse grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-28 rounded-xl bg-white/5 border border-white/10" />
          <div className="h-28 rounded-xl bg-white/5 border border-white/10" />
        </div>
      ) : signedOut ? (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center">
          <p className="text-sm text-gray-300">
            Sign in to check your certificate eligibility, issue verified
            credentials, and manage shared links.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <h3 className="text-sm font-medium text-zinc-200">
              Your Issued Certificates ({certificates.length})
            </h3>
            {certificates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-5 text-sm text-gray-400">
                No verified certificates issued yet. Complete an eligible track
                below to claim your first shareable credential.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {certificates.map((cert) => {
                  const certEvents = auditEvents.filter(
                    (event) => event.certificate_id === cert.id,
                  );
                  const isRevokeOpen = revokeTargetId === cert.id;
                  const isAuditOpen = openAuditId === cert.id;

                  return (
                    <div
                      key={cert.id}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] uppercase tracking-wider text-emerald-400/90">
                            {cert.category_label}
                          </p>
                          <h4 className="text-white font-semibold text-sm mt-0.5 truncate">
                            {cert.title}
                          </h4>
                          <p className="text-[11px] font-mono text-gray-500 mt-1 break-all">
                            {cert.certificate_code}
                          </p>
                        </div>
                        <StatusBadge status={cert.status} />
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
                        <span>Issued: {formatDate(cert.issued_at)}</span>
                        <span>Expires: {formatDate(cert.expires_at)}</span>
                        {cert.revoked_at && (
                          <span className="text-red-300">
                            Revoked: {formatDate(cert.revoked_at)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyShareLink(cert)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-xs text-zinc-200 transition-colors"
                        >
                          {copiedId === cert.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy Link
                            </>
                          )}
                        </button>

                        <Link
                          href={cert.verify_path}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-xs text-zinc-200 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Verify Page
                        </Link>

                        <button
                          type="button"
                          onClick={() => void handleDownload(cert)}
                          disabled={downloadingId === cert.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1.5 text-xs text-emerald-200 transition-colors disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloadingId === cert.id ? "Preparing…" : "Download SVG"}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenAuditId(isAuditOpen ? null : cert.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 hover:bg-white/5 px-2.5 py-1.5 text-xs text-gray-300 transition-colors"
                        >
                          <History className="w-3.5 h-3.5" />
                          Audit ({certEvents.length})
                        </button>

                        {!cert.revoked_at && (
                          <button
                            type="button"
                            onClick={() => {
                              setRevokeTargetId(isRevokeOpen ? null : cert.id);
                              setRevokeReason("");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1.5 text-xs text-red-300 transition-colors ml-auto"
                          >
                            <ShieldX className="w-3.5 h-3.5" />
                            Revoke
                          </button>
                        )}
                      </div>

                      {isRevokeOpen && (
                        <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 space-y-2">
                          <p className="text-xs text-red-200">
                            Revoking marks this certificate permanently invalid on
                            its public verification page. Your reason is kept
                            private in your audit trail.
                          </p>
                          <input
                            type="text"
                            value={revokeReason}
                            onChange={(e) => setRevokeReason(e.target.value)}
                            maxLength={240}
                            placeholder="Optional private reason"
                            className="w-full rounded-md border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-red-400/60 focus:outline-none"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRevoke(cert.id)}
                              disabled={revokingId === cert.id}
                              className="rounded-md bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                            >
                              {revokingId === cert.id
                                ? "Revoking…"
                                : "Confirm Revoke"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRevokeTargetId(null);
                                setRevokeReason("");
                              }}
                              className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {isAuditOpen && (
                        <div className="rounded-lg border border-white/10 bg-black/40 p-3 space-y-2">
                          <p className="text-[11px] uppercase tracking-wider text-zinc-400">
                            Owner Audit Trail
                          </p>
                          {certEvents.length === 0 ? (
                            <p className="text-xs text-gray-500">
                              No audit events recorded yet.
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {certEvents.map((event) => (
                                <li
                                  key={event.id}
                                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300"
                                >
                                  <span className="capitalize font-medium text-emerald-300">
                                    {event.event_type}
                                  </span>
                                  <span className="text-gray-500">
                                    {formatDateTime(event.created_at)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2 border-t border-white/10">
            <h3 className="text-sm font-medium text-zinc-200">
              Certificate Eligibility Tracks
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {eligibility.map((item) => (
                <div
                  key={item.rule.key}
                  className="rounded-xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3"
                >
                  <div>
                    <span className="text-[10px] uppercase tracking-widest text-zinc-400">
                      {item.rule.category.replace("_", " ")}
                    </span>
                    <h4 className="text-sm font-semibold text-white mt-0.5">
                      {item.rule.title}
                    </h4>
                    <p className="text-xs text-gray-400 mt-1">
                      {item.rule.description}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {item.checks.map((check) => (
                      <div
                        key={check.metric}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="text-gray-400">{check.label}</span>
                        <span
                          className={
                            check.met ? "text-emerald-400 font-medium" : "text-zinc-300"
                          }
                        >
                          {check.current}/{check.required}
                        </span>
                      </div>
                    ))}
                    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mt-2">
                      <div
                        className={`h-full rounded-full transition-all ${
                          item.eligible ? "bg-emerald-400" : "bg-emerald-600/70"
                        }`}
                        style={{ width: `${item.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-auto pt-1">
                    {item.alreadyIssued ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Certificate issued
                      </span>
                    ) : item.eligible ? (
                      <button
                        type="button"
                        onClick={() => void handleIssue(item.rule.key)}
                        disabled={issuingKey === item.rule.key || !signingConfigured}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50"
                      >
                        <Award className="w-3.5 h-3.5" />
                        {issuingKey === item.rule.key
                          ? "Issuing…"
                          : "Issue Verified Certificate"}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                        <Lock className="w-3.5 h-3.5" />
                        {item.progressPercent}% complete
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
