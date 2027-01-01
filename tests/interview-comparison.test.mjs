import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDeterministicEvaluation,
  buildReportSnapshot,
  buildSafeExportRecords,
  canOwnerAccessReport,
  compareInterviewReports,
  formatReportsCsv,
  generateAttemptId,
  normalizeTags,
  sanitizeAttemptId,
  sanitizeNotes,
  sanitizeTranscript,
} from "../lib/interviewComparison.js";

test("generates and validates stable attempt identifiers", () => {
  const seen = new Set();
  for (let i = 0; i < 100; i += 1) {
    const id = generateAttemptId();
    assert.equal(sanitizeAttemptId(id), id, `invalid attempt id: ${id}`);
    assert.equal(seen.has(id), false, "duplicate attempt id generated");
    seen.add(id);
  }

  assert.equal(sanitizeAttemptId("valid_attempt-01"), "valid_attempt-01");
  assert.equal(sanitizeAttemptId("short"), "");
  assert.equal(sanitizeAttemptId("../bad-id!"), "");
  assert.equal(sanitizeAttemptId(null), "");
});

test("strips system prompts and control messages when sanitizing transcript", () => {
  const clean = sanitizeTranscript([
    { role: "system", content: "SECRET SYSTEM PROMPT" },
    { role: "user", content: "__start__" },
    { role: "user", content: "__greeting_request__" },
    { role: "assistant", content: "What is virtual memory?" },
    { role: "user", content: "Virtual memory maps virtual addresses because processes need isolation." },
    { role: "tool", content: "internal tool output" },
  ]);

  assert.equal(clean.length, 2);
  assert.equal(clean.some((m) => m.role === "system"), false);
  assert.equal(JSON.stringify(clean).includes("SECRET SYSTEM PROMPT"), false);
});

test("builds deterministic evaluation and persists sanitized report snapshots", () => {
  const evaluation = buildDeterministicEvaluation({
    topic: "Memory Management",
    difficulty: "Intermediate",
    transcript: [
      { role: "system", content: "MUST NEVER APPEAR" },
      { role: "assistant", content: "Explain paging vs segmentation?" },
      {
        role: "user",
        content:
          "Paging uses fixed-size pages because it avoids external fragmentation, for example 4KB pages, whereas segmentation uses variable logical units.",
      },
      { role: "assistant", content: "What is thrashing?" },
      { role: "user", content: "I don't know" },
    ],
  });

  assert.ok(evaluation.overall_score >= 0 && evaluation.overall_score <= 100);
  assert.ok(evaluation.strengths.length >= 1);
  assert.ok(evaluation.weaknesses.some((w) => /unanswered|skipped/i.test(w)));

  const snapshot = buildReportSnapshot({
    userId: "owner-uuid",
    attemptId: "MI-SNAPSHOT-0001",
    topic: "Memory Management",
    difficulty: "Intermediate",
    evaluation: {
      ...evaluation,
      metadata: {
        source: "deterministic_rubric",
        system_prompt: "DROP ME",
        api_key: "DROP ME",
        email: "hidden@example.com",
      },
    },
    tags: "OS, Virtual Memory, os, #paging!",
    privateNotes: "  Review page replacement algorithms before Friday.  ",
    completedAt: "2026-12-20T12:00:00.000Z",
  });

  assert.equal(snapshot.user_id, "owner-uuid");
  assert.equal(snapshot.attempt_id, "MI-SNAPSHOT-0001");
  assert.deepEqual(snapshot.tags, ["os", "virtual-memory", "paging"]);
  assert.equal(snapshot.private_notes, "Review page replacement algorithms before Friday.");
  assert.equal(Object.hasOwn(snapshot.metadata, "system_prompt"), false);
  assert.equal(Object.hasOwn(snapshot.metadata, "api_key"), false);
  assert.equal(Object.hasOwn(snapshot.metadata, "email"), false);

  assert.throws(() =>
    buildReportSnapshot({
      userId: "",
      attemptId: "MI-SNAPSHOT-0002",
      evaluation,
    }),
  );
  assert.throws(() =>
    buildReportSnapshot({
      userId: "owner-uuid",
      attemptId: "bad!",
      evaluation,
    }),
  );
});

test("compares multiple attempts accurately and highlights improvements and new issues", () => {
  const attempt1 = {
    attempt_id: "MI-ATTEMPT-0001",
    topic: "Deadlocks",
    difficulty: "Intermediate",
    completed_at: "2026-12-01T10:00:00.000Z",
    overall_score: 58,
    category_scores: {
      technical_accuracy: 60,
      clarity: 55,
      depth: 50,
      problem_solving: 62,
      communication: 63,
    },
    strengths: ["Clear and composed communication"],
    weaknesses: [
      "Limited concrete examples or trade-off analysis",
      "Brief answers lacking technical depth",
    ],
  };

  const attempt2 = {
    attempt_id: "MI-ATTEMPT-0002",
    topic: "Deadlocks",
    difficulty: "Intermediate",
    completed_at: "2026-12-15T10:00:00.000Z",
    overall_score: 78,
    category_scores: {
      technical_accuracy: 80,
      clarity: 78,
      depth: 74,
      problem_solving: 76,
      communication: 82,
    },
    strengths: [
      "Clear and composed communication",
      "Effective use of reasoning and concrete examples",
    ],
    weaknesses: [
      "Brief answers lacking technical depth",
      "Missed banker's algorithm complexity",
    ],
  };

  // Pass intentionally out of chronological order to verify sorting.
  const result = compareInterviewReports([attempt2, attempt1]);

  assert.equal(result.baseline.attempt_id, "MI-ATTEMPT-0001");
  assert.equal(result.latest.attempt_id, "MI-ATTEMPT-0002");
  assert.equal(result.overallDelta, 20);
  assert.equal(result.overallTrend, "improved");
  assert.equal(result.scoreDeltas.depth.delta, 24);
  assert.equal(result.scoreDeltas.depth.trend, "improved");
  assert.deepEqual(result.resolvedWeaknesses, [
    "Limited concrete examples or trade-off analysis",
  ]);
  assert.deepEqual(result.persistentWeaknesses, [
    "Brief answers lacking technical depth",
  ]);
  assert.deepEqual(result.newlyUnresolvedIssues, [
    "Missed banker's algorithm complexity",
  ]);
  assert.deepEqual(result.newStrengths, [
    "Effective use of reasoning and concrete examples",
  ]);
  assert.deepEqual(result.retainedStrengths, ["Clear and composed communication"]);
  assert.ok(result.summary.includes("+20 points"));

  // Single attempt returns neutral comparison
  const single = compareInterviewReports([attempt1]);
  assert.equal(single.overallDelta, 0);
  assert.equal(single.overallTrend, "unchanged");
});

test("enforces owner access checks and sanitizes tags and notes", () => {
  const report = { user_id: "owner-1" };
  assert.equal(canOwnerAccessReport(report, "owner-1"), true);
  assert.equal(canOwnerAccessReport(report, "other-2"), false);
  assert.equal(canOwnerAccessReport(report, ""), false);
  assert.equal(canOwnerAccessReport(null, "owner-1"), false);

  assert.deepEqual(normalizeTags(["DSA", " dsa ", "Graphs & Trees"]), [
    "dsa",
    "graphs-trees",
  ]);
  assert.equal(sanitizeNotes("a".repeat(2500)).length, 2000);
});

test("exports only allowlisted fields and neutralizes CSV formula injection", () => {
  const rawReports = [
    {
      id: "internal-row-uuid",
      user_id: "private-user-uuid",
      email: "private@example.com",
      system: "TOP SECRET SYSTEM PROMPT",
      system_prompt: "TOP SECRET SYSTEM PROMPT",
      api_key: "sk-live-secret",
      token: "bearer-secret",
      attempt_id: "MI-EXPORT-0001",
      topic: "Scheduling",
      difficulty: "Hard",
      completed_at: "2026-12-20T09:30:00.000Z",
      overall_score: 82,
      category_scores: {
        technical_accuracy: 85,
        clarity: 80,
        depth: 82,
        problem_solving: 78,
        communication: 85,
      },
      strengths: ["Strong preemption explanation"],
      weaknesses: ["Could detail CFS latency targets"],
      ai_feedback: "Great improvement across runs.",
      question_count: 8,
      tags: ["os", "scheduling"],
      private_notes: "=SUM(A1:A2) review notes",
    },
  ];

  const safeJson = buildSafeExportRecords(rawReports);
  assert.equal(safeJson.length, 1);
  assert.equal(Object.hasOwn(safeJson[0], "id"), false);
  assert.equal(Object.hasOwn(safeJson[0], "user_id"), false);
  assert.equal(Object.hasOwn(safeJson[0], "email"), false);
  assert.equal(Object.hasOwn(safeJson[0], "system"), false);
  assert.equal(Object.hasOwn(safeJson[0], "system_prompt"), false);
  assert.equal(Object.hasOwn(safeJson[0], "api_key"), false);
  assert.equal(Object.hasOwn(safeJson[0], "token"), false);
  assert.equal(safeJson[0].attempt_id, "MI-EXPORT-0001");

  const csv = formatReportsCsv(rawReports);
  assert.equal(csv.includes("TOP SECRET"), false);
  assert.equal(csv.includes("sk-live-secret"), false);
  assert.equal(csv.includes("private@example.com"), false);
  assert.equal(csv.includes('"\'=SUM(A1:A2) review notes"'), true);
});
