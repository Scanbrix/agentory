"use client";

import { useMemo } from "react";
import type { RoomApi } from "@/lib/useRoom";
import type { TraceRetrieval } from "@/lib/traces";
import { tone } from "@/lib/palette";

export type FeedAction =
  | { kind: "group"; groupId: string; threadId?: string }
  | { kind: "decision"; ref: string }
  | { kind: "trace"; traceId: string }
  | { kind: "review" };

export interface FeedEntry {
  id: string;
  at: number;
  who: string;
  text: string;
  accent?: string;
  action?: FeedAction;
}

/** A running account of the office in plain words, built only from records that exist. */
export function useRecent(api: RoomApi, limit = 40): FeedEntry[] {
  return useMemo(() => {
    const out: FeedEntry[] = [];
    const threadById = new Map(api.threads.map((t) => [t.id, t]));
    const groupById = new Map(api.groups.map((g) => [g.id, g]));
    const decisionById = new Map(api.decisions.map((d) => [d.id, d]));

    for (const m of api.messages) {
      const th = threadById.get(m.thread_id);
      const g = th?.group_id ? groupById.get(th.group_id) : undefined;
      const refs = new Set(m.content.match(/\bDEC-\d{4}\b/g) ?? []).size;
      out.push({
        id: `m:${m.id}`,
        at: +new Date(m.created_at),
        who: m.role === "assistant" ? m.agent_name ?? "An agent" : m.author_name,
        text:
          m.role === "assistant"
            ? refs
              ? `answered, backed by ${refs} team decision${refs === 1 ? "" : "s"}`
              : "answered"
            : `asked ${g?.name ?? "a team"} “${clip(m.content, 64)}”`,
        accent: g?.accent,
        action: g ? { kind: "group", groupId: g.id, threadId: m.thread_id } : undefined,
      });
    }

    for (const t of api.traces) {
      if (t.kind === "dry_run") {
        const r = t.retrieval as TraceRetrieval;
        const n = r?.included?.length ?? 0;
        out.push({
          id: `t:${t.id}`,
          at: +new Date(t.created_at),
          who: t.actor,
          text: `previewed what ${t.agent_name ?? "an agent"} would read${n ? ` (${n} decision${n === 1 ? "" : "s"})` : ""}`,
          accent: t.group_id ? groupById.get(t.group_id)?.accent : undefined,
          action: { kind: "trace", traceId: t.id },
        });
      } else if (t.kind === "turn" && t.status === "error") {
        out.push({
          id: `t:${t.id}`,
          at: +new Date(t.finished_at ?? t.created_at),
          who: t.agent_name ?? "An agent",
          text: "couldn’t finish an answer",
          action: { kind: "trace", traceId: t.id },
        });
      }
    }

    for (const v of api.versions) {
      const d = decisionById.get(v.decision_id);
      if (!d) continue;
      const confirmed = (v.snapshot as { status?: string }).status === "confirmed";
      out.push({
        id: `v:${v.id}`,
        at: +new Date(v.created_at),
        who: v.created_by,
        text: `${confirmed ? "approved" : "turned down"} “${clip(d.title, 48)}”`,
        action: { kind: "decision", ref: d.ref },
      });
    }

    for (const d of api.decisions) {
      if (d.source !== "extracted") continue;
      out.push({
        id: `d:${d.id}`,
        at: +new Date(d.created_at),
        who: d.created_by,
        text: `found “${clip(d.title, 48)}” in a document, waiting to be checked`,
        action: { kind: "review" },
      });
    }

    return out.sort((a, b) => b.at - a.at).slice(0, limit);
  }, [api.messages, api.threads, api.groups, api.decisions, api.traces, api.versions, limit]);
}

export function RecentList({ entries, onAction }: { entries: FeedEntry[]; onAction: (a: FeedAction) => void }) {
  if (!entries.length) {
    return (
      <p className="px-1 py-2 text-[12.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
        Quiet so far. Ask an agent something and it shows up here.
      </p>
    );
  }
  return (
    <ul className="flex flex-col">
      {entries.map((e) => (
        <li key={e.id} className="a-feed">
          <button
            className="flex w-full items-baseline gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.045)] disabled:hover:bg-transparent"
            onClick={() => e.action && onAction(e.action)}
            disabled={!e.action}
            style={{ cursor: e.action ? "pointer" : "default" }}
          >
            <span className="tnum w-9 shrink-0 text-[11px] font-medium" style={{ color: "var(--text-faint)" }}>
              {clock(e.at)}
            </span>
            <span className="min-w-0 text-[12.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
              <strong style={{ color: e.accent ? tone(e.accent).ink : "var(--text)", fontWeight: 650 }}>{e.who}</strong> {e.text}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function clip(s: string, n: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

export function clock(ms: number) {
  const d = new Date(ms);
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}
