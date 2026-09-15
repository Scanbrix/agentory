"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { RoomApi } from "@/lib/useRoom";
import type { Peer } from "@/lib/types";
import type { ResolvedKey } from "@/lib/byok";
import type { Trace, TraceRetrieval } from "@/lib/traces";
import { CHECKS, runCheck, type CheckKind, type CheckResult } from "@/lib/selftest";
import { tone } from "@/lib/palette";
import { initials } from "@/lib/identity";
import { Icon, Modal } from "./ui";
import { RetrievalView, SectionsView } from "./TraceParts";
import { ago } from "./MemoryPane";

type Tab = "checks" | "traces" | "live";

const KIND_LABEL: Record<CheckKind, string> = {
  logic: "logic · fixture",
  live: "live · this room",
  model: "model · your key",
};

export default function Inspector({
  api,
  slug,
  connected,
  peers,
  resolved,
  presenceStats,
  initialTraceId,
  onClose,
  onOpenDecision,
}: {
  api: RoomApi;
  slug: string;
  connected: boolean;
  peers: Peer[];
  resolved: ResolvedKey | null;
  presenceStats: () => { sent: number; received: number };
  initialTraceId: string | null;
  onClose: () => void;
  onOpenDecision: (ref: string) => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTraceId ? "traces" : "checks");
  const [results, setResults] = useState<Record<string, CheckResult | "running">>({});
  const [ranAt, setRanAt] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(initialTraceId);
  const [traceFilter, setTraceFilter] = useState<"all" | "turn" | "dry_run">("all");
  const [copied, setCopied] = useState(false);

  const ctx = useMemo(
    () => ({ api, slug, connected, peerCount: peers.length, resolved }),
    [api, slug, connected, peers.length, resolved],
  );

  const runOne = useCallback(
    async (id: string) => {
      const def = CHECKS.find((c) => c.id === id);
      if (!def) return;
      setResults((r) => ({ ...r, [id]: "running" }));
      const res = await runCheck(def, ctx);
      setResults((r) => ({ ...r, [id]: res }));
    },
    [ctx],
  );

  const runAll = useCallback(async () => {
    setResults(Object.fromEntries(CHECKS.map((c) => [c.id, "running" as const])));
    // Sequential on purpose: realtime checks open channels, and running them
    // in parallel would measure contention rather than the system.
    for (const c of CHECKS) {
      const res = await runCheck(c, ctx);
      setResults((r) => ({ ...r, [c.id]: res }));
    }
    setRanAt(Date.now());
  }, [ctx]);

  const summary = useMemo(() => {
    const vals = Object.values(results).filter((v): v is CheckResult => v !== "running");
    return {
      pass: vals.filter((v) => v.status === "pass").length,
      fail: vals.filter((v) => v.status === "fail").length,
      skip: vals.filter((v) => v.status === "skip").length,
      running: Object.values(results).some((v) => v === "running"),
    };
  }, [results]);

  const copyReport = async () => {
    const lines = [
      `Agentory health check · room ${slug} · ${new Date(ranAt ?? Date.now()).toISOString()}`,
      `${summary.pass} passed · ${summary.fail} failed · ${summary.skip} skipped`,
      "",
      ...CHECKS.map((c) => {
        const r = results[c.id];
        const mark = !r || r === "running" ? "…" : r.status === "pass" ? "PASS" : r.status === "fail" ? "FAIL" : "SKIP";
        const detail = r && r !== "running" ? ` (${r.ms} ms) ${r.detail}` : "";
        return `[${mark}] ${c.title}${detail}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked; the report is on screen */
    }
  };

  const traces = api.traces.filter((t) => traceFilter === "all" || t.kind === traceFilter);
  const current = api.traces.find((t) => t.id === selected) ?? traces[0] ?? null;

  return (
    <Modal
      open
      onClose={onClose}
      width={1080}
      title="Inspector"
      subtitle="Evidence that the room, the memory layer and the model path work. Every check runs against real code or real infrastructure."
    >
      <div className="-mt-1 mb-3 flex items-center gap-1">
        {(
          [
            ["checks", "Checks", Icon.Check],
            ["traces", `Traces ${api.traces.length}`, Icon.Pulse],
            ["live", "Live", Icon.Wifi],
          ] as const
        ).map(([k, label, I]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-all"
            data-tip={k === "checks" ? "Automated evidence. Logic checks the fixture; live checks hit this deployment." : k === "traces" ? "Every dry run and agent turn leaves a trace: retrieval, prompt, timing." : "Realtime presence and database sync right now."}
            style={{
              background: tab === k ? "rgba(var(--ink-rgb),.075)" : "transparent",
              color: tab === k ? "var(--text)" : "var(--text-faint)",
              border: `1px solid ${tab === k ? "var(--line)" : "transparent"}`,
            }}
          >
            <I size={12.5} />
            {label}
          </button>
        ))}
      </div>

      {tab === "checks" && (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className="btn btn-primary" onClick={runAll} disabled={summary.running} data-tip="Runs every check. Ten pass without a key; model checks are skipped and say why.">
              {summary.running ? <span className="spinner" /> : <Icon.Play size={12.5} />}
              Run all checks
            </button>
            {ranAt && !summary.running && (
              <>
                <span className="chip" style={{ color: "var(--green)" }}>
                  {summary.pass} passed
                </span>
                {summary.fail > 0 && (
                  <span className="chip" style={{ color: "var(--red)" }}>
                    {summary.fail} failed
                  </span>
                )}
                {summary.skip > 0 && <span className="chip">{summary.skip} skipped</span>}
                <span className="text-[11px]" style={{ color: "var(--text-faint)" }}>
                  ran {ago(new Date(ranAt).toISOString())}
                </span>
                <button className="btn btn-sm ml-auto" onClick={copyReport}>
                  {copied ? <Icon.Check size={12} /> : <Icon.Copy size={12} />}
                  {copied ? "Copied" : "Copy report"}
                </button>
              </>
            )}
          </div>

          <ul className="flex flex-col gap-1.5">
            {CHECKS.map((c) => {
              const r = results[c.id];
              const state = !r ? "idle" : r === "running" ? "running" : r.status;
              const color =
                state === "pass" ? "var(--green)" : state === "fail" ? "var(--red)" : state === "skip" ? "var(--text-faint)" : "var(--text-faint)";
              return (
                <li
                  key={c.id}
                  data-check={c.id}
                  data-state={state}
                  className="flex items-start gap-3 rounded-xl px-3 py-2.5"
                  style={{
                    background: state === "fail" ? "rgba(var(--red-rgb),.06)" : "rgba(var(--ink-rgb),.022)",
                    border: `1px solid ${state === "fail" ? "rgba(var(--red-rgb),.25)" : "var(--line-soft)"}`,
                  }}
                >
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                    style={{ border: `1.5px solid ${state === "idle" ? "var(--line-strong)" : color}`, color }}
                  >
                    {state === "running" ? (
                      <span className="spinner" style={{ width: 10, height: 10 }} />
                    ) : state === "pass" ? (
                      <Icon.Check size={11} />
                    ) : state === "fail" ? (
                      <Icon.Close size={11} />
                    ) : state === "skip" ? (
                      <span style={{ fontSize: 10, lineHeight: 1 }}>–</span>
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12.5px] font-medium" style={{ color: "var(--text)" }}>
                        {c.title}
                      </span>
                      <span className="chip" style={{ height: 17, fontSize: 9.5 }}>
                        {KIND_LABEL[c.kind]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
                      {c.proves}
                    </p>
                    {r && r !== "running" && (
                      <p className="a-rise mt-1 text-[11.5px] leading-snug" style={{ color: state === "fail" ? "var(--red)" : "var(--text-dim)" }}>
                        {r.detail}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {r && r !== "running" && (
                      <span className="mono tabular-nums" style={{ color: "var(--text-faint)", fontSize: 10.5 }}>
                        {r.ms} ms
                      </span>
                    )}
                    <button className="btn btn-sm btn-ghost" onClick={() => runOne(c.id)} disabled={r === "running"} title="Run this check">
                      <Icon.Refresh size={11.5} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {tab === "traces" && (
        <div className="grid min-h-[480px] grid-cols-[320px_1fr] gap-3">
          <div className="flex min-h-0 flex-col">
            <div className="mb-2 flex gap-1">
              {(["all", "turn", "dry_run"] as const).map((f) => (
                <button
                  key={f}
                  className="chip transition-colors"
                  style={traceFilter === f ? { color: "var(--text)", borderColor: "var(--line-strong)", background: "rgba(var(--ink-rgb),.07)" } : undefined}
                  onClick={() => setTraceFilter(f)}
                >
                  {f === "all" ? "All" : f === "turn" ? "Agent turns" : "Dry runs"}
                </button>
              ))}
            </div>
            {traces.length === 0 ? (
              <p className="rounded-xl px-3 py-6 text-center text-[12px] leading-snug" style={{ color: "var(--text-faint)", border: "1px dashed var(--line)" }}>
                No traces yet. Ask an agent something, or use Dry run in any group to record what would be sent.
              </p>
            ) : (
              <ul className="scroll flex max-h-[560px] flex-col gap-1 pr-1">
                {traces.map((t) => (
                  <TraceRow key={t.id} t={t} active={current?.id === t.id} onClick={() => setSelected(t.id)} />
                ))}
              </ul>
            )}
          </div>

          <div className="scroll max-h-[600px] min-w-0 rounded-xl p-3.5" style={{ background: "rgba(var(--ink-rgb),.035)", border: "1px solid var(--line-soft)" }}>
            {current ? <TraceDetail t={current} onOpenDecision={onOpenDecision} /> : null}
          </div>
        </div>
      )}

      {tab === "live" && (
        <LiveTab api={api} slug={slug} connected={connected} peers={peers} presenceStats={presenceStats} />
      )}
    </Modal>
  );
}

function TraceRow({ t, active, onClick }: { t: Trace; active: boolean; onClick: () => void }) {
  const r = t.retrieval as TraceRetrieval;
  const statusColor = t.status === "ok" ? "var(--green)" : t.status === "error" ? "var(--red)" : "var(--amber)";
  return (
    <li>
      <button
        onClick={onClick}
        className="w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.045)]"
        style={{
          background: active ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.02)",
          border: `1px solid ${active ? "rgba(var(--accent-rgb),.4)" : "var(--line-soft)"}`,
        }}
      >
        <div className="flex items-center gap-1.5">
          <span className="dot" style={{ background: statusColor }} />
          <span className="chip" style={{ height: 16, fontSize: 9 }}>
            {t.kind === "dry_run" ? "dry run" : "turn"}
          </span>
          <span className="truncate text-[11px]" style={{ color: "var(--text-dim)" }}>
            {t.agent_name ?? "agent"} · {t.actor}
          </span>
          <span className="ml-auto shrink-0 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
            {ago(t.created_at)}
          </span>
        </div>
        <div className="mt-1 truncate text-[12px]" style={{ color: "var(--text)" }}>
          {t.query ?? "—"}
        </div>
        <div className="mt-1 flex gap-2 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
          <span>{r?.included?.length ?? 0} sent</span>
          <span>{r?.filtered?.length ?? 0} held</span>
          {t.ttft_ms !== null && <span>TTFT {t.ttft_ms} ms</span>}
          {t.status === "running" && <span style={{ color: "var(--amber)" }}>running…</span>}
        </div>
      </button>
    </li>
  );
}

function TraceDetail({ t, onOpenDecision }: { t: Trace; onOpenDecision: (ref: string) => void }) {
  const r = t.retrieval as TraceRetrieval;
  const metrics: [string, string][] = [
    ["Status", t.status],
    ["Kind", t.kind === "dry_run" ? "dry run (no model call)" : "agent turn"],
    ["Model", t.model ?? "—"],
    ["Endpoint", t.provider_host ?? "—"],
    ["Time to first token", t.ttft_ms !== null ? `${t.ttft_ms} ms` : "—"],
    ["Duration", t.duration_ms !== null ? `${t.duration_ms} ms` : t.status === "running" ? "running…" : "—"],
    ["Prompt size", t.approx_tokens !== null ? `~${t.approx_tokens} tokens · ${t.system_chars} chars` : "—"],
    ["Reply", t.output_chars !== null ? `${t.output_chars} chars` : "—"],
    ["Inherited from branch", `${t.inherited_count} messages`],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="label mb-1">Question</div>
        <p className="text-[13.5px] leading-snug" style={{ color: "var(--text)" }}>
          {t.query}
        </p>
        <p className="mt-1 text-[11px]" style={{ color: "var(--text-faint)" }}>
          {t.actor} → {t.agent_name ?? "agent"} · {new Date(t.created_at).toLocaleString()}
        </p>
      </div>

      {t.error && (
        <div className="rounded-lg px-3 py-2.5" style={{ background: "rgba(var(--red-rgb),.1)", border: "1px solid rgba(var(--red-rgb),.28)" }}>
          <div className="text-[12px] font-medium" style={{ color: "var(--red)" }}>
            Failed
          </div>
          <div className="mt-0.5 text-[11.5px]" style={{ color: "var(--text-dim)" }}>
            {t.error}
          </div>
        </div>
      )}

      <dl className="grid grid-cols-3 gap-2">
        {metrics.map(([k, v]) => (
          <div key={k} className="rounded-lg px-2.5 py-2" style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line-soft)" }}>
            <dt className="label" style={{ fontSize: 9 }}>
              {k}
            </dt>
            <dd className="mt-0.5 truncate text-[12px]" style={{ color: "var(--text)" }} title={v}>
              {v}
            </dd>
          </div>
        ))}
      </dl>

      {r?.included && (
        <div>
          <div className="label mb-2">Retrieval</div>
          <RetrievalView retrieval={r} onOpenDecision={onOpenDecision} />
        </div>
      )}

      {t.sections?.length > 0 && <SectionsView sections={t.sections} />}
    </div>
  );
}

function LiveTab({
  api,
  slug,
  connected,
  peers,
  presenceStats,
}: {
  api: RoomApi;
  slug: string;
  connected: boolean;
  peers: Peer[];
  presenceStats: () => { sent: number; received: number };
}) {
  const [stats, setStats] = useState(presenceStats);
  const [confirmReset, setConfirmReset] = useState(false);
  const [, force] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      setStats(presenceStats());
      force((n) => n + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [presenceStats]);

  const replaced = new Set(api.edges.filter((e) => e.confirmed && e.type === "supersedes").map((e) => e.to_id));
  const tiles: [string, string, string?][] = [
    ["Presence", connected ? "joined" : "not joined", connected ? "var(--green)" : "var(--red)"],
    ["Database changes", api.dbChannelState.toLowerCase(), api.dbChannelState === "SUBSCRIBED" ? "var(--green)" : "var(--amber)"],
    ["Last change event", api.lastEventAt ? ago(new Date(api.lastEventAt).toISOString()) : "none yet"],
    ["Positions sent / received", `${stats.sent} / ${stats.received}`],
    ["Decisions", `${api.decisions.filter((d) => d.status === "confirmed").length} confirmed · ${api.decisions.filter((d) => d.status === "candidate").length} in review · ${replaced.size} replaced`],
    ["Links", `${api.edges.filter((e) => e.confirmed).length} confirmed · ${api.edges.filter((e) => !e.confirmed).length} proposed`],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        {tiles.map(([k, v, c]) => (
          <div key={k} className="rounded-xl px-3 py-2.5" style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line-soft)" }}>
            <div className="label" style={{ fontSize: 9.5 }}>
              {k}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[13px]" style={{ color: "var(--text)" }}>
              {c && <span className="dot" style={{ background: c }} />}
              {v}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="label mb-1.5">In the room · {peers.length}</div>
          <ul className="flex flex-col gap-1">
            {peers.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5" style={{ background: "rgba(var(--ink-rgb),.02)", border: "1px solid var(--line-soft)" }}>
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full text-[8.5px] font-semibold"
                  style={{ background: tone(p.accent).base, color: "var(--on-accent)" }}
                >
                  {initials(p.name)}
                </span>
                <span className="text-[12px]" style={{ color: "var(--text)" }}>
                  {p.name}
                </span>
                <span className="ml-auto truncate text-[11px]" style={{ color: "var(--text-faint)" }}>
                  {p.activeThreadTitle ? `reading "${p.activeThreadTitle}"` : "walking around"}
                  {p.typing ? " · agent answering" : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="label mb-1.5">Change events received since load</div>
          {Object.keys(api.events).length === 0 ? (
            <p className="text-[11.5px]" style={{ color: "var(--text-faint)" }}>
              None yet. Edit something in another browser, or run the checks.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {Object.entries(api.events)
                .sort((a, b) => b[1] - a[1])
                .map(([table, n]) => (
                  <li key={table} className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px]" style={{ background: "rgba(var(--ink-rgb),.02)", border: "1px solid var(--line-soft)" }}>
                    <span className="mono" style={{ color: "var(--text-dim)" }}>
                      {table}
                    </span>
                    <span className="mono tabular-nums" style={{ color: "var(--text)" }}>
                      {n}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: "var(--line)" }}>
        <span className="mono text-[11px]" style={{ color: "var(--text-faint)" }}>
          room {slug} · {api.room?.id}
        </span>
        {api.isDemo && (
          <div className="ml-auto flex items-center gap-2">
            {confirmReset ? (
              <>
                <span className="text-[11.5px]" style={{ color: "var(--amber)" }}>
                  Deletes every thread, trace and change in this room, then reseeds.
                </span>
                <button className="btn btn-sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
                  <button
                    className="btn btn-sm"
                    data-reset-demo
                    style={{ color: "var(--red)", borderColor: "rgba(var(--red-rgb),.4)" }}
                  onClick={() => {
                    setConfirmReset(false);
                    void api.resetDemo();
                  }}
                >
                  Reset demo
                </button>
              </>
            ) : (
              <button className="btn btn-sm" data-reset-demo-start onClick={() => setConfirmReset(true)}>
                <Icon.Refresh size={12} />
                Reset demo data
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
