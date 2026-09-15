"use client";

import { useMemo, useState } from "react";
import type { RoomApi } from "@/lib/useRoom";
import type { TraceRetrieval } from "@/lib/traces";
import { tone } from "@/lib/palette";
import { Icon } from "./ui";

export type FeedAction =
  | { kind: "group"; groupId: string; threadId?: string }
  | { kind: "decision"; ref: string }
  | { kind: "trace"; traceId: string }
  | { kind: "review" };

interface Entry {
  id: string;
  at: number;
  who: string;
  text: string;
  accent?: string;
  action?: FeedAction;
}

/** A running account of the room, built only from records that exist. */
export default function ActivityFeed({ api, onAction }: { api: RoomApi; onAction: (a: FeedAction) => void }) {
  const [open, setOpen] = useState(false);

  const entries = useMemo(() => {
    const out: Entry[] = [];
    const threadById = new Map(api.threads.map((t) => [t.id, t]));
    const groupById = new Map(api.groups.map((g) => [g.id, g]));
    const decisionById = new Map(api.decisions.map((d) => [d.id, d]));

    for (const m of api.messages) {
      const th = threadById.get(m.thread_id);
      const g = th?.group_id ? groupById.get(th.group_id) : undefined;
      const refs = [...new Set(m.content.match(/\bDEC-\d{4}\b/g) ?? [])];
      out.push({
        id: `m:${m.id}`,
        at: +new Date(m.created_at),
        who: m.role === "assistant" ? m.agent_name ?? "Agent" : m.author_name,
        text:
          m.role === "assistant"
            ? refs.length
              ? `answered, citing ${refs.join(", ")}`
              : "answered without citing a decision"
            : `asked ${g?.name ?? "a group"}: “${clip(m.content, 56)}”`,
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
          text: `dry-ran “${clip(t.query ?? "", 40)}” · ${n ? `${n} decision${n === 1 ? "" : "s"} would be sent` : "no record matched"}`,
          accent: t.group_id ? groupById.get(t.group_id)?.accent : undefined,
          action: { kind: "trace", traceId: t.id },
        });
      } else if (t.kind === "turn" && t.status === "error") {
        out.push({
          id: `t:${t.id}`,
          at: +new Date(t.finished_at ?? t.created_at),
          who: t.agent_name ?? "Agent",
          text: `could not answer: ${clip(t.error ?? "unknown error", 60)}`,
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
        text: `${confirmed ? "confirmed" : "rejected"} ${d.ref}: ${clip(d.title, 44)}`,
        action: { kind: "decision", ref: d.ref },
      });
    }

    for (const d of api.decisions) {
      if (d.source !== "extracted") continue;
      out.push({
        id: `d:${d.id}`,
        at: +new Date(d.created_at),
        who: d.created_by,
        text: `sent ${d.ref} to review: ${clip(d.title, 44)}`,
        action: { kind: "review" },
      });
    }

    return out.sort((a, b) => b.at - a.at).slice(0, 40);
  }, [api.messages, api.threads, api.groups, api.decisions, api.traces, api.versions]);

  const visible = open ? entries : entries.slice(0, 2);

  return (
    <div className="pointer-events-none absolute bottom-4 left-4 z-10 flex w-[372px] max-w-[calc(100vw-32px)] flex-col items-start gap-1.5">
      {entries.length === 0 ? (
        <div className="paper-card pointer-events-auto a-feed rounded-lg px-3 py-2 text-[12px]" style={{ color: "var(--text-dim)" }}>
          Quiet so far. Ask an agent something and it will show up here.
        </div>
      ) : (
        <ul className={`pointer-events-auto flex w-full flex-col gap-1.5 ${open ? "scroll max-h-[46vh] pr-1" : ""}`}>
          {[...visible].reverse().map((e) => (
            <li key={e.id} className="a-feed">
              <button
                className="paper-card flex w-full items-baseline gap-2 rounded-lg px-3 py-2 text-left transition-transform hover:-translate-y-px"
                onClick={() => e.action && onAction(e.action)}
                disabled={!e.action}
                style={{ cursor: e.action ? "pointer" : "default" }}
              >
                <span className="mono shrink-0 tabular-nums" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>
                  {clock(e.at)}
                </span>
                <span className="min-w-0 text-[12.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                  <strong style={{ color: e.accent ? tone(e.accent).ink : "var(--text)", fontWeight: 650 }}>{e.who}</strong>{" "}
                  {e.text}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        className="pointer-events-auto flex items-center gap-2 rounded-lg px-3 py-1.5"
        style={{ background: "#26221c", color: "#fbf6ea", boxShadow: "0 10px 20px -12px rgba(38,34,28,.7)" }}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-tip="A live account of questions, dry runs, confirms and extracts in this room"
      >
        <span className="text-[11px] font-semibold" style={{ letterSpacing: ".04em" }}>
          Activity
        </span>
        <span className="text-[11px]" style={{ opacity: 0.6 }}>
          live
        </span>
        <span className="mono rounded px-1.5" style={{ fontSize: 10.5, background: "rgba(255,255,255,.12)" }}>
          {entries.length}
        </span>
        <Icon.Chevron size={11} className={open ? "rotate-90" : "-rotate-90"} />
      </button>
    </div>
  );
}

function clip(s: string, n: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

function clock(ms: number) {
  const d = new Date(ms);
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}
