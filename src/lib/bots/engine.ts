/**
 * The run loop.
 *
 * A run is resumable on purpose. There is no long-lived process to hold a
 * paused agent, so when a guarded tool needs a person the whole model
 * transcript is written to the run row, the request ends, and a later request
 * — the approval — picks it up from there. That is also what makes a run
 * inspectable: the state a resume needs is exactly the state a teammate reads.
 */

import { createOpenAI } from "@ai-sdk/openai";
import { generateText, stepCountIs, type ModelMessage } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, friendly } from "../errors";
import { hostOfUrl } from "../traces";
import { switchNote, withFailover, type ProviderCandidate } from "../llmServer";
import type { AgentGroup, MemoryNote, Message, Thread } from "../types";
import type { Decision, DecisionEdge } from "../decisions/types";
import { SANDBOX_TOOLS, TOOL_BY_ID } from "./catalog";
import { buildTools, runApproved, type RoomSnapshot, type StepInput, type ToolContext } from "./tools";
import { sandboxHandle } from "./sandbox";
import type { Bot, BotRun, RunStatus, RunTrigger, ToolId } from "./types";

export interface RunOutcome {
  status: RunStatus;
  output: string | null;
  error: string | null;
}

const MAX_OUTPUT_TOKENS = 1400;

/* ── Starting a run ───────────────────────────────────────────────────── */

/**
 * Opens the run and posts the task into the bot's own thread, so bot work
 * lands in the room's messages like anyone else's and can be read, branched
 * and cited later.
 */
export async function createRun(
  sb: SupabaseClient,
  bot: Bot,
  opts: { task: string; trigger: RunTrigger; actor: string },
): Promise<{ run: BotRun | null; threadId: string | null; error: string | null }> {
  const threadId = await ensureThread(sb, bot);
  if (threadId) {
    await sb.from("gather_messages").insert({
      room_id: bot.room_id,
      thread_id: threadId,
      role: "user",
      content: opts.task,
      author_name: opts.actor,
      agent_name: null,
      model: null,
    });
  }

  const { data, error } = await sb
    .from("gather_bot_runs")
    .insert({
      room_id: bot.room_id,
      bot_id: bot.id,
      thread_id: threadId,
      trigger: opts.trigger,
      task: opts.task,
      status: "running",
      actor: opts.actor,
    })
    .select()
    .single();
  if (error || !data) return { run: null, threadId, error: error?.message ?? "Could not open the run." };
  return { run: data as BotRun, threadId, error: null };
}

/** A bot keeps one thread for its whole life; every run appends to it. */
async function ensureThread(sb: SupabaseClient, bot: Bot): Promise<string | null> {
  if (bot.thread_id) {
    const { data } = await sb.from("gather_threads").select("id").eq("id", bot.thread_id).maybeSingle();
    if (data) return bot.thread_id;
  }
  const { data, error } = await sb
    .from("gather_threads")
    .insert({
      room_id: bot.room_id,
      // A bound bot files its work under that group, so the group's people see it.
      group_id: bot.group_id,
      title: `${bot.name} · runs`,
      created_by: `${bot.name} (bot)`,
    })
    .select()
    .single();
  if (error || !data) return null;
  const threadId = (data as Thread).id;
  await sb.from("gather_bots").update({ thread_id: threadId }).eq("id", bot.id);
  bot.thread_id = threadId;
  return threadId;
}

/* ── Executing ────────────────────────────────────────────────────────── */

export async function executeRun(opts: {
  sb: SupabaseClient;
  bot: Bot;
  run: BotRun;
  /** Providers to try, in order. A dry one is swapped for the next, on the record. */
  chain: ProviderCandidate[];
  /** Appended as a turn when resuming after a person decided on a guarded call. */
  resumeNote?: string;
}): Promise<RunOutcome> {
  const { sb, bot, run, chain } = opts;
  const first = chain[0];
  if (!first) {
    return { status: "error", output: null, error: "No provider is configured for this run." };
  }
  const startedAt = Date.now();
  const room = await loadRoomSnapshot(sb, bot.room_id);
  const group = bot.group_id ? room.groups.find((g) => g.id === bot.group_id) ?? null : null;

  let idx = run.step_count;
  const step = async (s: StepInput) => {
    const { error } = await sb.from("gather_bot_steps").insert({
      room_id: bot.room_id,
      run_id: run.id,
      idx: idx++,
      kind: s.kind,
      tool: s.tool ?? null,
      input: (s.input as Record<string, unknown> | undefined) ?? null,
      output: (s.output as Record<string, unknown> | undefined) ?? null,
      body: s.body ?? null,
      status: s.status ?? "none",
      duration_ms: s.durationMs ?? null,
    });
    if (error) console.error("[bot] could not write step: %s", error.message);
  };

  const sandbox = sandboxHandle({
    existingId: run.sandbox_id,
    // Written straight away: if this request dies mid-run, the sweep still
    // knows which machine to account for.
    onCreated: async (sandboxId) => {
      await sb.from("gather_bot_runs").update({ sandbox_id: sandboxId }).eq("id", run.id);
      run.sandbox_id = sandboxId;
    },
  });
  const ctx: ToolContext = { sb, roomId: bot.room_id, bot, room, step, pending: null, sandbox };
  const tools = buildTools(ctx);
  const prompt = buildBotPrompt({ bot, group, room, toolIds: Object.keys(tools) as ToolId[] });

  const messages: ModelMessage[] = (run.messages as ModelMessage[] | null)?.length
    ? [...(run.messages as ModelMessage[])]
    : [{ role: "user", content: run.task }];
  if (opts.resumeNote) messages.push({ role: "user", content: opts.resumeNote });

  const traceId = crypto.randomUUID();
  await sb.from("gather_traces").insert({
    id: traceId,
    room_id: bot.room_id,
    thread_id: run.thread_id,
    group_id: bot.group_id,
    kind: "bot_run",
    status: "running",
    actor: run.actor,
    agent_name: bot.name,
    model: first.model,
    provider_host: hostOfUrl(first.baseUrl),
    query: run.task,
    sections: prompt.sections,
    system_chars: prompt.system.length,
    approx_tokens: Math.ceil(prompt.system.length / 4),
  });

  await sb
    .from("gather_bot_runs")
    .update({ status: "running", model: first.model, provider_host: hostOfUrl(first.baseUrl), error: null })
    .eq("id", run.id);

  let outcome: RunOutcome;
  let transcript: ModelMessage[] = messages;
  let used = first;

  try {
    const attempt = await withFailover(chain, async (candidate) => {
      const provider = createOpenAI({
        baseURL: candidate.baseUrl,
        apiKey: candidate.apiKey,
        headers: { "HTTP-Referer": "https://agentory.local", "X-Title": "Agentory" },
      });
      // `.chat()` pins the OpenAI-compatible path; the bare callable targets the
      // Responses API, which most self-hosted endpoints do not implement.
      return generateText({
        model: provider.chat(candidate.model),
        system: prompt.system,
        messages,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        ...(Object.keys(tools).length > 0
          ? { tools, stopWhen: stepCountIs(Math.max(1, Math.min(16, bot.max_steps))) }
          : {}),
        onStepFinish: async ({ text, toolCalls }) => {
          // Text alongside a tool call is the bot reasoning about its next move;
          // text on its own is the answer, written once below.
          if (toolCalls.length > 0 && text.trim()) await step({ kind: "plan", body: text.trim() });
        },
      });
    });

    const result = attempt.result;
    used = attempt.used;
    // A swap of provider is a thing that happened to this run, so it is a step
    // in it, not a detail buried in a server log. Every resume retries the
    // first provider, though — in case it has recovered — so say it once per
    // run rather than after each approval.
    if (attempt.switchedFrom) {
      const note = switchNote(attempt.switchedFrom.from, used, attempt.switchedFrom.why);
      const { data: already } = await sb
        .from("gather_bot_steps")
        .select("id")
        .eq("run_id", run.id)
        .eq("kind", "plan")
        .eq("body", note)
        .limit(1);
      if (!already?.length) await step({ kind: "plan", body: note });
    }

    transcript = [...messages, ...(result.response.messages as ModelMessage[])];
    let text = result.text.trim();

    /**
     * The loop can stop on the step budget mid-thought: the tools ran, the
     * results came back, and the model never got a turn to say what it found.
     * That is the configuration's doing, not a failure, so spend one more call
     * on an answer — with the tools taken away, so it has to work from what it
     * already has instead of reaching for another.
     *
     * This is also what makes `max_steps: 1` mean something sensible: one
     * round of tools, then an answer.
     */
    if (!ctx.pending && result.finishReason === "tool-calls") {
      // Any text here is the model narrating its next move, not an answer.
      if (text) await step({ kind: "plan", body: text });
      text = "";
      await step({ kind: "plan", body: "Out of steps — answering from what I already gathered." });
      try {
        const wrapUp = await withFailover(chain, async (candidate) => {
          const provider = createOpenAI({
            baseURL: candidate.baseUrl,
            apiKey: candidate.apiKey,
            headers: { "HTTP-Referer": "https://agentory.local", "X-Title": "Agentory" },
          });
          return generateText({
            model: provider.chat(candidate.model),
            system: prompt.system,
            messages: [
              ...transcript,
              {
                role: "user",
                content:
                  "You have no more tool calls. Answer now, using only what the tool results above actually say. " +
                  "If they do not cover the task, say so plainly and say what you would need.",
              },
            ],
            maxOutputTokens: MAX_OUTPUT_TOKENS,
          });
        });
        used = wrapUp.used;
        text = wrapUp.result.text.trim();
        transcript = [...transcript, ...(wrapUp.result.response.messages as ModelMessage[])];
      } catch (err) {
        console.error("[bot] wrap-up call failed for %s: %s", bot.name, describe(err));
      }
    }

    if (ctx.pending) {
      outcome = {
        status: "awaiting_approval",
        output: text || null,
        error: null,
      };
    } else if (!text) {
      outcome = {
        status: "error",
        output: null,
        error: usedTools(result)
          ? `The tools ran but ${bot.name} never wrote an answer. Try raising "steps per run" — it is ${bot.max_steps}.`
          : "The model returned nothing at all. It may have spent its whole output budget thinking.",
      };
      await step({ kind: "error", body: outcome.error });
    } else {
      outcome = { status: "ok", output: text, error: null };
      await step({ kind: "answer", body: text });
      await postAnswer(sb, bot, run, text, used.model);
    }
  } catch (err) {
    outcome = { status: "error", output: null, error: friendly(err) };
    console.error("[bot] run failed for %s: %s", bot.name, describe(err));
    await step({ kind: "error", body: outcome.error });
  }

  const finished = outcome.status !== "awaiting_approval";
  // A run waiting on a person keeps its box, so the approved command lands in
  // the work that led up to it. A finished run does not need one.
  await sandbox.release(!finished);

  await sb
    .from("gather_bot_runs")
    .update({
      status: outcome.status,
      output: outcome.output,
      error: outcome.error,
      messages: transcript,
      step_count: idx,
      sandbox_id: finished ? null : sandbox.id(),
      model: used.model,
      provider_host: hostOfUrl(used.baseUrl),
      finished_at: finished ? new Date().toISOString() : null,
    })
    .eq("id", run.id);

  await sb
    .from("gather_traces")
    .update({
      status: outcome.status === "error" ? "error" : outcome.status === "awaiting_approval" ? "running" : "ok",
      error: outcome.error,
      model: used.model,
      provider_host: hostOfUrl(used.baseUrl),
      duration_ms: Date.now() - startedAt,
      output_chars: outcome.output?.length ?? 0,
      finished_at: finished ? new Date().toISOString() : null,
    })
    .eq("id", traceId);

  return outcome;
}

/**
 * A person decided on the call the run stopped at. Approval executes the tool
 * here, outside the model loop — the model asked, a human authorised, and the
 * result is handed back as plain fact for the rest of the run to use.
 */
export async function decideAndResume(opts: {
  sb: SupabaseClient;
  bot: Bot;
  run: BotRun;
  chain: ProviderCandidate[];
  stepId: string;
  tool: ToolId;
  input: Record<string, unknown>;
  approve: boolean;
  by: string;
}): Promise<RunOutcome> {
  const { sb, bot, run, stepId, tool, input, approve, by } = opts;
  const label = TOOL_BY_ID.get(tool)?.label ?? tool;

  await sb
    .from("gather_bot_steps")
    .update({ status: approve ? "approved" : "denied", decided_by: by })
    .eq("id", stepId);

  let idx = run.step_count;
  const step = async (s: StepInput) => {
    await sb.from("gather_bot_steps").insert({
      room_id: bot.room_id,
      run_id: run.id,
      idx: idx++,
      kind: s.kind,
      tool: s.tool ?? null,
      input: (s.input as Record<string, unknown> | undefined) ?? null,
      output: (s.output as Record<string, unknown> | undefined) ?? null,
      body: s.body ?? null,
      status: s.status ?? "none",
      duration_ms: s.durationMs ?? null,
    });
  };

  await step({
    kind: "approval_decision",
    tool,
    input,
    body: `${by} ${approve ? "approved" : "denied"} ${label}.`,
    status: approve ? "approved" : "denied",
  });

  if (!approve) {
    await sb.from("gather_bot_runs").update({ step_count: idx }).eq("id", run.id);
    return executeRun({
      ...opts,
      run: { ...run, step_count: idx },
      resumeNote: `A person denied "${label}". Do not attempt it again. Finish with what you already have, or say plainly what is blocked.`,
    });
  }

  const room = await loadRoomSnapshot(sb, bot.room_id);
  const sandbox = sandboxHandle({
    existingId: run.sandbox_id,
    onCreated: async (sandboxId) => {
      await sb.from("gather_bot_runs").update({ sandbox_id: sandboxId }).eq("id", run.id);
      run.sandbox_id = sandboxId;
    },
  });
  const ctx: ToolContext = { sb, roomId: bot.room_id, bot, room, step, pending: null, sandbox };
  const output = await runApproved(ctx, tool, input);
  // Hand the box to the resumed run rather than killing it between the two.
  await sandbox.release(true);

  await sb.from("gather_bot_runs").update({ step_count: idx }).eq("id", run.id);
  return executeRun({
    ...opts,
    run: { ...run, step_count: idx },
    resumeNote:
      `A person approved "${label}" and it has now been carried out. Result: ${JSON.stringify(output).slice(0, 1500)}. ` +
      `Continue the task, or give your final answer.`,
  });
}

/* ── Prompt ───────────────────────────────────────────────────────────── */

interface PromptPart {
  key: string;
  label: string;
  origin: string;
  body: string;
  chars: number;
  approxTokens: number;
}

export function buildBotPrompt(opts: {
  bot: Bot;
  group: AgentGroup | null;
  room: RoomSnapshot;
  toolIds: ToolId[];
}): { system: string; sections: PromptPart[] } {
  const { bot, group, room, toolIds } = opts;
  const parts: { key: string; label: string; origin: string; body: string }[] = [];

  parts.push({
    key: "identity",
    label: "Bot identity",
    origin: "agent",
    body: [
      `You are ${bot.name}, a bot working inside the shared workspace "${room.roomName}".`,
      bot.blurb.trim(),
      "You are given a task, not a conversation. Work it, then answer once, briefly.",
      "Everyone in this room can read your steps as you take them.",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  if (bot.instructions.trim()) {
    parts.push({ key: "instructions", label: "Standing instructions", origin: "agent", body: bot.instructions.trim() });
  }

  // Pinned notes are either injected or fetchable, never both: a bot that can
  // call read_notes should not also pay for them in every prompt.
  if (room.notes.length && !toolIds.includes("read_notes")) {
    parts.push({
      key: "pinned",
      label: "Pinned company notes",
      origin: "room",
      body: [
        "Pinned notes that apply to every answer in this workspace:",
        ...room.notes.slice().reverse().map((n, i) => `${i + 1}. ${n.body.trim()}`),
      ].join("\n"),
    });
  }

  if (group?.memory?.trim()) {
    parts.push({
      key: "group",
      label: `${group.name} memory`,
      origin: "group",
      body: `You are attached to the "${group.name}" group. Its memory:\n${group.memory.trim()}`,
    });
  }

  const hasBox = toolIds.some((id) => SANDBOX_TOOLS.includes(id));
  if (hasBox) {
    parts.push({
      key: "computer",
      label: "Your computer",
      origin: "agent",
      body: [
        "You have your own Linux box for this run — Debian, with python3, node, pip and npm.",
        "It is isolated: it cannot reach this app, its database, or anyone else's work. Files you write there survive between your own steps in this run and are thrown away when it ends.",
        "Prefer doing real work on it over describing what you would do. Never report output you did not actually get back from it.",
      ].join("\n"),
    });
  }

  parts.push({
    key: "tools",
    label: `Tools · ${toolIds.length}`,
    origin: "agent",
    body: toolIds.length
      ? [
          "Tools available to you:",
          ...toolIds.map((id) => {
            const info = TOOL_BY_ID.get(id);
            return `- ${id}: ${info?.blurb ?? ""}${info?.guarded ? " (guarded)" : ""}`;
          }),
          "",
          bot.autonomy === "ask"
            ? "A guarded tool does not run when you call it. It is queued for a person, and your call returns status awaiting_approval. When that happens, stop immediately: say in one line what you are waiting on. Do not retry it and do not pretend it happened."
            : "This bot was set to run guarded tools unattended. Use them sparingly and say what you did.",
          "Never claim you did something a tool did not report back.",
        ].join("\n")
      : "You have no tools. Answer from the task and what you already know, and say so if that is not enough.",
  });

  parts.push({
    key: "style",
    label: "House rules",
    origin: "room",
    body: [
      "Lead with the answer. Be concrete and brief.",
      "When a recorded decision supports your answer, cite its ID, e.g. (DEC-0006).",
      "If a decision's reasoning is marked NOT RECORDED, say so. Never supply a rationale yourself.",
      "If memory has no record that answers the task, say so plainly instead of guessing.",
    ].join("\n"),
  });

  const sections = parts.map((p) => ({ ...p, chars: p.body.length, approxTokens: Math.ceil(p.body.length / 4) }));
  return { system: sections.map((s) => s.body).join("\n\n---\n\n"), sections };
}

/* ── Room snapshot ────────────────────────────────────────────────────── */

export async function loadRoomSnapshot(sb: SupabaseClient, roomId: string): Promise<RoomSnapshot> {
  const [room, notes, decisions, edges, groups, threads, messages] = await Promise.all([
    sb.from("gather_rooms").select("name").eq("id", roomId).maybeSingle(),
    sb.from("gather_memory_notes").select("*").eq("room_id", roomId).order("created_at", { ascending: false }),
    sb.from("gather_decisions").select("*").eq("room_id", roomId).order("seq"),
    sb.from("gather_decision_edges").select("*").eq("room_id", roomId),
    sb.from("gather_groups").select("*").eq("room_id", roomId).order("created_at"),
    sb.from("gather_threads").select("*").eq("room_id", roomId).order("created_at"),
    // Enough for "what is the room working on" without loading a whole history.
    sb.from("gather_messages").select("*").eq("room_id", roomId).order("created_at", { ascending: false }).limit(200),
  ]);

  return {
    roomName: (room.data?.name as string | undefined) ?? "this workspace",
    notes: (notes.data ?? []) as MemoryNote[],
    decisions: (decisions.data ?? []) as Decision[],
    edges: (edges.data ?? []) as DecisionEdge[],
    groups: (groups.data ?? []) as AgentGroup[],
    threads: (threads.data ?? []) as Thread[],
    messages: ((messages.data ?? []) as Message[]).slice().reverse(),
  };
}

/** Did the model actually reach for a tool, or return nothing at all? */
function usedTools(result: { steps: readonly { toolCalls: readonly unknown[] }[] }): boolean {
  return result.steps.some((st) => st.toolCalls.length > 0);
}

async function postAnswer(sb: SupabaseClient, bot: Bot, run: BotRun, text: string, model: string) {
  if (!run.thread_id) return;
  const { error } = await sb.from("gather_messages").insert({
    room_id: bot.room_id,
    thread_id: run.thread_id,
    role: "assistant",
    content: text,
    author_name: bot.name,
    agent_name: bot.name,
    model,
  });
  if (error) console.error("[bot] could not post the answer: %s", error.message);
}
