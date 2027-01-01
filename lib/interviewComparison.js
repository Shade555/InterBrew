export const SCORE_CATEGORIES = [
  "technical_accuracy",
  "clarity",
  "depth",
  "problem_solving",
  "communication",
];

export const SCORE_CATEGORY_LABELS = {
  technical_accuracy: "Technical Accuracy",
  clarity: "Clarity",
  depth: "Depth",
  problem_solving: "Problem Solving",
  communication: "Communication",
};

export const ATTEMPT_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

const FORBIDDEN_EXPORT_KEY_PATTERN =
  /(secret|token|password|api[_-]?key|system|prompt|authorization|cookie|email|user_id)/i;

function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(100, Math.max(0, Math.round(num)));
}

export function sanitizeAttemptId(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return ATTEMPT_ID_PATTERN.test(trimmed) ? trimmed : "";
}

export function generateAttemptId() {
  const ts = Date.now().toString(36).toUpperCase();
  let rand = "";
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    globalThis.crypto.getRandomValues(bytes);
    rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  } else {
    rand = Math.random().toString(16).slice(2, 14).padEnd(12, "0").toUpperCase();
  }
  return `MI-${ts}-${rand}`;
}

export function sanitizeText(value, maxLength = 500) {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").trim().slice(0, maxLength);
}

export function sanitizeTopic(value) {
  return sanitizeText(value, 160).replace(/\s+/g, " ") || "Operating Systems";
}

export function sanitizeDifficulty(value) {
  const cleaned = sanitizeText(value, 40).replace(/\s+/g, " ");
  return cleaned || "Intermediate";
}

export function normalizeStringList(items, { maxItems = 8, maxLength = 140 } = {}) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const text = sanitizeText(String(item ?? ""), maxLength).replace(/\s+/g, " ");
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length >= maxItems) break;
  }
  return result;
}

export function normalizeTags(tags) {
  const source = Array.isArray(tags)
    ? tags
    : typeof tags === "string"
      ? tags.split(",")
      : [];
  const seen = new Set();
  const result = [];
  for (const raw of source) {
    const tag = String(raw ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 32);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    result.push(tag);
    if (result.length >= 10) break;
  }
  return result;
}

export function sanitizeNotes(value) {
  return sanitizeText(value, 2000);
}

export function normalizeCategoryScores(raw = {}) {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const result = {};
  for (const key of SCORE_CATEGORIES) {
    result[key] = clampScore(input[key] ?? 0);
  }
  return result;
}

/**
 * Strips system prompts, control tokens, and non-conversation messages before
 * scoring or persisting any summary metadata.
 */
export function sanitizeTranscript(history) {
  if (!Array.isArray(history)) return [];
  const clean = [];
  for (const entry of history.slice(-60)) {
    if (!entry || typeof entry !== "object") continue;
    const role = entry.role;
    if (role !== "user" && role !== "assistant") continue;
    const content = sanitizeText(entry.content, 1500);
    if (!content) continue;
    if (content === "__start__" || content === "__greeting_request__") continue;
    clean.push({ role, content });
  }
  return clean;
}

function isDontKnowAnswer(text) {
  return /\b(i don'?t know|not sure|cannot answer|can'?t answer|no idea|skip)\b/i.test(
    text,
  );
}

export function buildDeterministicEvaluation({
  topic = "Operating Systems",
  difficulty = "Intermediate",
  transcript = [],
}) {
  const clean = sanitizeTranscript(transcript);
  const userAnswers = clean.filter((msg) => msg.role === "user");
  const assistantTurns = clean.filter((msg) => msg.role === "assistant");
  const questionCount = Math.max(
    userAnswers.length,
    assistantTurns.filter((msg) => msg.content.includes("?")).length,
  );

  const answerCount = userAnswers.length;
  const wordCounts = userAnswers.map((msg) =>
    msg.content.split(/\s+/).filter(Boolean).length,
  );
  const avgWords = answerCount
    ? wordCounts.reduce((sum, n) => sum + n, 0) / answerCount
    : 0;
  const dontKnowCount = userAnswers.filter((msg) =>
    isDontKnowAnswer(msg.content),
  ).length;
  const structuredCount = userAnswers.filter((msg) =>
    /\b(for example|because|therefore|however|trade[- ]?off|first|second|advantage|disadvantage)\b/i.test(
      msg.content,
    ),
  ).length;
  const answeredRatio = answerCount ? (answerCount - dontKnowCount) / answerCount : 0;
  const exampleRatio = answerCount ? structuredCount / answerCount : 0;

  const technicalAccuracy = clampScore(
    answerCount ? 45 + answeredRatio * 40 + exampleRatio * 10 : 0,
  );
  const clarity = clampScore(
    answerCount
      ? 42 + Math.min(35, avgWords * 1.1) + Math.min(18, exampleRatio * 20)
      : 0,
  );
  const depth = clampScore(
    answerCount
      ? 35 + Math.min(40, avgWords * 1.35) + Math.min(20, exampleRatio * 25)
      : 0,
  );
  const problemSolving = clampScore(
    answerCount ? 40 + answeredRatio * 35 + Math.min(20, exampleRatio * 25) : 0,
  );
  const communication = clampScore(
    answerCount ? 48 + Math.min(30, avgWords * 0.9) + answeredRatio * 17 : 0,
  );

  const categoryScores = normalizeCategoryScores({
    technical_accuracy: technicalAccuracy,
    clarity,
    depth,
    problem_solving: problemSolving,
    communication,
  });

  const overallScore = clampScore(
    SCORE_CATEGORIES.reduce((sum, key) => sum + categoryScores[key], 0) /
      SCORE_CATEGORIES.length,
  );

  const strengths = [];
  const weaknesses = [];

  if (answeredRatio >= 0.8 && answerCount > 0) {
    strengths.push("Consistent completion across interview questions");
  }
  if (avgWords >= 22) {
    strengths.push("Detailed, substantive explanations");
  }
  if (exampleRatio >= 0.35) {
    strengths.push("Effective use of reasoning and concrete examples");
  }
  if (communication >= 75) {
    strengths.push("Clear and composed communication");
  }
  if (strengths.length === 0 && answerCount > 0) {
    strengths.push("Completed the mock interview session");
  }

  if (dontKnowCount > 0) {
    weaknesses.push("Unanswered or skipped technical questions");
  }
  if (avgWords < 18) {
    weaknesses.push("Brief answers lacking technical depth");
  }
  if (exampleRatio < 0.3) {
    weaknesses.push("Limited concrete examples or trade-off analysis");
  }
  if (questionCount < 5) {
    weaknesses.push("Short session coverage across subtopics");
  }

  const aiFeedback =
    answerCount === 0
      ? `No candidate answers were recorded for this ${difficulty} ${topic} mock interview.`
      : overallScore >= 80
        ? `Strong performance in this ${difficulty} ${topic} interview. Continue deepening trade-off analysis and edge cases.`
        : overallScore >= 60
          ? `Solid foundation in ${topic}. Focus on richer examples and addressing gaps highlighted in the weaknesses list.`
          : `Early progress in ${topic}. Review core fundamentals, practice structured answers with examples, and retake this topic to measure improvement.`;

  return {
    overall_score: overallScore,
    category_scores: categoryScores,
    strengths: normalizeStringList(strengths),
    weaknesses: normalizeStringList(weaknesses),
    ai_feedback: sanitizeText(aiFeedback, 4000),
    question_count: questionCount,
    metadata: {
      source: "deterministic_rubric",
      answer_count: answerCount,
      avg_answer_words: Math.round(avgWords),
    },
  };
}

export function buildReportSnapshot({
  userId,
  attemptId,
  topic,
  difficulty,
  evaluation,
  tags = [],
  privateNotes = "",
  completedAt = new Date().toISOString(),
}) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("Authenticated user ID is required");
  }
  const safeAttemptId = sanitizeAttemptId(attemptId);
  if (!safeAttemptId) {
    throw new Error("A valid stable attemptId (8-80 alphanumeric, _, -) is required");
  }

  const categoryScores = normalizeCategoryScores(evaluation?.category_scores);
  const computedOverall = SCORE_CATEGORIES.reduce(
    (sum, key) => sum + categoryScores[key],
    0,
  ) / SCORE_CATEGORIES.length;

  const overallScore =
    evaluation?.overall_score !== undefined &&
    Number.isFinite(Number(evaluation.overall_score))
      ? clampScore(evaluation.overall_score)
      : clampScore(computedOverall);

  const safeMeta = {};
  if (evaluation?.metadata && typeof evaluation.metadata === "object") {
    for (const [key, value] of Object.entries(evaluation.metadata)) {
      if (FORBIDDEN_EXPORT_KEY_PATTERN.test(key)) continue;
      if (["string", "number", "boolean"].includes(typeof value) || value === null) {
        safeMeta[key] = value;
      }
    }
  }

  const completedDate = new Date(completedAt);
  const completedIso = Number.isNaN(completedDate.getTime())
    ? new Date().toISOString()
    : completedDate.toISOString();

  return {
    user_id: userId,
    attempt_id: safeAttemptId,
    topic: sanitizeTopic(topic),
    difficulty: sanitizeDifficulty(difficulty),
    overall_score: overallScore,
    category_scores: categoryScores,
    strengths: normalizeStringList(evaluation?.strengths),
    weaknesses: normalizeStringList(evaluation?.weaknesses),
    ai_feedback: sanitizeText(evaluation?.ai_feedback, 4000),
    question_count: Math.min(
      200,
      Math.max(0, Math.floor(Number(evaluation?.question_count) || 0)),
    ),
    tags: normalizeTags(tags),
    private_notes: sanitizeNotes(privateNotes),
    metadata: safeMeta,
    completed_at: completedIso,
  };
}

export function canOwnerAccessReport(report, actorUserId) {
  if (!report || typeof report !== "object") return false;
  if (typeof actorUserId !== "string" || !actorUserId.trim()) return false;
  return report.user_id === actorUserId;
}

function toNormalizedSet(list) {
  const map = new Map();
  for (const item of normalizeStringList(list, { maxItems: 50, maxLength: 200 })) {
    map.set(item.toLowerCase(), item);
  }
  return map;
}

export function compareInterviewReports(reports = []) {
  const list = Array.isArray(reports) ? reports.filter(Boolean) : [];
  if (list.length < 2) {
    return {
      attempts: list,
      baseline: list[0] ?? null,
      latest: list[0] ?? null,
      overallDelta: 0,
      overallTrend: "unchanged",
      scoreDeltas: {},
      resolvedWeaknesses: [],
      persistentWeaknesses: [],
      newlyUnresolvedIssues: [],
      newStrengths: [],
      retainedStrengths: [],
      droppedStrengths: [],
      summary: "Select at least two saved mock-interview attempts to compare.",
    };
  }

  const ordered = [...list].sort((a, b) => {
    const aTime = new Date(a.completed_at || a.created_at || 0).getTime();
    const bTime = new Date(b.completed_at || b.created_at || 0).getTime();
    if (aTime !== bTime) return aTime - bTime;
    return String(a.attempt_id || "").localeCompare(String(b.attempt_id || ""));
  });

  const baseline = ordered[0];
  const latest = ordered[ordered.length - 1];
  const baselineOverall = clampScore(baseline.overall_score);
  const latestOverall = clampScore(latest.overall_score);
  const overallDelta = latestOverall - baselineOverall;
  const overallTrend =
    overallDelta > 0 ? "improved" : overallDelta < 0 ? "regressed" : "unchanged";

  const baseCategories = normalizeCategoryScores(baseline.category_scores);
  const latestCategories = normalizeCategoryScores(latest.category_scores);

  const scoreDeltas = {};
  for (const category of SCORE_CATEGORIES) {
    const baseVal = baseCategories[category];
    const latestVal = latestCategories[category];
    const delta = latestVal - baseVal;
    const allVals = ordered.map(
      (item) => normalizeCategoryScores(item.category_scores)[category],
    );
    scoreDeltas[category] = {
      label: SCORE_CATEGORY_LABELS[category],
      baseline: baseVal,
      latest: latestVal,
      delta,
      best: Math.max(...allVals),
      trend: delta > 0 ? "improved" : delta < 0 ? "regressed" : "unchanged",
    };
  }

  const baseWeak = toNormalizedSet(baseline.weaknesses);
  const latestWeak = toNormalizedSet(latest.weaknesses);
  const resolvedWeaknesses = [];
  const persistentWeaknesses = [];
  const newlyUnresolvedIssues = [];

  for (const [key, label] of baseWeak.entries()) {
    if (latestWeak.has(key)) persistentWeaknesses.push(label);
    else resolvedWeaknesses.push(label);
  }
  for (const [key, label] of latestWeak.entries()) {
    if (!baseWeak.has(key)) newlyUnresolvedIssues.push(label);
  }

  const baseStrong = toNormalizedSet(baseline.strengths);
  const latestStrong = toNormalizedSet(latest.strengths);
  const retainedStrengths = [];
  const droppedStrengths = [];
  const newStrengths = [];

  for (const [key, label] of baseStrong.entries()) {
    if (latestStrong.has(key)) retainedStrengths.push(label);
    else droppedStrengths.push(label);
  }
  for (const [key, label] of latestStrong.entries()) {
    if (!baseStrong.has(key)) newStrengths.push(label);
  }

  const deltaText =
    overallDelta > 0
      ? `improved by +${overallDelta} points`
      : overallDelta < 0
        ? `dropped by ${overallDelta} points`
        : "remained unchanged";

  const summary = `Across ${ordered.length} selected attempts, overall score ${deltaText} (${baselineOverall} → ${latestOverall}), with ${resolvedWeaknesses.length} resolved weakness(es) and ${newlyUnresolvedIssues.length} newly unresolved issue(s).`;

  return {
    attempts: ordered,
    baseline,
    latest,
    overallDelta,
    overallTrend,
    scoreDeltas,
    resolvedWeaknesses,
    persistentWeaknesses,
    newlyUnresolvedIssues,
    newStrengths,
    retainedStrengths,
    droppedStrengths,
    summary,
  };
}

/**
 * Projects saved report rows to a strict export allowlist so secrets, system
 * prompts, user IDs, emails, and unrelated metadata can never be exported.
 */
export function buildSafeExportRecords(reports = []) {
  const list = Array.isArray(reports) ? reports : [];
  return list.map((report) => ({
    attempt_id: sanitizeAttemptId(report.attempt_id) || String(report.attempt_id || ""),
    topic: sanitizeTopic(report.topic),
    difficulty: sanitizeDifficulty(report.difficulty),
    completed_at: report.completed_at
      ? new Date(report.completed_at).toISOString()
      : null,
    overall_score: clampScore(report.overall_score),
    category_scores: normalizeCategoryScores(report.category_scores),
    strengths: normalizeStringList(report.strengths),
    weaknesses: normalizeStringList(report.weaknesses),
    ai_feedback: sanitizeText(report.ai_feedback, 4000),
    question_count: Math.max(0, Math.floor(Number(report.question_count) || 0)),
    tags: normalizeTags(report.tags),
    private_notes: sanitizeNotes(report.private_notes),
  }));
}

function escapeCsvCell(value) {
  let str = String(value ?? "");
  // Neutralize spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function formatReportsCsv(reports = []) {
  const safeRecords = buildSafeExportRecords(reports);
  const headers = [
    "attempt_id",
    "topic",
    "difficulty",
    "completed_at",
    "overall_score",
    ...SCORE_CATEGORIES,
    "question_count",
    "strengths",
    "weaknesses",
    "tags",
    "ai_feedback",
    "private_notes",
  ];

  const rows = safeRecords.map((record) =>
    [
      record.attempt_id,
      record.topic,
      record.difficulty,
      record.completed_at ?? "",
      record.overall_score,
      ...SCORE_CATEGORIES.map((category) => record.category_scores[category]),
      record.question_count,
      record.strengths.join("; "),
      record.weaknesses.join("; "),
      record.tags.join(", "),
      record.ai_feedback,
      record.private_notes,
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
}
