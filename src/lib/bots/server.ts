/** Shared plumbing for the four bot routes. */

import type { SupabaseClient } from "@supabase/supabase-js";
import { serverSupabase } from "../supabase-server";
import type { Bot, BotRun } from "./types";

export interface Ready {
  sb: SupabaseClient;
}

export function requireSupabase(): { sb: SupabaseClient } | { error: Response } {
  const sb = serverSupabase();
  if (!sb) {
    return {
      error: Response.json(
        { error: "Supabase is not configured on this deployment." },
        { status: 500 },
      ),
    };
  }
  return { sb };
}

export async function loadBot(sb: SupabaseClient, id: string): Promise<Bot | null> {
  const { data } = await sb.from("gather_bots").select("*").eq("id", id).maybeSingle();
  return (data as Bot | null) ?? null;
}

export async function loadRun(sb: SupabaseClient, id: string): Promise<BotRun | null> {
  const { data } = await sb.from("gather_bot_runs").select("*").eq("id", id).maybeSingle();
  return (data as BotRun | null) ?? null;
}

/** Marks a run that no request is carrying any more — its request died mid-flight. */
export async function failRun(sb: SupabaseClient, runId: string, message: string) {
  await sb
    .from("gather_bot_runs")
    .update({ status: "error", error: message, finished_at: new Date().toISOString() })
    .eq("id", runId);
}
