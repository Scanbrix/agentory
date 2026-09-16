import { resolveProviderChain, withModelOverride } from "@/lib/llmServer";
import { createRun, executeRun } from "@/lib/bots/engine";
import { failRun, loadBot, requireSupabase } from "@/lib/bots/server";
import type { BotRunRequest, BotRunResponse } from "@/lib/wire";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Start a bot on a task and hold the request until the run settles.
 *
 * The response is a convenience: the run's steps are written to the database
 * as they happen, so the panel — and everyone else in the room — is already
 * watching it over Realtime before this returns.
 */
export async function POST(req: Request) {
  const ready = requireSupabase();
  if ("error" in ready) return ready.error;
  const { sb } = ready;

  let body: BotRunRequest;
  try {
    body = (await req.json()) as BotRunRequest;
  } catch {
    return Response.json({ error: "Malformed request body." }, { status: 400 });
  }

  const task = (body.task ?? "").trim();
  if (!body.botId || !task) return Response.json({ error: "A bot and a task are required." }, { status: 400 });

  const bot = await loadBot(sb, body.botId);
  if (!bot) return Response.json({ error: "No such bot." }, { status: 404 });
  if (!bot.enabled) return Response.json({ error: `${bot.name} is paused.` }, { status: 409 });

  // A bot's own model override applies to the first provider only; a fallback
  // router runs its own default, since a model id does not travel between them.
  const chain = withModelOverride(resolveProviderChain(body.key ?? undefined), bot.model);
  if (chain.length === 0) {
    return Response.json(
      { error: "No endpoint configured. Add a key under BYOK, or set DEMO_KIRA_KEY on the server." },
      { status: 400 },
    );
  }

  const { run, error } = await createRun(sb, bot, {
    task,
    trigger: "manual",
    actor: (body.actor ?? "").trim() || "someone",
  });
  if (!run) return Response.json({ error: error ?? "Could not open the run." }, { status: 500 });

  try {
    const outcome = await executeRun({ sb, bot, run, chain });
    await sb.from("gather_bots").update({ last_run_at: new Date().toISOString() }).eq("id", bot.id);
    const payload: BotRunResponse = { runId: run.id, ...outcome };
    return Response.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "The run failed before it finished.";
    await failRun(sb, run.id, message);
    return Response.json({ runId: run.id, status: "error", output: null, error: message }, { status: 500 });
  }
}
