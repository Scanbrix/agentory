"use client";

import { useMemo, useState } from "react";
import type { RoomApi } from "@/lib/useRoom";
import type { Decision, DecisionEdge } from "@/lib/decisions/types";
import { decisionHealth, EDGE_LABEL } from "@/lib/decisions/types";
import { hybridSearchDecisions } from "@/lib/decisions/search";
import { asOfQuery } from "@/lib/decisions/temporal";
import { today } from "@/lib/decisions/retrieval";
import type { Identity } from "@/lib/identity";
import MemoryPane from "./MemoryPane";
import { Empty, Icon } from "./ui";

export type RailTab = "decisions" | "review" | "pinned";

export const STATUS_TONE: Record<string, { fg: string; bg: string; border: string }> = {
  confirmed: { fg: "var(--green)", bg: "rgba(var(--moss-rgb),.1)", border: "rgba(var(--moss-rgb),.28)" },
  active: { fg: "var(--green)", bg: "rgba(var(--moss-rgb),.1)", border: "rgba(var(--moss-rgb),.28)" },
  superseded: { fg: "var(--text-faint)", bg: "rgba(var(--ink-rgb),.04)", border: "var(--line)" },
  candidate: { fg: "var(--amber)", bg: "rgba(var(--amber-rgb),.1)", border: "rgba(var(--amber-rgb),.3)" },
  rejected: { fg: "var(--red)", bg: "rgba(var(--red-rgb),.08)", border: "rgba(var(--red-rgb),.25)" },
  archived: { fg: "var(--text-faint)", bg: "rgba(var(--ink-rgb),.04)", border: "var(--line)" },
};

export function StatusChip({ status }: { status: string }) {
  const t = STATUS_TONE[status] ?? STATUS_TONE.archived!;
  return (
    <span className="chip" style={{ color: t.fg, background: t.bg, borderColor: t.border, height: 18, fontSize: 9.5 }}>
      {status}
    </span>
  );
}

export default function MemoryRail({
  api,
  me,
  onOpenDecision,
  onOpenGraph,
  onOpenExtract,
  initialTab = "decisions",
  onClose,
}: {
  api: RoomApi;
  me: Identity;
  onOpenDecision: (ref: string) => void;
  onOpenGraph: () => void;
  onOpenExtract: () => void;
  initialTab?: RailTab;
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<RailTab>(initialTab);
  const [q, setQ] = useState("");
  const [asOf, setAsOf] = useState("");
  const [showReplaced, setShowReplaced] = useState(false);

  const candidates = api.decisions.filter((d) => d.status === "candidate");
  const pendingEdges = api.edges.filter((e) => !e.confirmed);
  const reviewCount = candidates.length + pendingEdges.length;
  const pinnedTokens = Math.ceil(api.notes.reduce((n, x) => n + x.body.length, 0) / 4);

  const byId = useMemo(() => new Map(api.decisions.map((d) => [d.id, d])), [api.decisions]);
  const replacedBy = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of api.edges) {
      if (e.confirmed && e.type === "supersedes") map.set(e.to_id, byId.get(e.from_id)?.ref ?? "");
    }
    return map;
  }, [api.edges, byId]);

  const rows = useMemo(() => {
    const reviewed = api.decisions.filter((d) => d.status !== "candidate" && d.status !== "rejected");
    if (asOf) {
      const governing = new Set(asOfQuery(api.decisions, api.edges, asOf).map((d) => d.id));
      return reviewed
        .filter((d) => governing.has(d.id))
        .map((d) => ({ d, score: null as number | null }));
    }
    if (q.trim()) {
      return hybridSearchDecisions(q, reviewed, 20).map((m) => ({ d: m.decision, score: m.score as number | null }));
    }
    return reviewed
      .filter((d) => showReplaced || !replacedBy.has(d.id))
      .sort((a, b) => (b.decided_at ?? "").localeCompare(a.decided_at ?? ""))
      .map((d) => ({ d, score: null as number | null }));
  }, [api.decisions, api.edges, asOf, q, showReplaced, replacedBy]);

  const replacedCount = api.decisions.filter((d) => replacedBy.has(d.id)).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-3 pb-2 pt-3">
        <div className="mb-2.5 flex items-center justify-between px-0.5">
          <div className="flex items-center gap-2">
            <Icon.Brain size={14} />
            <span className="sign" style={{ fontSize: 12, letterSpacing: ".1em" }}>
              Memory
            </span>
          </div>
          <div className="flex gap-1">
            <button className="btn btn-sm btn-ghost" onClick={onOpenGraph} data-tip="A map of how decisions replace, depend on or contradict each other">
              <Icon.Graph size={12.5} />
              Graph
            </button>
            {onClose && (
              <button className="btn btn-icon btn-ghost" style={{ height: 26, width: 26 }} onClick={onClose} aria-label="Close memory" data-tip="Close the memory panel">
                <Icon.Close size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-0.5 rounded-lg p-0.5" style={{ background: "rgba(var(--ink-rgb),.035)", border: "1px solid var(--line-soft)" }}>
          {(
            [
              ["decisions", "Library", "Confirmed decisions every agent retrieves from"],
              ["review", "Review", "Extracted decisions and AI-proposed links. Invisible to agents until you confirm."],
              ["pinned", "Pins", "Freeform notes injected into every agent's prompt"],
            ] as [RailTab, string, string][]
          ).map(([k, label, tip]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              data-tip={tip}
              className="relative flex-1 rounded-[7px] px-0.5 py-1.5 text-[11px] font-medium transition-all"
              style={{
                background: tab === k ? "rgba(var(--ink-rgb),.075)" : "transparent",
                color: tab === k ? "var(--text)" : "var(--text-faint)",
              }}
            >
              {k === "review" ? `${label}${reviewCount ? ` ${reviewCount}` : ""}` : label}
              {k === "review" && reviewCount > 0 && tab !== "review" && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full" style={{ background: "var(--amber)" }} />
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "pinned" && (
        <div className="min-h-0 flex-1">
          <MemoryPane notes={api.notes} approxTokens={pinnedTokens} onAdd={(b) => api.addNote(b, me.name)} onRemove={api.removeNote} />
        </div>
      )}

      {tab === "decisions" && (
        <>
          <div className="shrink-0 px-3 pb-2">
            <div className="relative">
              <input
                className="input"
                style={{ height: 30, paddingLeft: 10, fontSize: 12 }}
                placeholder="Search decisions…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  if (e.target.value) setAsOf("");
                }}
              />
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <label className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-faint)" }} data-tip="Show only the decisions that governed on this date. Replaced rules come back if they were current then.">
                As of
                <input
                  type="date"
                  className="input"
                  style={{ height: 24, padding: "0 6px", fontSize: 11, width: 122, colorScheme: "dark" }}
                  value={asOf}
                  max={today()}
                  onChange={(e) => {
                    setAsOf(e.target.value);
                    if (e.target.value) setQ("");
                  }}
                />
              </label>
              {asOf ? (
                <button className="btn btn-sm btn-ghost" onClick={() => setAsOf("")}>
                  Clear
                </button>
              ) : (
                !q && (
                  <button
                    className="btn btn-sm btn-ghost ml-auto"
                    onClick={() => setShowReplaced((v) => !v)}
                    data-tip="Decisions that a later decision replaced. Hidden by default so the list is what currently governs."
                  >
                    {showReplaced ? "Hide" : "Show"} replaced {replacedCount}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="scroll min-h-0 flex-1 px-3 pb-3">
            {api.decisions.length === 0 ? (
              <Empty
                icon={<Icon.Doc size={17} />}
                title="No decisions yet"
                body="Paste meeting notes or a thread and extract what was decided. Nothing reaches agents until someone confirms it."
                action={
                  <button className="btn btn-sm btn-primary" onClick={onOpenExtract}>
                    <Icon.Plus size={12.5} />
                    Extract from text
                  </button>
                }
              />
            ) : rows.length === 0 ? (
              <p className="px-1 py-6 text-center text-[12px]" style={{ color: "var(--text-faint)" }}>
                {asOf ? "No decision governed on that date." : "No confirmed decision matches."}
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {rows.map(({ d, score }, i) => (
                  <DecisionRow
                    key={d.id}
                    d={d}
                    score={score}
                    replacedBy={replacedBy.get(d.id) ?? null}
                    index={i}
                    onOpen={() => onOpenDecision(d.ref)}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {tab === "review" && (
        <div className="scroll min-h-0 flex-1 px-3 pb-3">
          <button className="btn btn-sm btn-primary mb-3 w-full" onClick={onOpenExtract} data-tip="Paste notes or a thread. Proposed decisions land in this queue; agents see nothing until you confirm.">
            <Icon.Doc size={12.5} />
            Extract decisions from text
          </button>

          <p className="mb-2 px-0.5 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
            Agents never see anything in this queue. Confirming a decision makes it retrievable; confirming a link lets it change what counts as current.
          </p>

          {reviewCount === 0 ? (
            <Empty icon={<Icon.Inbox size={17} />} title="Review queue is clear" body="Extracted decisions and AI-proposed links wait here for a person." />
          ) : (
            <>
              {candidates.length > 0 && <div className="label mb-1.5 mt-1">Decisions · {candidates.length}</div>}
              <ul className="flex flex-col gap-1.5">
                {candidates.map((d) => (
                  <CandidateCard
                    key={d.id}
                    d={d}
                    onOpen={() => onOpenDecision(d.ref)}
                    onConfirm={() => api.confirmDecision(d, me.name)}
                    onReject={() => api.rejectDecision(d, me.name)}
                  />
                ))}
              </ul>

              {pendingEdges.length > 0 && <div className="label mb-1.5 mt-4">Proposed links · {pendingEdges.length}</div>}
              <ul className="flex flex-col gap-1.5">
                {pendingEdges.map((e) => (
                  <EdgeCard
                    key={e.id}
                    e={e}
                    from={byId.get(e.from_id)}
                    to={byId.get(e.to_id)}
                    onConfirm={() => api.confirmEdge(e)}
                    onDismiss={() => api.removeEdge(e)}
                    onOpenDecision={onOpenDecision}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function DecisionRow({
  d,
  score,
  replacedBy,
  index,
  onOpen,
}: {
  d: Decision;
  score: number | null;
  replacedBy: string | null;
  index: number;
  onOpen: () => void;
}) {
  const health = decisionHealth(d);
  return (
    <li className="a-rise" style={{ animationDelay: `${Math.min(index, 10) * 18}ms` }}>
      <button
        onClick={onOpen}
        className="group w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.045)]"
        style={{ border: "1px solid var(--line-soft)", background: "rgba(var(--ink-rgb),.02)", opacity: replacedBy ? 0.62 : 1 }}
      >
        <div className="flex items-center gap-1.5">
          <span className="mono" style={{ color: "var(--text-faint)", fontSize: 10.5 }}>
            {d.ref}
          </span>
          <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
            {d.department} · {d.decided_at ?? "no date"}
          </span>
          {score !== null && (
            <span className="mono ml-auto tabular-nums" style={{ color: "var(--violet-hi)", fontSize: 10.5 }}>
              {score}
            </span>
          )}
        </div>
        <div
          className="mt-0.5 text-[12.5px] leading-snug"
          style={{ color: "var(--text)", textDecoration: replacedBy ? "line-through" : "none", textDecorationColor: "rgba(var(--ink-rgb),.3)" }}
        >
          {d.title}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5">
          {replacedBy ? (
            <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
              replaced by <span className="mono">{replacedBy}</span>
            </span>
          ) : (
            <>
              <span className="h-1 w-14 overflow-hidden rounded-full" style={{ background: "rgba(var(--ink-rgb),.07)" }} data-tip={`Why-completeness ${health}/100 — how fully the 'why' of this decision was recorded`}>
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${health}%`, background: health >= 80 ? "var(--green)" : health >= 60 ? "var(--amber)" : "var(--red)" }}
                />
              </span>
              {!d.reasoning && (
                <span className="text-[10px]" style={{ color: "var(--amber)" }}>
                  why not recorded
                </span>
              )}
            </>
          )}
        </div>
      </button>
    </li>
  );
}

function CandidateCard({ d, onOpen, onConfirm, onReject }: { d: Decision; onOpen: () => void; onConfirm: () => void; onReject: () => void }) {
  const missing = [!d.reasoning && "reasoning", !d.decision_maker && "decision maker", !d.decided_at && "date"].filter(Boolean);
  return (
    <li className="a-rise rounded-xl p-2.5" style={{ background: "rgba(var(--amber-rgb),.05)", border: "1px solid rgba(var(--amber-rgb),.2)" }}>
      <button className="w-full text-left" onClick={onOpen}>
        <div className="flex items-center gap-1.5">
          <span className="mono" style={{ color: "var(--text-faint)", fontSize: 10.5 }}>
            {d.ref}
          </span>
          <span className="chip" style={{ height: 17, fontSize: 9.5 }}>
            {d.source}
          </span>
          <span className="mono ml-auto tabular-nums" style={{ color: d.confidence >= 70 ? "var(--green)" : "var(--amber)", fontSize: 10.5 }}>
            {d.confidence}%
          </span>
        </div>
        <div className="mt-1 text-[12.5px] leading-snug" style={{ color: "var(--text)" }}>
          {d.title}
        </div>
        {d.extraction_note && (
          <div className="mt-1 text-[11px] leading-snug" style={{ color: "var(--text-dim)" }}>
            {d.extraction_note}
          </div>
        )}
        {missing.length > 0 && (
          <div className="mt-1 text-[10.5px]" style={{ color: "var(--amber)" }}>
            Not recorded: {missing.join(", ")}
          </div>
        )}
      </button>
      <div className="mt-2 flex gap-1.5">
        <button className="btn btn-sm flex-1" onClick={onReject} data-tip="Reject. This candidate is never shown to agents.">
          Reject
        </button>
        <button className="btn btn-sm btn-primary flex-1" onClick={onConfirm} data-tip="Confirm. From now on, agents can retrieve this decision.">
          <Icon.Check size={12} />
          Confirm
        </button>
      </div>
    </li>
  );
}

function EdgeCard({
  e,
  from,
  to,
  onConfirm,
  onDismiss,
  onOpenDecision,
}: {
  e: DecisionEdge;
  from?: Decision;
  to?: Decision;
  onConfirm: () => void;
  onDismiss: () => void;
  onOpenDecision: (ref: string) => void;
}) {
  if (!from || !to) return null;
  return (
    <li className="a-rise rounded-xl p-2.5" style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px dashed var(--line-strong)" }}>
      <div className="flex flex-wrap items-center gap-1 text-[11.5px]" style={{ color: "var(--text-dim)" }}>
        <button className="mono hover:underline" style={{ color: "var(--text)" }} onClick={() => onOpenDecision(from.ref)}>
          {from.ref}
        </button>
        <span style={{ color: "var(--violet-hi)" }}>{EDGE_LABEL[e.type]}</span>
        <button className="mono hover:underline" style={{ color: "var(--text)" }} onClick={() => onOpenDecision(to.ref)}>
          {to.ref}
        </button>
        <span className="chip ml-auto" style={{ height: 17, fontSize: 9.5 }}>
          {e.proposed_by === "ai" ? "AI proposed" : "proposed"}
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
        {e.rationale}
      </p>
      <div className="mt-2 flex gap-1.5">
        <button className="btn btn-sm flex-1" onClick={onDismiss} data-tip="Drop this proposed link. Retrieval will keep ignoring it.">
          Dismiss
        </button>
        <button className="btn btn-sm btn-primary flex-1" onClick={onConfirm} data-tip="Confirm the link. A supersedes link changes which decision currently governs.">
          <Icon.Check size={12} />
          Confirm link
        </button>
      </div>
    </li>
  );
}
