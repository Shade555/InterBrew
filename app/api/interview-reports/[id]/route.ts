import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { normalizeTags, sanitizeNotes } from "@/lib/interviewComparison";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REPORT_SELECT =
  "id, attempt_id, topic, difficulty, overall_score, category_scores, strengths, weaknesses, ai_feedback, question_count, tags, private_notes, metadata, completed_at, created_at, updated_at";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
  }

  const { data, error } = await authenticated.supabase
    .from("mock_interview_reports")
    .select(REPORT_SELECT)
    .eq("id", id)
    .eq("user_id", authenticated.user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Could not load interview report" },
      { status: 500 },
    );
  }
  if (!data) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  return NextResponse.json({ report: data });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  let hasEditableField = false;

  if (Object.prototype.hasOwnProperty.call(body, "tags")) {
    updates.tags = normalizeTags(body.tags);
    hasEditableField = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, "privateNotes")) {
    updates.private_notes = sanitizeNotes(body.privateNotes);
    hasEditableField = true;
  }

  if (!hasEditableField) {
    return NextResponse.json(
      { error: "Provide tags or privateNotes to update" },
      { status: 400 },
    );
  }

  const { data, error } = await authenticated.supabase
    .from("mock_interview_reports")
    .update(updates)
    .eq("id", id)
    .eq("user_id", authenticated.user.id)
    .select(REPORT_SELECT)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Could not update interview report" },
      { status: 500 },
    );
  }
  if (!data) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  return NextResponse.json({ report: data });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
  }

  const { data, error } = await authenticated.supabase
    .from("mock_interview_reports")
    .delete()
    .eq("id", id)
    .eq("user_id", authenticated.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Could not delete interview report" },
      { status: 500 },
    );
  }
  if (!data) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id: data.id });
}
