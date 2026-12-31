export const CERTIFICATE_CATEGORIES = [
  "course",
  "challenge",
  "learning_path",
  "mock_interview",
];

export const CERTIFICATE_CATEGORY_LABELS = {
  course: "Course",
  challenge: "Challenge",
  learning_path: "Learning Path",
  mock_interview: "Mock Interview",
};

export const CERTIFICATE_CODE_PATTERN = /^IB-[A-F0-9]{32}$/;
export const CERTIFICATE_SIGNATURE_PATTERN = /^[a-f0-9]{64}$/;
export const CERTIFICATE_ISSUER = "InterBrew";
export const CERTIFICATE_PAYLOAD_VERSION = 1;
export const DEFAULT_RECIPIENT_NAME = "Anonymous Architect";

export const CERTIFICATE_RULES = [
  {
    key: "course-module-foundations",
    category: "course",
    title: "Core Interview Foundations",
    description: "Complete at least 3 scenario learning modules.",
    validityDays: 730,
    requirements: [
      { metric: "completedModules", min: 3, label: "Scenario modules completed" },
    ],
  },
  {
    key: "challenge-problem-solver",
    category: "challenge",
    title: "Challenge Problem Solver",
    description: "Complete at least 3 interactive technical challenges.",
    validityDays: 730,
    requirements: [
      { metric: "completedChallenges", min: 3, label: "Challenges completed" },
    ],
  },
  {
    key: "learning-path-collections",
    category: "learning_path",
    title: "InterBrew Collection Path",
    description: "Complete at least 5 collection study modules.",
    validityDays: 730,
    requirements: [
      {
        metric: "completedCollectionModules",
        min: 5,
        label: "Collection modules completed",
      },
    ],
  },
  {
    key: "mock-interview-readiness",
    category: "mock_interview",
    title: "AI Mock Interview Readiness",
    description: "Score 75 or higher on an AI mock interview readiness report.",
    validityDays: 365,
    requirements: [
      {
        metric: "bestInterviewScore",
        min: 75,
        label: "Best AI readiness score",
      },
    ],
  },
  {
    key: "learning-path-architect",
    category: "learning_path",
    title: "Full-Stack Interview Architect",
    description:
      "Complete 3 scenario modules, 3 challenges, and 1 AI interview report with score 70+.",
    validityDays: 365,
    requirements: [
      { metric: "completedModules", min: 3, label: "Scenario modules completed" },
      { metric: "completedChallenges", min: 3, label: "Challenges completed" },
      {
        metric: "qualifiedInterviewReports",
        min: 1,
        label: "Interview reports scoring 70+",
      },
    ],
  },
];

export function getCertificateRule(ruleKey) {
  return CERTIFICATE_RULES.find((rule) => rule.key === ruleKey) || null;
}

export function formatCertificateCategory(category) {
  return CERTIFICATE_CATEGORY_LABELS[category] || "Certificate";
}

function toSafeCount(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

export function normalizeCertificateMetrics(metrics = {}) {
  return {
    completedModules: toSafeCount(metrics.completedModules),
    completedCollectionModules: toSafeCount(metrics.completedCollectionModules),
    completedChallenges: toSafeCount(metrics.completedChallenges),
    bestInterviewScore: Math.min(100, toSafeCount(metrics.bestInterviewScore)),
    qualifiedInterviewReports: toSafeCount(metrics.qualifiedInterviewReports),
  };
}

export function evaluateEligibility(ruleKey, metrics = {}) {
  const rule = getCertificateRule(ruleKey);
  if (!rule) {
    return {
      rule: null,
      eligible: false,
      progressPercent: 0,
      checks: [],
    };
  }

  const normalized = normalizeCertificateMetrics(metrics);
  const checks = rule.requirements.map((req) => {
    const current = normalized[req.metric] ?? 0;
    const met = current >= req.min;
    const ratio = req.min > 0 ? Math.min(1, current / req.min) : 1;
    return {
      metric: req.metric,
      label: req.label,
      required: req.min,
      current,
      met,
      ratio,
    };
  });

  const eligible = checks.every((check) => check.met);
  const progressPercent = checks.length
    ? Math.round(
        (checks.reduce((sum, check) => sum + check.ratio, 0) / checks.length) *
          100,
      )
    : 0;

  return {
    rule,
    eligible,
    progressPercent,
    checks,
  };
}

export function evaluateAllEligibility(metrics = {}) {
  return CERTIFICATE_RULES.map((rule) => evaluateEligibility(rule.key, metrics));
}

export function normalizeCertificateCode(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase();
}

export function isValidCertificateCode(value) {
  return CERTIFICATE_CODE_PATTERN.test(normalizeCertificateCode(value));
}

export function normalizeRecipientName(value) {
  if (typeof value !== "string") return DEFAULT_RECIPIENT_NAME;
  const cleaned = value.trim().replace(/\s+/g, " ").slice(0, 120);
  if (!cleaned || cleaned.includes("@")) return DEFAULT_RECIPIENT_NAME;
  return cleaned;
}

export function resolveCertificateStatus(record, options = {}) {
  if (!record || typeof record !== "object") return "not_found";
  if (options.signatureValid === false) return "invalid";
  if (record.revoked_at) return "revoked";

  if (record.expires_at) {
    const nowMs = options.now instanceof Date
      ? options.now.getTime()
      : options.now
        ? new Date(options.now).getTime()
        : Date.now();
    const expiresMs = new Date(record.expires_at).getTime();
    if (Number.isFinite(expiresMs) && Number.isFinite(nowMs) && expiresMs <= nowMs) {
      return "expired";
    }
  }

  return "valid";
}
