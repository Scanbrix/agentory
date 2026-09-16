import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveProviderChain, withModelOverride } from "@/lib/llmServer";
import { createRun, executeRun } from "@/lib/bots/engine";
import { failRun, requireSupabase } from "@/lib/bots/server";
import { advance } from "@/lib/bots/schedule";
import type { Bot } from "@/lib/bots/types";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** How many due bots one sweep will fire. The rest wait for the next tick. */
const PER_SWEEP = 3;
/** A run whose request died mid-flight is never coming back. */
const STALE_MINUTES = 10;

/**
 * The routine sweep. Point a scheduler at it — `vercel.json` has a cron entry
 * — and every bot with a schedule fires when it comes due.
 *
 * Scheduled runs have no browser behind them, so they need a server-side key.
 * Without one the sweep records the failure on the run rather than silently
 * doing nothing.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return Response.json(
      { error: "Set CRON_SECRET before exposing the sweep; it starts runs that cost model credit." },
      { status: 503 },
    );
  }
  const presented = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  if (presented !== secret) return Response.json({ error: "Bad token." }, { status: 401 });

  const ready = requireSupabase();
  if ("error" in ready) return ready.error;
  const { sb } = ready;

  const now = new Date();
  const swept = await sweepStale(sb, now);

  const { data } = await sb
    .from("gather_bots")
    .select("*")
    .eq("enabled", true)
    .not("schedule", "is", null)
    .lte("next_run_at", now.toISOString())
    .order("next_run_at")
    .limit(PER_SWEEP);

  const due = (data ?? []) as Bot[];
  const baseChain = resolveProviderChain(null);
  const fired: { bot: string; runId: string | null; status: string }[] = [];

  for (const bot of due) {
    // Move the clock on first: a run that outlives this request must not be
    // fired again by the next sweep.
    await sb
      .from("gather_bots")
      .update({ next_run_at: advance(bot.schedule, now)?.toISOString() ?? null, last_run_at: now.toISOString() })
      .eq("id", bot.id);

    const task = (bot.schedule_task ?? "").trim() || `${bot.name}, do your standing job.`;
    const { run } = await createRun(sb, bot, { task, trigger: "schedule", actor: "schedule" });
    if (!run) {
      fired.push({ bot: bot.name, runId: null, status: "error" });
      continue;
    }
    const chain = withModelOverride(baseChain, bot.model);
    if (chain.length === 0) {
      await failRun(sb, run.id, "This deployment has no server-side key, so scheduled runs cannot reach a model.");
      fired.push({ bot: bot.name, runId: run.id, status: "error" });
      continue;
    }
    try {
      const outcome = await executeRun({ sb, bot, run, chain });
      fired.push({ bot: bot.name, runId: run.id, status: outcome.status });
    } catch (err) {
      await failRun(sb, run.id, err instanceof Error ? err.message : "The scheduled run failed.");
      fired.push({ bot: bot.name, runId: run.id, status: "error" });
    }
  }

  return Response.json({ at: now.toISOString(), swept, due: due.length, fired });
}

async function sweepStale(sb: SupabaseClient, now: Date) {
  const cutoff = new Date(now.getTime() - STALE_MINUTES * 60_000).toISOString();
  const { data } = await sb
    .from("gather_bot_runs")
    .update({
      status: "error",
      error: "The request carrying this run ended before it finished.",
      finished_at: now.toISOString(),
    })
    .eq("status", "running")
    .lt("started_at", cutoff)
    .select("id");
  return (data ?? []).length;
}
