/**
 * What a bot can actually do.
 *
 * Every tool is scoped to one room and goes through the same rules the chat
 * panel obeys: only confirmed decisions are readable, anything a bot proposes
 * arrives as a candidate for review, and a guarded tool stops the run until a
 * person says yes. Each call writes a step row before and after it runs, so a
 * run is inspectable while it is still happening.
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { jsonSchema, tool, type ToolSet } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentGroup, MemoryNote, Message, Thread } from "../types";
import type { Decision, DecisionEdge } from "../decisions/types";
import { formatRef } from "../decisions/types";
import { retrieveDecisions } from "../decisions/retrieval";
import { retrieveRoomTalk } from "../roomTalk";
import { describe } from "../errors";
import { HTTP_ENABLED, isGuarded, SANDBOX_TOOLS, TOOL_BY_ID } from "./catalog";
import {
  listFiles,
  readFile,
  runCommand,
  sandboxAvailable,
  writeFile,
  type SandboxHandle,
} from "./sandbox";
import type { Bot, StepKind, ToolId } from "./types";

/** Loaded once per run: tools read from this instead of re-querying per call. */
export interface RoomSnapshot {
  roomName: string;
  notes: MemoryNote[];
  decisions: Decision[];
  edges: DecisionEdge[];
  groups: AgentGroup[];
  threads: Thread[];
  messages: Message[];
}

export interface StepInput {
  kind: StepKind;
  tool?: ToolId | null;
  input?: unknown;
  output?: unknown;
  body?: string | null;
  status?: "none" | "pending" | "approved" | "denied";
  durationMs?: number | null;
}

export type StepWriter = (s: StepInput) => Promise<void>;

export interface ToolContext {
  sb: SupabaseClient;
  roomId: string;
  bot: Bot;
  room: RoomSnapshot;
  step: StepWriter;
  /** Filled in when a guarded call was queued for a human to decide on. */
  pending: { tool: ToolId; input: Record<string, unknown> } | null;
  /** The run's Linux box, opened on first use. */
  sandbox: SandboxHandle;
}

const AWAITING = {
  status: "awaiting_approval" as const,
  note:
    "This action changes the room or leaves the building, so it is waiting for a person to approve it. " +
    "Stop here. Say in one line what you are waiting on. Do not call this tool again.",
};

/** The tools this bot is allowed, as an AI SDK tool set. */
export function buildTools(ctx: ToolContext): ToolSet {
  const enabled = new Set(ctx.bot.tools.filter((id) => TOOL_BY_ID.has(id)));
  const all: Record<ToolId, ToolSet[string]> = {
    search_memory: searchMemory(ctx),
    read_notes: readNotes(ctx),
    read_room: readRoom(ctx),
    clock: clock(ctx),
    propose_decision: proposeDecision(ctx),
    pin_note: pinNote(ctx),
    post_message: postMessage(ctx),
    http_fetch: httpFetch(ctx),
    shell: shellTool(ctx),
    read_file: readFileTool(ctx),
    write_file: writeFileTool(ctx),
    list_files: listFilesTool(ctx),
  };

  const out: ToolSet = {};
  for (const id of enabled) {
    if (id === "http_fetch" && !HTTP_ENABLED()) continue;
    // Offering a shell with no machine behind it just invites the model to
    // invent what it would have found.
    if (SANDBOX_TOOLS.includes(id) && !sandboxAvailable()) continue;
    out[id] = all[id];
  }
  return out;
}

/**
 * Wraps a tool body with the guard check and the two step rows. The guard is
 * here rather than in each tool so a new tool cannot forget it: the catalog
 * decides, one code path enforces.
 */
function guarded<Args extends Record<string, unknown>>(
  ctx: ToolContext,
  id: ToolId,
  run: (args: Args) => Promise<unknown>,
) {
  return async (args: Args) => {
    const needsApproval = isGuarded(id) && ctx.bot.autonomy === "ask";
    if (needsApproval) {
      // First guarded call wins; the run stops and a person decides.
      if (!ctx.pending) {
        ctx.pending = { tool: id, input: args };
        await ctx.step({ kind: "approval_request", tool: id, input: args, status: "pending" });
      }
      return AWAITING;
    }

    const startedAt = Date.now();
    await ctx.step({ kind: "tool_call", tool: id, input: args });
    try {
      const output = await run(args);
      await ctx.step({
        kind: "tool_result",
        tool: id,
        input: args,
        output: output as Record<string, unknown>,
        durationMs: Date.now() - startedAt,
      });
      return output;
    } catch (err) {
      const failure = { error: describe(err).slice(0, 300) };
      await ctx.step({
        kind: "tool_result",
        tool: id,
        input: args,
        output: failure,
        durationMs: Date.now() - startedAt,
      });
      return failure;
    }
  };
}

/**
 * Runs a tool for real, outside the model loop. Used when a person approves a
 * call the run had paused on — the approval, not the model, is what executes it.
 */
export async function runApproved(
  ctx: ToolContext,
  id: ToolId,
  args: Record<string, unknown>,
): Promise<unknown> {
  const bodies: Partial<Record<ToolId, (a: Record<string, unknown>) => Promise<unknown>>> = {
    pin_note: (a) => pinNoteBody(ctx, a as { body: string }),
    post_message: (a) => postMessageBody(ctx, a as { group: string; body: string }),
    http_fetch: (a) => httpFetchBody(a as { url: string }),
    shell: (a) => shellBody(ctx, a as { command: string; cwd?: string }),
    read_file: (a) => readFileBody(ctx, a as { path: string }),
    write_file: (a) => writeFileBody(ctx, a as { path: string; content: string }),
    list_files: (a) => listFilesBody(ctx, a as { path?: string }),
  };
  const body = bodies[id];
  if (!body) return { error: `No approved path for "${id}".` };

  const startedAt = Date.now();
  await ctx.step({ kind: "tool_call", tool: id, input: args });
  try {
    const output = await body(args);
    await ctx.step({
      kind: "tool_result",
      tool: id,
      input: args,
      output: output as Record<string, unknown>,
      durationMs: Date.now() - startedAt,
    });
    return output;
  } catch (err) {
    const failure = { error: describe(err).slice(0, 300) };
    await ctx.step({ kind: "tool_result", tool: id, input: args, output: failure });
    return failure;
  }
}

/* ── Reading ──────────────────────────────────────────────────────────── */

function searchMemory(ctx: ToolContext) {
  return tool({
    description:
      "Search this company's confirmed decision memory. Returns only records a person confirmed; " +
      "anything replaced by a later decision is swapped for the one in force.",
    inputSchema: jsonSchema<{ query: string; as_of?: string }>({
      type: "object",
      properties: {
        query: { type: "string", description: "What to look for, in the words a colleague would use." },
        as_of: { type: "string", description: "Optional YYYY-MM-DD: what governed on that date." },
      },
      required: ["query"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "search_memory", async ({ query, as_of }) => {
      const r = retrieveDecisions({
        query,
        decisions: ctx.room.decisions,
        edges: ctx.room.edges,
        asOf: as_of && /^\d{4}-\d{2}-\d{2}$/.test(as_of) ? as_of : undefined,
      });
      return {
        as_of: r.asOf,
        found: r.included.map((i) => ({
          ref: i.decision.ref,
          title: i.decision.title,
          decided_at: i.decision.decided_at,
          decision_maker: i.decision.decision_maker,
          problem: i.decision.problem,
          reasoning: i.decision.reasoning ?? "NOT RECORDED — do not invent one",
          stands_in_for: i.insteadOf,
        })),
        held_back: r.filtered.slice(0, 6).map((f) => ({
          ref: f.decision.ref,
          title: f.decision.title,
          reason: f.reason,
          governed_by: f.governedBy,
        })),
      };
    }),
  });
}

function readNotes(ctx: ToolContext) {
  return tool({
    description: "Read the notes pinned to this room. They apply to every answer given here.",
    inputSchema: jsonSchema<Record<string, never>>({ type: "object", properties: {}, additionalProperties: false }),
    execute: guarded(ctx, "read_notes", async () => ({
      room: ctx.room.roomName,
      notes: ctx.room.notes.map((n) => ({ body: n.body, by: n.author_name, at: n.created_at })),
    })),
  });
}

function readRoom(ctx: ToolContext) {
  return tool({
    description:
      "Read recent conversations in the room — what other people and agent groups are working on. " +
      "Private groups are never returned.",
    inputSchema: jsonSchema<{ query?: string }>({
      type: "object",
      properties: { query: { type: "string", description: "Optional topic. Omit for the most recent threads." } },
      additionalProperties: false,
    }),
    execute: guarded(ctx, "read_room", async ({ query }) => ({
      threads: retrieveRoomTalk({
        query: query ?? "",
        messages: ctx.room.messages,
        threads: ctx.room.threads,
        groups: ctx.room.groups,
        excludeThreadId: ctx.bot.thread_id,
        // A bot has no owner identity, so private groups stay invisible to it.
        viewerId: "",
        limit: 4,
      }).map((h) => ({ group: h.groupName, thread: h.threadTitle, last_at: h.lastAt, lines: h.lines })),
    })),
  });
}

function clock(ctx: ToolContext) {
  return tool({
    description: "The current date and time, in UTC.",
    inputSchema: jsonSchema<Record<string, never>>({ type: "object", properties: {}, additionalProperties: false }),
    execute: guarded(ctx, "clock", async () => {
      const now = new Date();
      return { iso: now.toISOString(), date: now.toISOString().slice(0, 10), weekday: WEEKDAYS[now.getUTCDay()] };
    }),
  });
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* ── Writing ──────────────────────────────────────────────────────────── */

function proposeDecision(ctx: ToolContext) {
  return tool({
    description:
      "File a decision candidate for human review. It is stored but stays invisible to every agent, " +
      "including you, until a person confirms it. Never state reasoning that was not in the source.",
    inputSchema: jsonSchema<{
      title: string;
      problem?: string;
      reasoning?: string;
      decided_at?: string;
      decision_maker?: string;
      department?: string;
    }>({
      type: "object",
      properties: {
        title: { type: "string", description: "The decision itself, as one sentence." },
        problem: { type: "string" },
        reasoning: { type: "string", description: "Only if it was actually recorded. Omit otherwise." },
        decided_at: { type: "string", description: "YYYY-MM-DD, if stated." },
        decision_maker: { type: "string" },
        department: { type: "string" },
      },
      required: ["title"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "propose_decision", async (args) => {
      const ref = await insertCandidate(ctx, args);
      return {
        ref,
        status: "candidate",
        note: "Filed for review. It will not reach any agent until a person confirms it.",
      };
    }),
  });
}

function pinNote(ctx: ToolContext) {
  return tool({
    description: "Pin a note to company memory. Pinned notes are injected into every agent prompt in this room.",
    inputSchema: jsonSchema<{ body: string }>({
      type: "object",
      properties: { body: { type: "string", description: "One short paragraph." } },
      required: ["body"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "pin_note", (args) => pinNoteBody(ctx, args)),
  });
}

async function pinNoteBody(ctx: ToolContext, args: { body: string }) {
  const body = String(args.body ?? "").trim().slice(0, 600);
  if (!body) return { error: "Empty note." };
  const { error } = await ctx.sb.from("gather_memory_notes").insert({
    room_id: ctx.roomId,
    body,
    author_name: `${ctx.bot.name} (bot)`,
  });
  if (error) return { error: error.message };
  return { pinned: true, body };
}

function postMessage(ctx: ToolContext) {
  return tool({
    description: "Post a message into an agent group's thread, where the people in this room will read it.",
    inputSchema: jsonSchema<{ group: string; body: string }>({
      type: "object",
      properties: {
        group: { type: "string", description: "The group's name, as shown in the room." },
        body: { type: "string" },
      },
      required: ["group", "body"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "post_message", (args) => postMessageBody(ctx, args)),
  });
}

async function postMessageBody(ctx: ToolContext, args: { group: string; body: string }) {
  const wanted = String(args.group ?? "").trim().toLowerCase();
  const body = String(args.body ?? "").trim().slice(0, 4000);
  if (!body) return { error: "Empty message." };

  // Private groups are not addressable: a bot has no owner identity.
  const target = ctx.room.groups.find((g) => g.acl === "team" && g.name.toLowerCase() === wanted);
  if (!target) {
    return {
      error: `No team group called "${args.group}".`,
      groups: ctx.room.groups.filter((g) => g.acl === "team").map((g) => g.name),
    };
  }

  const existing = ctx.room.threads.filter((t) => t.group_id === target.id);
  let threadId = existing[existing.length - 1]?.id ?? null;
  if (!threadId) {
    const { data, error } = await ctx.sb
      .from("gather_threads")
      .insert({
        room_id: ctx.roomId,
        group_id: target.id,
        title: `From ${ctx.bot.name}`,
        created_by: `${ctx.bot.name} (bot)`,
      })
      .select()
      .single();
    if (error || !data) return { error: error?.message ?? "Could not open a thread." };
    threadId = (data as Thread).id;
  }

  const { error } = await ctx.sb.from("gather_messages").insert({
    room_id: ctx.roomId,
    thread_id: threadId,
    role: "assistant",
    content: body,
    author_name: ctx.bot.name,
    agent_name: ctx.bot.name,
    model: ctx.bot.model,
  });
  if (error) return { error: error.message };
  return { posted_to: target.name, thread_id: threadId };
}

/* ── Leaving the building ─────────────────────────────────────────────── */

function httpFetch(ctx: ToolContext) {
  return tool({
    description: "Fetch a public https URL and return its text, trimmed. Read-only: GET, no credentials sent.",
    inputSchema: jsonSchema<{ url: string }>({
      type: "object",
      properties: { url: { type: "string", description: "An absolute https URL." } },
      required: ["url"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "http_fetch", (args) => httpFetchBody(args)),
  });
}

const MAX_FETCH_CHARS = 20_000;

async function httpFetchBody(args: { url: string }) {
  if (!HTTP_ENABLED()) return { error: "URL fetching is switched off on this deployment (NEXT_PUBLIC_BOT_HTTP_ENABLED)." };
  const guard = await checkPublicHttps(String(args.url ?? ""));
  if (guard) return { error: guard };

  const stop = AbortSignal.timeout(8000);
  try {
    const res = await fetch(args.url, {
      redirect: "error",
      signal: stop,
      headers: { "User-Agent": "Agentory-bot/1.0", Accept: "text/html,text/plain,application/json;q=0.9" },
    });
    const text = (await res.text()).slice(0, MAX_FETCH_CHARS);
    return {
      status: res.status,
      content_type: res.headers.get("content-type"),
      truncated: text.length >= MAX_FETCH_CHARS,
      body: text,
    };
  } catch (err) {
    return { error: describe(err).slice(0, 200) };
  }
}

/**
 * Anonymous visitors can reach a room, so a bot's fetch tool must not become a
 * probe of whatever the server can see: https only, and the hostname has to
 * resolve to a public address.
 */
export async function checkPublicHttps(raw: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "That is not a URL.";
  }
  if (url.protocol !== "https:") return "Only https URLs can be fetched.";

  const allow = (process.env.BOT_HTTP_ALLOWLIST ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allow.length && !allow.some((h) => url.hostname.toLowerCase() === h || url.hostname.toLowerCase().endsWith(`.${h}`))) {
    return `This deployment only allows: ${allow.join(", ")}.`;
  }

  // URL.hostname keeps the brackets on an IPv6 literal, and isIP rejects those.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) return "That hostname does not resolve.";
  if (addresses.some((a) => isPrivateAddress(a.address))) return "That hostname resolves to a private address.";
  return null;
}

export function isPrivateAddress(address: string): boolean {
  const v = isIP(address);
  if (v === 4) {
    const [a = 0, b = 0] = address.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true; // link-local, and cloud metadata
    if (a >= 224) return true;
    return false;
  }
  if (v === 6) {
    const a = address.toLowerCase();
    if (a === "::1" || a === "::") return true;
    if (a.startsWith("fe80") || a.startsWith("fc") || a.startsWith("fd")) return true;
    // ::ffff:10.0.0.1 and friends.
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return false;
  }
  return true;
}

/* ── The bot's own computer ───────────────────────────────────────────── */

function shellTool(ctx: ToolContext) {
  return tool({
    description:
      "Run a shell command on your own Linux box (Debian, with python3, node and the usual tools). " +
      "The box is yours for this run only and cannot reach this app or its database. " +
      "Install what you need with pip or npm.",
    inputSchema: jsonSchema<{ command: string; cwd?: string }>({
      type: "object",
      properties: {
        command: { type: "string", description: "The command line to run, e.g. `ls -la` or `python3 script.py`." },
        cwd: { type: "string", description: "Working directory. Defaults to /home/user." },
      },
      required: ["command"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "shell", (args) => shellBody(ctx, args)),
  });
}

async function shellBody(ctx: ToolContext, args: { command: string; cwd?: string }) {
  const command = String(args.command ?? "").trim();
  if (!command) return { error: "Empty command." };
  const sandbox = await ctx.sandbox.get();
  return runCommand(sandbox, command, args.cwd?.trim() || undefined);
}

function readFileTool(ctx: ToolContext) {
  return tool({
    description: "Read a file from your box.",
    inputSchema: jsonSchema<{ path: string }>({
      type: "object",
      properties: { path: { type: "string", description: "Absolute path, e.g. /home/user/notes.md." } },
      required: ["path"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "read_file", (args) => readFileBody(ctx, args)),
  });
}

async function readFileBody(ctx: ToolContext, args: { path: string }) {
  const path = String(args.path ?? "").trim();
  if (!path) return { error: "No path given." };
  return readFile(await ctx.sandbox.get(), path);
}

function writeFileTool(ctx: ToolContext) {
  return tool({
    description: "Write a file on your box, creating or replacing it.",
    inputSchema: jsonSchema<{ path: string; content: string }>({
      type: "object",
      properties: {
        path: { type: "string", description: "Absolute path, e.g. /home/user/script.py." },
        content: { type: "string" },
      },
      required: ["path", "content"],
      additionalProperties: false,
    }),
    execute: guarded(ctx, "write_file", (args) => writeFileBody(ctx, args)),
  });
}

async function writeFileBody(ctx: ToolContext, args: { path: string; content: string }) {
  const path = String(args.path ?? "").trim();
  if (!path) return { error: "No path given." };
  return writeFile(await ctx.sandbox.get(), path, String(args.content ?? ""));
}

function listFilesTool(ctx: ToolContext) {
  return tool({
    description: "List a directory on your box.",
    inputSchema: jsonSchema<{ path?: string }>({
      type: "object",
      properties: { path: { type: "string", description: "Defaults to /home/user." } },
      additionalProperties: false,
    }),
    execute: guarded(ctx, "list_files", (args) => listFilesBody(ctx, args)),
  });
}

async function listFilesBody(ctx: ToolContext, args: { path?: string }) {
  return listFiles(await ctx.sandbox.get(), args.path?.trim() || "/home/user");
}

/* ── Decision candidates ──────────────────────────────────────────────── */

/**
 * `seq` comes from the current maximum, so two writers can collide on the
 * (room_id, ref) unique constraint. Same retry the browser path uses.
 */
async function insertCandidate(
  ctx: ToolContext,
  args: { title: string; problem?: string; reasoning?: string; decided_at?: string; decision_maker?: string; department?: string },
): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: maxRow } = await ctx.sb
      .from("gather_decisions")
      .select("seq")
      .eq("room_id", ctx.roomId)
      .order("seq", { ascending: false })
      .limit(1)
      .maybeSingle();
    const seq = ((maxRow?.seq as number | undefined) ?? 0) + 1;
    const ref = formatRef(seq);
    const { error } = await ctx.sb.from("gather_decisions").insert({
      room_id: ctx.roomId,
      ref,
      seq,
      title: String(args.title).slice(0, 300),
      status: "candidate",
      department: args.department?.slice(0, 40) || "other",
      decided_at: /^\d{4}-\d{2}-\d{2}$/.test(args.decided_at ?? "") ? args.decided_at : null,
      decision_maker: args.decision_maker?.slice(0, 120) ?? null,
      problem: args.problem?.slice(0, 1000) ?? null,
      reasoning: args.reasoning?.slice(0, 2000) ?? null,
      evidence: [{ type: "manual", excerpt: "", source_url: null, source_ref: `${ctx.bot.name} (bot run)` }],
      confidence: 50,
      source: "extracted",
      created_by: `${ctx.bot.name} (bot)`,
    });
    if (!error) return ref;
    if (error.code !== "23505") throw error;
  }
  throw new Error("Could not allocate a decision reference.");
}
