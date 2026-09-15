"use client";

import type { RoomApi } from "@/lib/useRoom";
import type { Decision } from "@/lib/decisions/types";
import { decisionHealth, EDGE_LABEL } from "@/lib/decisions/types";
import { buildSupersessionChain, validityWindow } from "@/lib/decisions/temporal";
import { today } from "@/lib/decisions/retrieval";
import type { Identity } from "@/lib/identity";
import { Icon, Modal } from "./ui";
import { StatusChip } from "./MemoryRail";
import { ago } from "./MemoryPane";

export default function DecisionModal({
  decision: d,
  api,
  me,
  onClose,
  onOpenDecision,
}: {
  decision: Decision;
  api: RoomApi;
  me: Identity;
  onClose: () => void;
  onOpenDecision: (ref: string) => void;
}) {
  const byId = new Map(api.decisions.map((x) => [x.id, x]));
  const chain = buildSupersessionChain(d.id, api.edges, api.decisions, today());
  const validity = validityWindow(d, api.edges, api.decisions);
  const links = api.edges.filter((e) => e.type !== "supersedes" && (e.from_id === d.id || e.to_id === d.id));
  const versions = api.versions.filter((v) => v.decision_id === d.id).sort((a, b) => b.version - a.version);
  const inferred = new Set(d.inferred_fields);
  const health = decisionHealth(d);
  const isCandidate = d.status === "candidate";

  return (
    <Modal
      open
      onClose={onClose}
      width={640}
      title={d.title}
      subtitle={`${d.ref} · ${d.department} · ${d.source === "seed" ? "demo seed" : d.source}`}
      footer={
        isCandidate ? (
          <>
            <span className="mr-auto text-[11.5px]" style={{ color: "var(--text-faint)" }}>
              Agents cannot see this until it is confirmed.
            </span>
            <button
              className="btn"
              onClick={async () => {
                await api.rejectDecision(d, me.name);
                onClose();
              }}
            >
              Reject
            </button>
            <button
              className="btn btn-primary"
              onClick={async () => {
                await api.confirmDecision(d, me.name);
                onClose();
              }}
            >
              <Icon.Check size={13} />
              Confirm
            </button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={d.status} />
          <span className="chip">decided {d.decided_at ?? "date not recorded"}</span>
          <span className="chip" title="Extraction confidence">
            {d.confidence}% confidence
          </span>
          <span className="chip" title="How complete the recorded 'why' is">
            <span
              className="dot"
              style={{ background: health >= 80 ? "var(--green)" : health >= 60 ? "var(--amber)" : "var(--red)" }}
            />
            health {health}
          </span>
          {validity.until && (
            <span className="chip" style={{ color: "var(--text-faint)" }}>
              in force {validity.from} → {validity.until}
            </span>
          )}
        </div>

        <Field label="Decision maker" inferred={inferred.has("decision_maker")} value={d.decision_maker} missing="Not recorded. Treated as group consensus or unknown." />
        <Field label="Problem" inferred={inferred.has("problem")} value={d.problem} missing="Not recorded." />
        <Field
          label="Reasoning"
          inferred={inferred.has("reasoning")}
          value={d.reasoning}
          missing="Not recorded. Agents are told the reasoning was never written down, and not to supply one."
          emphasise
        />

        {d.options_considered.length > 0 && (
          <div>
            <div className="label mb-1.5">Options considered</div>
            <ul className="flex flex-wrap gap-1.5">
              {d.options_considered.map((o) => (
                <li key={o} className="chip" style={{ height: "auto", padding: "3px 9px", whiteSpace: "normal" }}>
                  {o}
                </li>
              ))}
            </ul>
          </div>
        )}

        {d.evidence.length > 0 && (
          <div>
            <div className="label mb-1.5">Evidence</div>
            {d.evidence.map((e, i) => (
              <blockquote
                key={i}
                className="rounded-lg px-3 py-2 text-[12px] leading-[1.55]"
                style={{ background: "rgba(var(--ink-rgb),.035)", borderLeft: "2px solid var(--violet)", color: "var(--text-dim)" }}
              >
                {e.excerpt}
                {e.source_ref && (
                  <div className="mt-1 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                    {e.source_ref}
                  </div>
                )}
              </blockquote>
            ))}
            {d.extraction_note && (
              <p className="mt-1.5 text-[11px]" style={{ color: "var(--text-faint)" }}>
                Extraction note: {d.extraction_note}
              </p>
            )}
          </div>
        )}

        {chain.length > 1 && (
          <div>
            <div className="label mb-1.5">Supersession chain · oldest to newest</div>
            <ol className="relative ml-1.5 border-l pl-4" style={{ borderColor: "var(--line-strong)" }}>
              {chain.map((c) => {
                const here = c.id === d.id;
                return (
                  <li key={c.id} className="relative mb-2 last:mb-0">
                    <span
                      className="absolute -left-[21.5px] top-1.5 h-2.5 w-2.5 rounded-full"
                      style={{
                        background: c.active_at_as_of ? "var(--green)" : "var(--panel-solid)",
                        border: `1.5px solid ${c.active_at_as_of ? "var(--green)" : "var(--line-strong)"}`,
                      }}
                    />
                    <button
                      className="w-full rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.05)]"
                      style={{ background: here ? "var(--violet-dim)" : "transparent" }}
                      onClick={() => !here && onOpenDecision(c.ref)}
                    >
                      <div className="flex items-center gap-1.5 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                        <span className="mono">{c.ref}</span>
                        <span>{c.decided_at ?? "no date"}</span>
                        {c.active_at_as_of && <span style={{ color: "var(--green)" }}>in force today</span>}
                      </div>
                      <div className="text-[12px]" style={{ color: here ? "var(--text)" : "var(--text-dim)" }}>
                        {c.title}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {links.length > 0 && (
          <div>
            <div className="label mb-1.5">Links</div>
            <ul className="flex flex-col gap-1">
              {links.map((e) => {
                const outgoing = e.from_id === d.id;
                const other = byId.get(outgoing ? e.to_id : e.from_id);
                if (!other) return null;
                return (
                  <li
                    key={e.id}
                    className="rounded-lg px-2.5 py-1.5"
                    style={{ border: `1px ${e.confirmed ? "solid" : "dashed"} var(--line)`, background: "rgba(var(--ink-rgb),.02)" }}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                      <span style={{ color: "var(--violet-hi)" }}>
                        {outgoing ? EDGE_LABEL[e.type] : `${EDGE_LABEL[e.type]} ←`}
                      </span>
                      <button className="mono hover:underline" style={{ color: "var(--text)" }} onClick={() => onOpenDecision(other.ref)}>
                        {other.ref}
                      </button>
                      <span className="truncate" style={{ color: "var(--text-dim)" }}>
                        {other.title}
                      </span>
                      {!e.confirmed && (
                        <span className="chip ml-auto" style={{ height: 17, fontSize: 9.5, color: "var(--amber)" }}>
                          unconfirmed · ignored by retrieval
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-faint)" }}>
                      {e.rationale}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div>
          <div className="label mb-1.5">History</div>
          <ul className="flex flex-col gap-1 text-[11.5px]" style={{ color: "var(--text-dim)" }}>
            {versions.map((v) => (
              <li key={v.id} className="flex gap-2">
                <span className="mono" style={{ color: "var(--text-faint)" }}>
                  v{v.version}
                </span>
                <span className="min-w-0 flex-1">{v.diff_summary}</span>
                <span style={{ color: "var(--text-faint)" }}>{ago(v.created_at)}</span>
              </li>
            ))}
            <li className="flex gap-2">
              <span className="mono" style={{ color: "var(--text-faint)" }}>
                v1
              </span>
              <span className="min-w-0 flex-1">
                Created by {d.created_by}
                {d.confirmed_by && versions.length === 0 ? `, confirmed by ${d.confirmed_by}` : ""}
              </span>
              <span style={{ color: "var(--text-faint)" }}>{ago(d.created_at)}</span>
            </li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}

function Field({
  label,
  value,
  missing,
  inferred,
  emphasise = false,
}: {
  label: string;
  value: string | null;
  missing: string;
  inferred: boolean;
  emphasise?: boolean;
}) {
  return (
    <div>
      <div className="label mb-1 flex items-center gap-1.5">
        {label}
        {inferred && value && (
          <span className="chip" style={{ height: 16, fontSize: 9, color: "var(--amber)", borderColor: "rgba(var(--amber-rgb),.3)" }} title="Inferred by extraction, not stated in the source">
            inferred
          </span>
        )}
      </div>
      {value ? (
        <p className={`${emphasise ? "text-[13.5px]" : "text-[12.5px]"} leading-[1.6]`} style={{ color: "var(--text)" }}>
          {value}
        </p>
      ) : (
        <p
          className="rounded-lg px-3 py-2 text-[12px] leading-snug"
          style={{ color: "var(--amber)", background: "rgba(var(--amber-rgb),.06)", border: "1px dashed rgba(var(--amber-rgb),.3)" }}
        >
          {missing}
        </p>
      )}
    </div>
  );
}
