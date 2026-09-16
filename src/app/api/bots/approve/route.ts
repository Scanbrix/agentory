import { resolveProviderChain, withModelOverride } from "@/lib/llmServer";
import { decideAndResume } from "@/lib/bots/engine";
import { failRun, loadBot, loadRun, requireSupabase } from "@/lib/bots/server";
import type { BotApproveRequest, BotRunResponse } from "@/lib/wire";
import type { BotStep, ToolId } from "@/lib/bots/types";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Approve or deny the guarded call a run stopped at, and carry the run on from
 * there. The tool itself is executed here, by the approval — never by the
 * model's own call — so what ran is exactly what a person saw and agreed to.
 */
export async function POST(req: Request) {
  const ready = requireSupabase();
  if ("error" in ready) return ready.error;
  const { sb } = ready;

  let body: BotApproveRequest;
  try {
    body = (await req.json()) as BotApproveRequest;
  } catch {
    return Response.json({ error: "Malformed request body." }, { status: 400 });
  }
  if (!body.runId || !body.stepId) return Response.json({ error: "A run and a step are required." }, { status: 400 });

  const run = await loadRun(sb, body.runId);
  if (!run) return Response.json({ error: "No such run." }, { status: 404 });
  if (run.status !== "awaiting_approval") {
    return Response.json({ error: "That run is not waiting on anyone." }, { status: 409 });
  }

  const { data } = await sb.from("gather_bot_steps").select("*").eq("id", body.stepId).maybeSingle();
  const step = data as BotStep | null;
  if (!step || step.run_id !== run.id || step.kind !== "approval_request") {
    return Response.json({ error: "No such approval." }, { status: 404 });
  }
  if (step.status !== "pending") return Response.json({ error: "That call was already decided." }, { status: 409 });

  const bot = await loadBot(sb, run.bot_id);
  if (!bot) return Response.json({ error: "No such bot." }, { status: 404 });

  const chain = withModelOverride(resolveProviderChain(body.key ?? undefined), bot.model);
  if (chain.length === 0) {
    return Response.json({ error: "No endpoint configured for the rest of the run." }, { status: 400 });
  }

  try {
    const outcome = await decideAndResume({
      sb,
      bot,
      run,
      chain,
      stepId: step.id,
      tool: (step.tool ?? "clock") as ToolId,
      input: step.input ?? {},
      approve: Boolean(body.approve),
      by: (body.by ?? "").trim() || "someone",
    });
    const payload: BotRunResponse = { runId: run.id, ...outcome };
    return Response.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "The run failed after the decision.";
    await failRun(sb, run.id, message);
    return Response.json({ runId: run.id, status: "error", output: null, error: message }, { status: 500 });
  }
}
