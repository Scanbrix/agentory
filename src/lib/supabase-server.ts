import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side client for route handlers. Uses the same publishable key as the
 * browser: this MVP has no auth, and the room slug is the only credential.
 * Created per request so no session state leaks between callers.
 */
export function serverSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
