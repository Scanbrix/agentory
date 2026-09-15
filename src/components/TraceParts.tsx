"use client";

import { useState } from "react";
import type { TraceRetrieval, TraceRetrievalEntry, TraceSection } from "@/lib/traces";
import { FILTER_LABEL, type FilterReason } from "@/lib/decisions/retrieval";
import { Icon } from "./ui";

/** Why each decision did or did not reach the prompt. Shared by chat and inspector. */
export function RetrievalView({
  retrieval,
  onOpenDecision,
  compact = false,
}: {
  retrieval: TraceRetrieval;
  onOpenDecision?: (ref: string) => void;
  compact?: boolean;
}) {
  const { included, filtered } = retrieval;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]" style={{ color: "var(--text-faint)" }}>
        <span>
          Searched <strong style={{ color: "var(--text-dim)" }}>{retrieval.considered}</strong> records
        </span>
        <span>·</span>
        <span>as of {retrieval.asOf}</span>
        <span>·</span>
        <span title="A match needs at least this fused score to reach the prompt">cutoff {retrieval.cutoff}</span>
      </div>

      <div>
        <div className="label mb-1.5 flex items-center gap-1.5">
          <span className="dot" style={{ background: "var(--green)" }} />
          Sent to the agent · {included.length}
        </div>
        {included.length === 0 ? (
          <p
            className="rounded-lg px-3 py-2 text-[11.5px] leading-snug"
            style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px dashed var(--line-strong)", color: "var(--text-dim)" }}
          >
            No confirmed decision matched. The agent is told the records do not cover this.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {included.map((e) => (
              <EntryRow key={e.id} e={e} kind="in" onOpenDecision={onOpenDecision} compact={compact} />
            ))}
          </ul>
        )}
      </div>

      {filtered.length > 0 && (
        <div>
          <div className="label mb-1.5 flex items-center gap-1.5">
            <span className="dot" style={{ background: "var(--text-faint)" }} />
            Matched but held back · {filtered.length}
          </div>
          <ul className="flex flex-col gap-1">
            {filtered.map((e) => (
              <EntryRow key={e.id} e={e} kind="out" onOpenDecision={onOpenDecision} compact={compact} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function EntryRow({
  e,
  kind,
  onOpenDecision,
  compact,
}: {
  e: TraceRetrievalEntry;
  kind: "in" | "out";
  onOpenDecision?: (ref: string) => void;
  compact: boolean;
}) {
  const reasonText =
    kind === "in"
      ? e.reason === "governs_instead"
        ? `in force instead of ${e.insteadOf?.join(", ")}`
        : e.insteadOf?.length
          ? `matched · replaces ${e.insteadOf.join(", ")}`
          : "matched"
      : e.reason === "superseded"
        ? `superseded by ${e.governedBy}`
        : e.reason === "not_yet_decided" && e.governedBy
          ? `not decided yet · ${e.governedBy} governed then`
          : FILTER_LABEL[e.reason as FilterReason] ?? e.reason;

  const tone = kind === "in" ? "var(--green)" : e.reason === "awaiting_review" ? "var(--amber)" : "var(--text-faint)";

  return (
    <li
      className="flex items-start gap-2 rounded-lg px-2.5 py-1.5"
      style={{
        background: kind === "in" ? "rgba(var(--moss-rgb),.06)" : "rgba(var(--ink-rgb),.02)",
        border: `1px solid ${kind === "in" ? "rgba(var(--moss-rgb),.2)" : "var(--line-soft)"}`,
        opacity: kind === "out" ? 0.86 : 1,
      }}
    >
      <button
        className="mono shrink-0 rounded px-1 py-px transition-colors hover:bg-[rgba(var(--ink-rgb),0.08)]"
        style={{ color: kind === "in" ? "var(--text)" : "var(--text-dim)", fontSize: 10.5, marginTop: 1 }}
        onClick={() => onOpenDecision?.(e.ref)}
        disabled={!onOpenDecision}
        title="Open decision"
      >
        {e.ref}
      </button>
      <div className="min-w-0 flex-1">
        <div
          className={`text-[12px] leading-snug ${compact ? "truncate" : ""}`}
          style={{ color: kind === "in" ? "var(--text)" : "var(--text-dim)", textDecoration: e.reason === "superseded" ? "line-through" : "none", textDecorationColor: "rgba(var(--ink-rgb),.25)" }}
        >
          {e.title}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10.5px]" style={{ color: tone }}>
          <span>{reasonText}</span>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="mono tabular-nums" style={{ color: "var(--text-dim)", fontSize: 11 }}>
          {e.score}
        </div>
        {kind === "in" && e.reason === "matched" && e.keyword !== undefined && (
          <div className="mono tabular-nums" style={{ color: "var(--text-faint)", fontSize: 9.5 }} title="keyword / semantic">
            {e.keyword}/{e.semantic}
          </div>
        )}
      </div>
    </li>
  );
}

/** Collapsible prompt sections with sizes. */
export function SectionsView({ sections, defaultOpen }: { sections: TraceSection[]; defaultOpen?: string }) {
  const [open, setOpen] = useState<string | null>(defaultOpen ?? null);
  const total = sections.reduce((n, s) => n + s.approxTokens, 0);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="label">System prompt · {sections.length} sections</span>
        <span className="mono tabular-nums" style={{ color: "var(--text-faint)" }}>
          ~{total}t
        </span>
      </div>
      {sections.map((s) => {
        const isOpen = open === s.key;
        const share = total ? Math.max(2, Math.round((s.approxTokens / total) * 100)) : 0;
        return (
          <div
            key={s.key}
            className="mb-1 overflow-hidden rounded-lg"
            style={{ border: "1px solid var(--line-soft)", background: "rgba(var(--ink-rgb),.022)" }}
          >
            <button className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left" onClick={() => setOpen(isOpen ? null : s.key)}>
              <span
                className="transition-transform"
                style={{ color: "var(--text-faint)", transform: isOpen ? "rotate(90deg)" : "none", display: "inline-flex" }}
              >
                <Icon.Chevron size={11} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium" style={{ color: "var(--text)" }}>
                {s.label}
              </span>
              <span className="hidden h-1 w-12 overflow-hidden rounded-full sm:block" style={{ background: "rgba(var(--ink-rgb),.06)" }}>
                <span className="block h-full rounded-full" style={{ width: `${share}%`, background: "var(--violet)" }} />
              </span>
              <span className="mono w-10 text-right tabular-nums" style={{ color: "var(--text-faint)", fontSize: 10.5 }}>
                {s.approxTokens}t
              </span>
              <span className="chip" style={{ fontSize: 9.5 }}>
                {s.origin}
              </span>
            </button>
            {isOpen && (
              <pre
                className="mono a-rise scroll max-h-72 overflow-auto whitespace-pre-wrap px-3 pb-3 leading-[1.6]"
                style={{ color: "var(--text-dim)" }}
              >
                {s.body}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Renders message text with DEC-#### references as clickable chips. */
export function WithCitations({ text, onOpenDecision }: { text: string; onOpenDecision?: (ref: string) => void }) {
  const parts = text.split(/\b(DEC-\d{4})\b/g);
  return (
    <>
      {parts.map((p, i) =>
        /^DEC-\d{4}$/.test(p) ? (
          <button
            key={i}
            className="mono mx-px inline-flex items-center rounded px-1 align-baseline transition-colors hover:bg-[rgba(var(--ink-rgb),0.1)]"
            style={{ fontSize: 11, background: "var(--violet-dim)", color: "var(--violet-hi)", border: "1px solid rgba(var(--accent-rgb),.3)" }}
            onClick={() => onOpenDecision?.(p)}
            title="Open this decision"
          >
            {p}
          </button>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}
