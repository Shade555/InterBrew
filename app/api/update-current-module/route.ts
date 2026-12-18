import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = createSupabaseAdminClient();
    const { userId, moduleName, modulePath } = await req.json();

    if (!userId || !moduleName || !modulePath) {
      return NextResponse.json(
        { error: "userId, moduleName, and modulePath are required" },
        { status: 400 }
      );
    }

    // Update current module in user_dashboard using service role
    const { data, error } = await supabaseAdmin
      .from("user_dashboard")
      .update({
        current_module_name: moduleName,
        current_module_path: modulePath,
      })
      .eq("user_id", userId);

    if (error) {
      console.error("Error updating current module:", error);
      return NextResponse.json(
        { error: `Failed to update current module: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Current module updated",
      data,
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
