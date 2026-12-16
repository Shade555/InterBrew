import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseUrl.startsWith("http")) {
  throw new Error(
    "Missing or invalid NEXT_PUBLIC_SUPABASE_URL in .env.local.\n" +
      "Please add your Supabase project URL (e.g., https://xxxx.supabase.co)\n" +
      "Get it from: https://app.supabase.com → Settings → API",
  );
}

if (!supabaseAnonKey || supabaseAnonKey.startsWith("sb_secret_")) {
  throw new Error(
    "Missing or invalid NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.\n" +
      "Use a Supabase publishable key (sb_publishable_...) or legacy anon key; never use a secret key\n" +
      "Get it from: https://app.supabase.com → Settings → API",
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  global: {
    fetch: fetch.bind(globalThis),
  },
});
