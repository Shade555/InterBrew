import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";

export async function POST(req: NextRequest) {
  try {
    const authenticated = await authenticateRequest(req);
    if (!authenticated) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const { userId, moduleName, modulePath } = body;

    if (userId !== authenticated.user.id) {
      return NextResponse.json({ error: "User ID does not match authenticated user" }, { status: 403 });
    }
    if (
      typeof moduleName !== "string" ||
      moduleName.length === 0 ||
      moduleName.length > 200 ||
      typeof modulePath !== "string" ||
      modulePath.length === 0 ||
      modulePath.length > 2048
    ) {
      return NextResponse.json(
        { error: "Invalid module name or path" },
        { status: 400 }
      );
    }

    const { data, error } = await authenticated.supabase
      .from("user_dashboard")
      .update({
        current_module_name: moduleName,
        current_module_path: modulePath,
      })
      .eq("user_id", authenticated.user.id)
      .select("user_id")
      .maybeSingle();

    if (error) {
      console.error("Error updating current module:", error);
      return NextResponse.json(
        { error: "Failed to update current module" },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: "Current module updated",
    });
  } catch (error) {
    console.error("API error updating current module:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Failed to update: ${errorMessage}` },
      { status: 500 }
    );
  }
}
