import { createClient } from "@supabase/supabase-js";

let supabaseInstance = null;

function getSupabaseClient() {
  if (supabaseInstance) return supabaseInstance;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let parsedUrl;

  try {
    parsedUrl = new URL(supabaseUrl || "");
  } catch {
    throw new Error(
      "Missing or invalid NEXT_PUBLIC_SUPABASE_URL in .env.local. Add your Supabase project URL from Dashboard -> Settings -> API.",
    );
  }

  if (
    !["https:", "http:"].includes(parsedUrl.protocol) ||
    !parsedUrl.hostname
  ) {
    throw new Error(
      "Invalid NEXT_PUBLIC_SUPABASE_URL. Add a valid Supabase project URL.",
    );
  }

  if (!supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local. Add your anon or publishable key from Dashboard -> Settings -> API.",
    );
  }

  supabaseInstance = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: fetch.bind(globalThis),
    },
  });

  return supabaseInstance;
}

/**
 * @type {import("@supabase/supabase-js").SupabaseClient}
 */
export const supabase = new Proxy(
  {},
  {
    get(_target, property) {
      const client = getSupabaseClient();
      const value = client[property];

      return typeof value === "function" ? value.bind(client) : value;
    },
  },
);
