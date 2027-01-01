"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import {
  SCORE_CATEGORIES,
  SCORE_CATEGORY_LABELS,
  compareInterviewReports,
  type InterviewReportRecord,
} from "../../../lib/interviewComparison";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  GitCompare,
  Minus,
  RefreshCw,
  Tag,
  Trash2,
  AlertTriangle,
} from "lucide-react";

type SavedReport = InterviewReportRecord & { id: string };

function formatShortDate(iso: string | null) {
  if (!iso) return "Unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function DeltaPill({ delta }: { delta: number }) {
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        <ArrowUpRight className="w-3 h-3" />+{delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-red-500/15 border border-red-500/30 px-2 py-0.5 text-[11px] font-medium text-red-300">
        <ArrowDownRight className="w-3 h-3" />
        {delta}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-zinc-500/15 border border-zinc-500/30 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
      <Minus className="w-3 h-3" />0
    </span>
  );
}

export default function InterviewComparisons() {
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [topicFilter, setTopicFilter] = useState("All");
  const [tagFilter, setTagFilter] = useState("All");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTags, setEditTags] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<"json" | "csv" | null>(
    null,
  );

  const getToken = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  }, []);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        setSignedOut(true);
        setReports([]);
        return;
      }
      setSignedOut(false);

      const params = new URLSearchParams();
      if (topicFilter !== "All") params.set("topic", topicFilter);
      if (tagFilter !== "All") params.set("tag", tagFilter);
      const query = params.toString();

      const res = await fetch(
        `/api/interview-reports${query ? `?${query}` : ""}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Could not load interview reports.");
        return;
      }

      const loaded: SavedReport[] = body?.reports ?? [];
      setReports(loaded);
      setTopics(body?.topics ?? []);
      setAllTags(body?.tags ?? []);
      setSelectedIds((prev) => {
        const available = new Set(loaded.map((r) => r.id));
        const kept = prev.filter((id) => available.has(id));
        if (kept.length >= 2) return kept;
        return loaded.slice(0, Math.min(2, loaded.length)).map((r) => r.id);
      });
    } catch {
      setError("Network error while loading interview reports.");
    } finally {
      setLoading(false);
    }
  }, [getToken, tagFilter, topicFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReports();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReports]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectedReports = useMemo(
    () => reports.filter((r) => selectedIds.includes(r.id)),
    [reports, selectedIds],
  );

  const comparison = useMemo(
    () => compareInterviewReports(selectedReports),
    [selectedReports],
  );

  const startEdit = (report: SavedReport) => {
    setEditingId(report.id);
    setEditTags(Array.isArray(report.tags) ? report.tags.join(", ") : "");
    setEditNotes(report.private_notes || "");
    setConfirmDeleteId(null);
  };

  const saveEdit = async (reportId: string) => {
    setSavingId(reportId);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch(
        `/api/interview-reports/${encodeURIComponent(reportId)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            tags: editTags,
            privateNotes: editNotes,
          }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Could not update report.");
        return;
      }
      setEditingId(null);
      setNotice("Saved tags and private notes.");
      await loadReports();
    } catch {
      setError("Network error while saving notes.");
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (reportId: string) => {
    setDeletingId(reportId);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch(
        `/api/interview-reports/${encodeURIComponent(reportId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Could not delete report.");
        return;
      }
      setConfirmDeleteId(null);
      setSelectedIds((prev) => prev.filter((id) => id !== reportId));
      setNotice("Interview report permanently deleted.");
      await loadReports();
    } catch {
      setError("Network error while deleting report.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleExport = async (format: "json" | "csv") => {
    setExportingFormat(format);
    setError(null);
    try {
      const token = await getToken();
      if (!token) return;
      const params = new URLSearchParams({ format });
      if (selectedIds.length > 0) {
        params.set("ids", selectedIds.join(","));
      }
      const res = await fetch(
        `/api/interview-reports/export?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error || "Could not export reports.");
        return;
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `interbrew-interview-reports.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setError("Network error while exporting reports.");
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <section
      id="interview-comparisons"
      className="dash-fade-up rounded-2xl border border-white/10 bg-[#111214] px-6 py-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-emerald-400" />
            Mock-Interview Comparison Reports
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Compare saved attempts side by side, track resolved vs. new
            weaknesses, keep private notes, and export sanitized history.
          </p>
        </div>

        {!signedOut && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport("json")}
              disabled={exportingFormat !== null || reports.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingFormat === "json" ? "Exporting…" : "Export JSON"}
            </button>
            <button
              type="button"
              onClick={() => void handleExport("csv")}
              disabled={exportingFormat !== null || reports.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingFormat === "csv" ? "Exporting…" : "Export CSV"}
            </button>
            <button
              type="button"
              onClick={() => void loadReports()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10 disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {!signedOut && (topics.length > 0 || allTags.length > 0) && (
        <div className="flex flex-wrap gap-3 text-xs">
          {topics.length > 0 && (
            <label className="flex items-center gap-2 text-zinc-400">
              <span>Topic</span>
              <select
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="rounded-md border border-white/10 bg-black/50 px-2.5 py-1 text-zinc-200"
              >
                <option value="All">All</option>
                {topics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </label>
          )}
          {allTags.length > 0 && (
            <label className="flex items-center gap-2 text-zinc-400">
              <span>Tag</span>
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="rounded-md border border-white/10 bg-black/50 px-2.5 py-1 text-zinc-200"
              >
                <option value="All">All</option>
                {allTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {loading ? (
        <div className="animate-pulse grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="h-24 rounded-xl bg-white/5" />
          <div className="h-24 rounded-xl bg-white/5" />
        </div>
      ) : signedOut ? (
        <p className="text-sm text-zinc-400">
          Sign in to save mock-interview snapshots and compare your progress
          across attempts.
        </p>
      ) : reports.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center text-sm text-zinc-400">
          No saved mock-interview reports yet. Complete a mock interview session
          to automatically store a comparable snapshot here.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {reports.map((report) => {
              const selected = selectedIds.includes(report.id);
              const isEditing = editingId === report.id;
              const isConfirmDelete = confirmDeleteId === report.id;

              return (
                <div
                  key={report.id}
                  className={`rounded-xl border p-4 flex flex-col gap-2.5 transition-colors ${
                    selected
                      ? "border-emerald-500/45 bg-emerald-500/[0.06]"
                      : "border-white/10 bg-white/[0.02]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleSelect(report.id)}
                        className="mt-1 accent-emerald-500"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-100 truncate">
                          {report.topic}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {report.difficulty} ·{" "}
                          {formatShortDate(report.completed_at)}
                        </p>
                        <p className="text-[10px] font-mono text-zinc-500 mt-0.5 truncate">
                          {report.attempt_id}
                        </p>
                      </div>
                    </label>
                    <span className="text-lg font-bold text-emerald-300 shrink-0">
                      {report.overall_score}
                    </span>
                  </div>

                  {Array.isArray(report.tags) && report.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {report.tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] text-zinc-300"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {report.private_notes && !isEditing && (
                    <p className="text-xs text-zinc-400 line-clamp-2 italic">
                      “{report.private_notes}”
                    </p>
                  )}

                  {isEditing && (
                    <div className="space-y-2 rounded-lg border border-white/10 bg-black/40 p-2.5">
                      <input
                        type="text"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        placeholder="Tags (comma-separated)"
                        className="w-full rounded border border-white/15 bg-black/60 px-2 py-1 text-xs text-zinc-100"
                      />
                      <textarea
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder="Private notes (owner-only)"
                        className="w-full rounded border border-white/15 bg-black/60 px-2 py-1 text-xs text-zinc-100 resize-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void saveEdit(report.id)}
                          disabled={savingId === report.id}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] text-white disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          {savingId === report.id ? "Saving…" : "Save"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/5"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmDelete && (
                    <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-2.5 space-y-2">
                      <p className="text-[11px] text-red-200">
                        Permanently delete this report, its tags, and private
                        notes?
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleDelete(report.id)}
                          disabled={deletingId === report.id}
                          className="rounded bg-red-600 hover:bg-red-500 px-2.5 py-1 text-[11px] text-white disabled:opacity-50"
                        >
                          {deletingId === report.id ? "Deleting…" : "Confirm"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/5"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1 mt-auto">
                    <button
                      type="button"
                      onClick={() => startEdit(report)}
                      className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/5"
                    >
                      <Edit3 className="w-3 h-3" />
                      Notes / Tags
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(isConfirmDelete ? null : report.id);
                        setEditingId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-red-500/25 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10 ml-auto"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedReports.length >= 2 && (
            <div className="rounded-2xl border border-white/10 bg-black/35 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Side-by-Side Comparison ({comparison.attempts.length}{" "}
                    attempts)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {comparison.summary}
                  </p>
                </div>
                <DeltaPill delta={comparison.overallDelta} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {SCORE_CATEGORIES.map((category) => {
                  const item = comparison.scoreDeltas[category];
                  return (
                    <div
                      key={category}
                      className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] text-zinc-400 truncate">
                          {SCORE_CATEGORY_LABELS[category]}
                        </span>
                        <DeltaPill delta={item.delta} />
                      </div>
                      <p className="text-sm font-semibold text-zinc-100">
                        {item.baseline} → {item.latest}
                      </p>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.trend === "regressed"
                              ? "bg-red-400"
                              : "bg-emerald-400"
                          }`}
                          style={{ width: `${item.latest}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <p className="font-semibold text-emerald-300 mb-1.5">
                    Resolved Weaknesses ({comparison.resolvedWeaknesses.length})
                  </p>
                  {comparison.resolvedWeaknesses.length ? (
                    <ul className="list-disc pl-4 space-y-1 text-emerald-100/85">
                      {comparison.resolvedWeaknesses.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-zinc-500">None yet between selection.</p>
                  )}
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                  <p className="font-semibold text-amber-300 mb-1.5">
                    Newly Unresolved Issues (
                    {comparison.newlyUnresolvedIssues.length})
                  </p>
                  {comparison.newlyUnresolvedIssues.length ? (
                    <ul className="list-disc pl-4 space-y-1 text-amber-100/85">
                      {comparison.newlyUnresolvedIssues.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-zinc-500">No newly introduced issues.</p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-left text-zinc-400">
                      <th className="py-2 pr-4 font-medium w-40">Metric</th>
                      {comparison.attempts.map((attempt) => (
                        <th key={attempt.attempt_id} className="py-2 px-3 font-medium">
                          <div className="text-zinc-100">{attempt.topic}</div>
                          <div className="text-[10px] font-mono text-zinc-500">
                            {formatShortDate(attempt.completed_at)} ·{" "}
                            {attempt.attempt_id.slice(-8)}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-300">
                    <tr>
                      <td className="py-2 pr-4 text-zinc-400">Overall Score</td>
                      {comparison.attempts.map((attempt) => (
                        <td
                          key={attempt.attempt_id}
                          className="py-2 px-3 font-bold text-emerald-300"
                        >
                          {attempt.overall_score}/100
                        </td>
                      ))}
                    </tr>
                    {SCORE_CATEGORIES.map((category) => (
                      <tr key={category}>
                        <td className="py-2 pr-4 text-zinc-400">
                          {SCORE_CATEGORY_LABELS[category]}
                        </td>
                        {comparison.attempts.map((attempt) => (
                          <td key={attempt.attempt_id} className="py-2 px-3">
                            {attempt.category_scores?.[category] ?? 0}/100
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <td className="py-2 pr-4 text-zinc-400 align-top">
                        Strengths
                      </td>
                      {comparison.attempts.map((attempt) => (
                        <td
                          key={attempt.attempt_id}
                          className="py-2 px-3 align-top"
                        >
                          {(attempt.strengths ?? []).join("; ") || "—"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-zinc-400 align-top">
                        Weaknesses
                      </td>
                      {comparison.attempts.map((attempt) => (
                        <td
                          key={attempt.attempt_id}
                          className="py-2 px-3 align-top"
                        >
                          {(attempt.weaknesses ?? []).join("; ") || "—"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-zinc-400 align-top">
                        AI Feedback
                      </td>
                      {comparison.attempts.map((attempt) => (
                        <td
                          key={attempt.attempt_id}
                          className="py-2 px-3 align-top text-zinc-400"
                        >
                          {attempt.ai_feedback || "—"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-zinc-400 align-top">
                        Private Notes
                      </td>
                      {comparison.attempts.map((attempt) => (
                        <td
                          key={attempt.attempt_id}
                          className="py-2 px-3 align-top italic text-zinc-400"
                        >
                          {attempt.private_notes || "—"}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
