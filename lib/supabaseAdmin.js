import { createClient } from "@supabase/supabase-js";

export function createSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  let parsedUrl;

  try {
    parsedUrl = new URL(supabaseUrl || "");
  } catch {
    throw new Error(
      "Missing or invalid NEXT_PUBLIC_SUPABASE_URL. Add your Supabase project URL to .env.local. Find it in Supabase Dashboard -> Settings -> API.",
    );
  }

  if (
    !["https:", "http:"].includes(parsedUrl.protocol) ||
    !parsedUrl.hostname
  ) {
    throw new Error(
      "Invalid NEXT_PUBLIC_SUPABASE_URL. Use a valid Supabase project URL.",
    );
  }

  if (!serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY. Add it to .env.local. Keep this key server-side and never expose it publicly.",
    );
  }

  return createClient(supabaseUrl, serviceRoleKey);
}
