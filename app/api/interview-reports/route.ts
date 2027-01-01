import { NextRequest, NextResponse } from "next/server";
import { Groq } from "groq-sdk";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import {
  buildDeterministicEvaluation,
  buildReportSnapshot,
  generateAttemptId,
  normalizeCategoryScores,
  normalizeStringList,
  sanitizeAttemptId,
  sanitizeDifficulty,
  sanitizeText,
  sanitizeTopic,
  sanitizeTranscript,
} from "@/lib/interviewComparison";

const REPORT_SELECT =
  "id, attempt_id, topic, difficulty, overall_score, category_scores, strengths, weaknesses, ai_feedback, question_count, tags, private_notes, metadata, completed_at, created_at, updated_at";

function isMissingTableError(error: { code?: string } | null | undefined) {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

function isUniqueViolation(error: { code?: string } | null | undefined) {
  return error?.code === "23505";
}

async function tryGroqEvaluation({
  topic,
  difficulty,
  transcript,
}: {
  topic: string;
  difficulty: string;
  transcript: Array<{ role: "user" | "assistant"; content: string }>;
}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  const userAnswers = transcript.filter((entry) => entry.role === "user");
  if (userAnswers.length === 0) return null;

  try {
    const groq = new Groq({ apiKey });
    const excerpt = transcript
      .slice(-20)
      .map((entry) => `${entry.role === "user" ? "Candidate" : "Interviewer"}: ${entry.content}`)
      .join("\n");

    const prompt = `Evaluate this completed ${difficulty} mock interview on "${topic}".
Return ONLY a JSON object with this exact shape:
{
  "overall_score": <integer 0-100>,
  "category_scores": {
    "technical_accuracy": <integer 0-100>,
    "clarity": <integer 0-100>,
    "depth": <integer 0-100>,
    "problem_solving": <integer 0-100>,
    "communication": <integer 0-100>
  },
  "strengths": ["<short strength>", ...],
  "weaknesses": ["<short weakness>", ...],
  "ai_feedback": "<2-3 concise, actionable sentences>"
}

Conversation excerpt:
${excerpt}`;

    const completion = await groq.chat.completions.create({
      model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      max_completion_tokens: 450,
      messages: [{ role: "user", content: prompt }],
    });

    const content = completion.choices?.[0]?.message?.content || "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed || typeof parsed !== "object") return null;

    const categoryScores = normalizeCategoryScores(parsed.category_scores);
    const overallRaw = Number(parsed.overall_score);
    const overallScore = Number.isFinite(overallRaw)
      ? Math.min(100, Math.max(0, Math.round(overallRaw)))
      : Math.round(
          Object.values(categoryScores).reduce((sum, n) => sum + n, 0) / 5,
        );

    return {
      overall_score: overallScore,
      category_scores: categoryScores,
      strengths: normalizeStringList(parsed.strengths),
      weaknesses: normalizeStringList(parsed.weaknesses),
      ai_feedback: sanitizeText(parsed.ai_feedback, 4000),
      question_count: Math.max(
        userAnswers.length,
        transcript.filter((m) => m.role === "assistant" && m.content.includes("?")).length,
      ),
      metadata: {
        source: "groq_ai",
        answer_count: userAnswers.length,
      },
    };
  } catch (err) {
    console.warn("Groq interview report evaluation fallback:", err);
    return null;
  }
}

export async function GET(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  try {
    const url = new URL(req.url);
    const topicFilter = url.searchParams.get("topic")?.trim() || "";
    const tagFilter = url.searchParams.get("tag")?.trim().toLowerCase() || "";

    let query = authenticated.supabase
      .from("mock_interview_reports")
      .select(REPORT_SELECT)
      .eq("user_id", authenticated.user.id)
      .order("completed_at", { ascending: false })
      .limit(100);

    if (topicFilter && topicFilter !== "All") {
      query = query.eq("topic", topicFilter);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          {
            error:
              "Interview comparison table is not configured yet. Run scripts/create_mock_interview_reports.sql.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: "Could not load interview reports" },
        { status: 500 },
      );
    }

    const allReports = data ?? [];
    const reports = tagFilter
      ? allReports.filter(
          (row) =>
            Array.isArray(row.tags) &&
            row.tags.some((t: unknown) => String(t).toLowerCase() === tagFilter),
        )
      : allReports;

    const topics = Array.from(
      new Set(allReports.map((row) => String(row.topic))),
    ).sort((a, b) => a.localeCompare(b));
    const tags = Array.from(
      new Set(
        allReports.flatMap((row) =>
          Array.isArray(row.tags) ? row.tags.map(String) : [],
        ),
      ),
    ).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({ reports, topics, tags });
  } catch (err) {
    console.error("GET /api/interview-reports error:", err);
    return NextResponse.json(
      { error: "Could not load interview reports" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (
    (body.userId && body.userId !== authenticated.user.id) ||
    (body.user_id && body.user_id !== authenticated.user.id) ||
    (body.requestedUserId && body.requestedUserId !== authenticated.user.id)
  ) {
    return NextResponse.json(
      { error: "User ID does not match authenticated user" },
      { status: 403 },
    );
  }

  const attemptId = body.attemptId
    ? sanitizeAttemptId(body.attemptId)
    : generateAttemptId();
  if (!attemptId) {
    return NextResponse.json(
      { error: "Invalid attemptId format (use 8-80 alphanumeric, _, or - chars)" },
      { status: 400 },
    );
  }

  try {
    const userId = authenticated.user.id;

    // Idempotent save: if this attemptId already exists for this user, return it.
    const { data: existing, error: existingError } =
      await authenticated.supabase
        .from("mock_interview_reports")
        .select(REPORT_SELECT)
        .eq("user_id", userId)
        .eq("attempt_id", attemptId)
        .maybeSingle();

    if (existingError) {
      if (isMissingTableError(existingError)) {
        return NextResponse.json(
          {
            error:
              "Interview comparison table is not configured yet. Run scripts/create_mock_interview_reports.sql.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: "Could not check existing interview report" },
        { status: 500 },
      );
    }

    if (existing) {
      return NextResponse.json(
        { report: existing, duplicate: true },
        { status: 200 },
      );
    }

    const topic = sanitizeTopic(body.topic);
    const difficulty = sanitizeDifficulty(body.difficulty);
    const transcript = sanitizeTranscript(body.transcript);

    const hasExplicitEvaluation =
      body.overallScore !== undefined ||
      (body.categoryScores && typeof body.categoryScores === "object");

    const evaluation = hasExplicitEvaluation
      ? {
          overall_score: body.overallScore,
          category_scores: body.categoryScores,
          strengths: body.strengths,
          weaknesses: body.weaknesses,
          ai_feedback: body.aiFeedback,
          question_count: body.questionCount,
          metadata: { source: "manual_snapshot" },
        }
      : (await tryGroqEvaluation({ topic, difficulty, transcript })) ??
        buildDeterministicEvaluation({ topic, difficulty, transcript });

    const snapshot = buildReportSnapshot({
      userId,
      attemptId,
      topic,
      difficulty,
      evaluation,
      tags: body.tags,
      privateNotes: body.privateNotes,
      completedAt: body.completedAt || new Date().toISOString(),
    });

    const { data: inserted, error: insertError } = await authenticated.supabase
      .from("mock_interview_reports")
      .insert(snapshot)
      .select(REPORT_SELECT)
      .single();

    if (insertError) {
      if (isUniqueViolation(insertError)) {
        const { data: raceRow } = await authenticated.supabase
          .from("mock_interview_reports")
          .select(REPORT_SELECT)
          .eq("user_id", userId)
          .eq("attempt_id", attemptId)
          .maybeSingle();
        if (raceRow) {
          return NextResponse.json(
            { report: raceRow, duplicate: true },
            { status: 200 },
          );
        }
      }
      return NextResponse.json(
        { error: "Could not save interview report" },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { report: inserted, duplicate: false },
      { status: 201 },
    );
  } catch (err) {
    console.error("POST /api/interview-reports error:", err);
    return NextResponse.json(
      { error: "Could not save interview report" },
      { status: 500 },
    );
  }
}
