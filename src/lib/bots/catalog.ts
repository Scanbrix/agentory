/**
 * The tool catalog. One list, read by the server that runs the tools and by
 * the UI that lets you pick them, so what a bot is allowed to do is never
 * described in two places that can drift.
 *
 * "guarded" is the whole safety story: a guarded tool either changes what the
 * room remembers, speaks on the room's behalf, or leaves the building. Those
 * pause the run for a human unless the bot's owner set it to run unattended.
 */

import type { ToolId } from "./types";

export interface ToolInfo {
  id: ToolId;
  label: string;
  /** Shown in the picker; also the model-facing description prefix. */
  blurb: string;
  guarded: boolean;
  /** Set when a deployment has switched the tool off. */
  requiresEnv?: string;
}

export const TOOLS: ToolInfo[] = [
  {
    id: "search_memory",
    label: "Search decision memory",
    blurb: "Search confirmed decisions. Candidates awaiting review stay invisible, as they do for every other agent.",
    guarded: false,
  },
  {
    id: "read_notes",
    label: "Read pinned notes",
    blurb: "Read the company notes pinned to this room.",
    guarded: false,
  },
  {
    id: "read_room",
    label: "Read room conversations",
    blurb: "Read recent threads in the room, so the bot knows what people are already working on.",
    guarded: false,
  },
  {
    id: "clock",
    label: "Clock",
    blurb: "Read the current date and time. Scheduled bots need it to know when they woke up.",
    guarded: false,
  },
  {
    id: "propose_decision",
    label: "Propose a decision",
    blurb: "File a decision candidate for human review. Candidates never reach another agent until a person confirms them.",
    guarded: false,
  },
  {
    id: "pin_note",
    label: "Pin a company note",
    blurb: "Add a note that is injected into every agent prompt in this room.",
    guarded: true,
  },
  {
    id: "post_message",
    label: "Post into a group thread",
    blurb: "Speak in another group's thread, where teammates will read it.",
    guarded: true,
  },
  {
    id: "shell",
    label: "Run a shell command",
    blurb: "Run a command on the bot's own Linux box. Nothing it does there can touch this app or its database.",
    guarded: true,
    requiresEnv: "E2B_API_KEY",
  },
  {
    id: "read_file",
    label: "Read a file",
    blurb: "Read a file from the bot's box.",
    guarded: true,
    requiresEnv: "E2B_API_KEY",
  },
  {
    id: "write_file",
    label: "Write a file",
    blurb: "Write a file on the bot's box.",
    guarded: true,
    requiresEnv: "E2B_API_KEY",
  },
  {
    id: "list_files",
    label: "List a directory",
    blurb: "List a directory on the bot's box.",
    guarded: true,
    requiresEnv: "E2B_API_KEY",
  },
  {
    id: "http_fetch",
    label: "Fetch a URL",
    blurb: "Read a public https page. Off unless the deployment sets NEXT_PUBLIC_BOT_HTTP_ENABLED=1.",
    guarded: true,
    requiresEnv: "NEXT_PUBLIC_BOT_HTTP_ENABLED",
  },
];

export const TOOL_BY_ID = new Map<ToolId, ToolInfo>(TOOLS.map((t) => [t.id, t]));

/**
 * A public capability flag, not a secret: the picker has to grey the tool out
 * for the same reason the runner has to refuse it. It lives here rather than
 * beside the tool bodies, which pull in node-only modules.
 */
export const HTTP_ENABLED = () => process.env.NEXT_PUBLIC_BOT_HTTP_ENABLED === "1";

/** Same story for the sandbox: the server holds E2B_API_KEY, the picker holds this. */
export const SANDBOX_ENABLED = () => process.env.NEXT_PUBLIC_E2B_ENABLED === "1";

/** Tools that need a sandbox to exist before they mean anything. */
export const SANDBOX_TOOLS: ToolId[] = ["shell", "read_file", "write_file", "list_files"];

export const SAFE_TOOL_IDS = TOOLS.filter((t) => !t.guarded).map((t) => t.id);

export function isGuarded(id: ToolId): boolean {
  return TOOL_BY_ID.get(id)?.guarded ?? true;
}

export function toolLabel(id: string): string {
  return TOOL_BY_ID.get(id as ToolId)?.label ?? id;
}

/** The starting kit for a new bot: everything that only reads, plus review-gated proposals. */
export const DEFAULT_TOOLS: ToolId[] = ["search_memory", "read_notes", "read_room", "clock"];
