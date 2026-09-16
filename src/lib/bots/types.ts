/**
 * A bot is an agent that owns a task rather than a chat turn.
 *
 * Groups (src/lib/types.ts) answer when spoken to. A bot is given a task,
 * plans, calls tools, and stops at anything guarded until a person approves
 * it. It can be started by a person, a schedule, or a webhook.
 */

import type { Accent } from "../types";

export type ToolId =
  | "search_memory"
  | "read_notes"
  | "read_room"
  | "propose_decision"
  | "pin_note"
  | "post_message"
  | "http_fetch"
  | "clock"
  | "shell"
  | "read_file"
  | "write_file"
  | "list_files";

/** 'ask' pauses the run on a guarded tool; 'auto' lets it through, logged. */
export type Autonomy = "ask" | "auto";

export interface Bot {
  id: string;
  room_id: string;
  name: string;
  avatar: string;
  accent: Accent;
  blurb: string;
  instructions: string;
  model: string | null;
  tools: ToolId[];
  autonomy: Autonomy;
  max_steps: number;
  group_id: string | null;
  thread_id: string | null;
  schedule: string | null;
  schedule_task: string | null;
  next_run_at: string | null;
  last_run_at: string | null;
  webhook_token: string;
  enabled: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type RunTrigger = "manual" | "schedule" | "webhook";

export type RunStatus =
  | "running"
  | "awaiting_approval"
  | "ok"
  | "error"
  | "denied"
  | "cancelled";

export interface BotRun {
  id: string;
  room_id: string;
  bot_id: string;
  thread_id: string | null;
  trigger: RunTrigger;
  task: string;
  status: RunStatus;
  actor: string;
  model: string | null;
  provider_host: string | null;
  /** The model transcript, so a run paused for approval can be resumed. */
  messages: unknown[];
  /** The run's sandbox, kept across an approval pause. Null until one is needed. */
  sandbox_id: string | null;
  output: string | null;
  error: string | null;
  step_count: number;
  started_at: string;
  finished_at: string | null;
}

export type StepKind =
  | "plan"
  | "tool_call"
  | "tool_result"
  | "approval_request"
  | "approval_decision"
  | "answer"
  | "error";

export interface BotStep {
  id: string;
  room_id: string;
  run_id: string;
  idx: number;
  kind: StepKind;
  tool: ToolId | null;
  input: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  body: string | null;
  status: "none" | "pending" | "approved" | "denied";
  decided_by: string | null;
  duration_ms: number | null;
  created_at: string;
}

/** What a run is still live for — a run in either state is not finished. */
export const OPEN_STATUSES: RunStatus[] = ["running", "awaiting_approval"];

export function isOpen(run: Pick<BotRun, "status">) {
  return OPEN_STATUSES.includes(run.status);
}

/** The editable shape of a bot: what the modal collects and what import produces. */
export interface BotDraft {
  name: string;
  avatar: string;
  accent: Accent;
  blurb: string;
  instructions: string;
  model: string | null;
  tools: ToolId[];
  autonomy: Autonomy;
  max_steps: number;
  group_id: string | null;
  schedule: string | null;
  schedule_task: string | null;
}
