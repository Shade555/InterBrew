import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import {
  buildSafeExportRecords,
  formatReportsCsv,
} from "@/lib/interviewComparison";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const format = url.searchParams.get("format") === "csv" ? "csv" : "json";
    const rawIds = url.searchParams.get("ids") || "";
    const selectedIds = rawIds
      .split(",")
      .map((id) => id.trim())
      .filter((id) => UUID_PATTERN.test(id));

    let query = authenticated.supabase
      .from("mock_interview_reports")
      .select(
        "attempt_id, topic, difficulty, completed_at, overall_score, category_scores, strengths, weaknesses, ai_feedback, question_count, tags, private_notes",
      )
      .eq("user_id", authenticated.user.id)
      .order("completed_at", { ascending: false })
      .limit(200);

    if (selectedIds.length > 0) {
      query = query.in("id", selectedIds);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        { error: "Could not export interview reports" },
        { status: 500 },
      );
    }

    const stamp = new Date().toISOString().split("T")[0];

    if (format === "csv") {
      const csv = formatReportsCsv(data ?? []);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="interbrew-interview-reports-${stamp}.csv"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const safeRecords = buildSafeExportRecords(data ?? []);
    const payload = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        report_count: safeRecords.length,
        reports: safeRecords,
      },
      null,
      2,
    );

    return new NextResponse(payload, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="interbrew-interview-reports-${stamp}.json"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("GET /api/interview-reports/export error:", err);
    return NextResponse.json(
      { error: "Could not export interview reports" },
      { status: 500 },
    );
  }
}
