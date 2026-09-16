// What every agent in the office is doing right now, in plain words.
//
// One reading of the room's live records, shared by the diorama's bubbles
// and the roster, so a figure and its row can never disagree. Nothing here is
// invented: a state comes from a running trace, an open bot run or a pending
// approval, and "last" lines come from finished ones.

import type { Accent, AgentGroup } from "./types";
import type { Bot, BotRun, BotStep } from "./bots/types";
import type { Trace } from "./traces";
import { toolLabel } from "./bots/catalog";

export type AgentState = "idle" | "busy" | "waiting" | "off";

export interface AgentNow {
  /** `g:<groupId>:<agent name>` for a group agent, `b:<botId>` for a bot. */
  id: string;
  kind: "agent" | "bot";
  name: string;
  role: string;
  groupId: string | null;
  groupName: string | null;
  botId: string | null;
  accent: Accent;
  avatar: string | null;
  state: AgentState;
  /** What it is doing now, or what it last did. */
  doing: string | null;
  /** When `doing` happened (ms). */
  at: number | null;
}

export function clip(s: string, n: number) {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

export function agentKey(groupId: string, name: string) {
  return `g:${groupId}:${name}`;
}

export function officeNow({
  groups,
  traces,
  bots,
  runs,
  pending,
}: {
  groups: AgentGroup[];
  traces: Trace[];
  bots: Bot[];
  runs: BotRun[];
  pending: { step: BotStep; run: BotRun; bot: Bot }[];
}): AgentNow[] {
  const out: AgentNow[] = [];

  const running = new Map<string, Trace>();
  const last = new Map<string, Trace>();
  for (const t of traces) {
    if (t.kind !== "turn" || !t.group_id || !t.agent_name) continue;
    const key = agentKey(t.group_id, t.agent_name);
    if (t.status === "running") running.set(key, t);
    else if (t.status === "ok") {
      const prev = last.get(key);
      if (!prev || +new Date(t.created_at) > +new Date(prev.created_at)) last.set(key, t);
    }
  }

  for (const g of groups) {
    for (const a of g.agents ?? []) {
      const key = agentKey(g.id, a.name);
      const now = running.get(key);
      const prev = last.get(key);
      out.push({
        id: key,
        kind: "agent",
        name: a.name,
        role: a.role,
        groupId: g.id,
        groupName: g.name,
        botId: null,
        accent: g.accent,
        avatar: null,
        state: now ? "busy" : "idle",
        doing: now
          ? now.query
            ? `Answering “${clip(now.query, 60)}”`
            : "Writing a reply"
          : prev?.query
            ? `Last answered “${clip(prev.query, 60)}”`
            : null,
        at: now ? +new Date(now.created_at) : prev ? +new Date(prev.created_at) : null,
      });
    }
  }

  const waiting = new Map(pending.map((p) => [p.bot.id, p]));
  for (const b of bots) {
    const mine = runs.filter((r) => r.bot_id === b.id);
    const open = mine.find((r) => r.status === "running");
    const ask = waiting.get(b.id);
    const done = mine.find((r) => r.status === "ok" || r.status === "error");
    const state: AgentState = ask ? "waiting" : open ? "busy" : b.enabled ? "idle" : "off";
    let doing: string | null = null;
    let at: number | null = null;
    if (ask) {
      doing = `Needs your OK to ${ask.step.tool ? toolLabel(ask.step.tool).toLowerCase() : "continue"}`;
      at = +new Date(ask.step.created_at);
    } else if (open) {
      doing = clip(open.task, 64);
      at = +new Date(open.started_at);
    } else if (!b.enabled) {
      doing = "Switched off";
    } else if (done) {
      doing = `Last did “${clip(done.task, 56)}”`;
      at = +new Date(done.finished_at ?? done.started_at);
    } else if (b.schedule) {
      doing = `Runs ${b.schedule}`;
    }
    out.push({
      id: `b:${b.id}`,
      kind: "bot",
      name: b.name,
      role: b.blurb,
      groupId: b.group_id,
      groupName: groups.find((g) => g.id === b.group_id)?.name ?? null,
      botId: b.id,
      accent: b.accent,
      avatar: b.avatar,
      state,
      doing,
      at,
    });
  }

  return out;
}

/** Busy and waiting first, then most recently active. */
export function byAttention(a: AgentNow, b: AgentNow) {
  const rank = (s: AgentState) => (s === "waiting" ? 0 : s === "busy" ? 1 : s === "idle" ? 2 : 3);
  return rank(a.state) - rank(b.state) || (b.at ?? 0) - (a.at ?? 0);
}
