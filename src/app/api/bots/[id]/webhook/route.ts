import { after } from "next/server";
import type { NextRequest } from "next/server";
import { resolveProviderChain, withModelOverride } from "@/lib/llmServer";
import { createRun, executeRun } from "@/lib/bots/engine";
import { failRun, loadBot, requireSupabase } from "@/lib/bots/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Trigger a bot from anything that can make an HTTP request.
 *
 *   curl -X POST https://…/api/bots/<id>/webhook \
 *     -H 'Authorization: Bearer <token>' \
 *     -d '{"task":"Summarise what changed today"}'
 *
 * The caller gets 202 straight away; the run happens in `after()` and is
 * watched in the room like any other. A webhook has no browser behind it, so
 * it needs a server-side key — DEMO_KIRA_KEY — and says so plainly if there
 * is none.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/bots/[id]/webhook">) {
  const ready = requireSupabase();
  if ("error" in ready) return ready.error;
  const { sb } = ready;

  const { id } = await ctx.params;
  const bot = await loadBot(sb, id);
  if (!bot) return Response.json({ error: "No such bot." }, { status: 404 });

  const presented =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    req.nextUrl.searchParams.get("token")?.trim() ||
    "";
  if (!presented || !timingSafeEqual(presented, bot.webhook_token)) {
    return Response.json({ error: "Bad token." }, { status: 401 });
  }
  if (!bot.enabled) return Response.json({ error: `${bot.name} is paused.` }, { status: 409 });

  const payload = (await req.json().catch(() => ({}))) as { task?: string; actor?: string };
  const task = (payload.task ?? bot.schedule_task ?? "").trim() || `${bot.name}, do your standing job.`;

  const chain = withModelOverride(resolveProviderChain(null), bot.model);
  if (chain.length === 0) {
    return Response.json(
      { error: "This deployment has no server-side key, so webhook runs cannot reach a model. Set DEMO_KIRA_KEY." },
      { status: 503 },
    );
  }

  const { run, error } = await createRun(sb, bot, {
    task,
    trigger: "webhook",
    actor: (payload.actor ?? "").trim() || "webhook",
  });
  if (!run) return Response.json({ error: error ?? "Could not open the run." }, { status: 500 });

  after(async () => {
    try {
      await executeRun({ sb, bot, run, chain });
      await sb.from("gather_bots").update({ last_run_at: new Date().toISOString() }).eq("id", bot.id);
    } catch (err) {
      await failRun(sb, run.id, err instanceof Error ? err.message : "The webhook run failed.");
    }
  });

  return Response.json({ runId: run.id, status: "running" }, { status: 202 });
}

/** Constant-time compare, so a token cannot be guessed a character at a time. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
