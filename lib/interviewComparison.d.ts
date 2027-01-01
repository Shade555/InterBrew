export type ScoreCategory =
  | "technical_accuracy"
  | "clarity"
  | "depth"
  | "problem_solving"
  | "communication";

export type CategoryScores = Record<ScoreCategory, number>;

export interface InterviewReportRecord {
  id?: string;
  user_id?: string;
  attempt_id: string;
  topic: string;
  difficulty: string;
  overall_score: number;
  category_scores: CategoryScores;
  strengths: string[];
  weaknesses: string[];
  ai_feedback: string;
  question_count: number;
  tags: string[];
  private_notes: string;
  metadata?: Record<string, unknown>;
  completed_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CategoryDelta {
  label: string;
  baseline: number;
  latest: number;
  delta: number;
  best: number;
  trend: "improved" | "regressed" | "unchanged";
}

export interface InterviewComparisonResult {
  attempts: InterviewReportRecord[];
  baseline: InterviewReportRecord | null;
  latest: InterviewReportRecord | null;
  overallDelta: number;
  overallTrend: "improved" | "regressed" | "unchanged";
  scoreDeltas: Record<ScoreCategory, CategoryDelta>;
  resolvedWeaknesses: string[];
  persistentWeaknesses: string[];
  newlyUnresolvedIssues: string[];
  newStrengths: string[];
  retainedStrengths: string[];
  droppedStrengths: string[];
  summary: string;
}

export const SCORE_CATEGORIES: ScoreCategory[];
export const SCORE_CATEGORY_LABELS: Record<ScoreCategory, string>;
export const ATTEMPT_ID_PATTERN: RegExp;

export function sanitizeAttemptId(value: unknown): string;
export function generateAttemptId(): string;
export function sanitizeText(value: unknown, maxLength?: number): string;
export function sanitizeTopic(value: unknown): string;
export function sanitizeDifficulty(value: unknown): string;
export function normalizeStringList(
  items: unknown,
  options?: { maxItems?: number; maxLength?: number },
): string[];
export function normalizeTags(tags: unknown): string[];
export function sanitizeNotes(value: unknown): string;
export function normalizeCategoryScores(raw?: unknown): CategoryScores;
export function sanitizeTranscript(
  history: unknown,
): Array<{ role: "user" | "assistant"; content: string }>;
export function buildDeterministicEvaluation(params: {
  topic?: string;
  difficulty?: string;
  transcript?: unknown;
}): {
  overall_score: number;
  category_scores: CategoryScores;
  strengths: string[];
  weaknesses: string[];
  ai_feedback: string;
  question_count: number;
  metadata: Record<string, string | number | boolean | null>;
};
export function buildReportSnapshot(params: {
  userId: string;
  attemptId: string;
  topic?: string;
  difficulty?: string;
  evaluation?: Record<string, unknown>;
  tags?: unknown;
  privateNotes?: unknown;
  completedAt?: string | Date;
}): InterviewReportRecord & { user_id: string; metadata: Record<string, unknown> };
export function canOwnerAccessReport(
  report: Record<string, unknown> | null,
  actorUserId: string | undefined,
): boolean;
export function compareInterviewReports(
  reports: InterviewReportRecord[],
): InterviewComparisonResult;
export function buildSafeExportRecords(
  reports: Array<Record<string, unknown>>,
): Array<{
  attempt_id: string;
  topic: string;
  difficulty: string;
  completed_at: string | null;
  overall_score: number;
  category_scores: CategoryScores;
  strengths: string[];
  weaknesses: string[];
  ai_feedback: string;
  question_count: number;
  tags: string[];
  private_notes: string;
}>;
export function formatReportsCsv(
  reports: Array<Record<string, unknown>>,
): string;
