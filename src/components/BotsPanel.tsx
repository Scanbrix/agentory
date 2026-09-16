"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentGroup } from "@/lib/types";
import type { BotsApi } from "@/lib/useBots";
import { draftRow } from "@/lib/useBots";
import type { Bot, BotDraft, BotRun, BotStep } from "@/lib/bots/types";
import { isOpen } from "@/lib/bots/types";
import { toolLabel } from "@/lib/bots/catalog";
import { describeSchedule } from "@/lib/bots/schedule";
import type { ByokWireKey } from "@/lib/wire";
import type { Identity } from "@/lib/identity";
import { glowAt, tone } from "@/lib/palette";
import BotModal from "./BotModal";
import { ago } from "./MemoryPane";
import { Empty, Icon } from "./ui";

export default function BotsPanel({
  api,
  groups,
  me,
  wireKey,
  httpEnabled,
  sandboxEnabled,
  initialBotId,
  createNonce,
  onClose,
  onOpenByok,
}: {
  api: BotsApi;
  groups: AgentGroup[];
  me: Identity;
  wireKey: ByokWireKey | null;
  httpEnabled: boolean;
  sandboxEnabled: boolean;
  initialBotId: string | null;
  createNonce?: number;
  onClose: () => void;
  onOpenByok: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(initialBotId);
  const [modal, setModal] = useState<{ open: boolean; editing: Bot | null }>({ open: false, editing: null });

  useEffect(() => {
    if (createNonce) setModal({ open: true, editing: null });
  }, [createNonce]);

  const selected = api.bots.find((b) => b.id === selectedId) ?? null;

  const save = useCallback(
    async (draft: BotDraft) => {
      if (modal.editing) await api.updateBot(modal.editing.id, draftRow(draft) as Partial<Bot>);
      else {
        const bot = await api.createBot(draft, me.name);
        if (bot) setSelectedId(bot.id);
      }
    },
    [api, modal.editing, me.name],
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-start gap-2.5 px-3.5 pb-2.5 pt-3.5">
        {selected ? (
          <button className="btn btn-icon btn-ghost" onClick={() => setSelectedId(null)} aria-label="All bots" data-tip="Back to all bots">
            <Icon.Chevron size={14} className="rotate-180" />
          </button>
        ) : (
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
            style={{ background: "var(--violet-dim)", border: "1px solid rgba(var(--accent-rgb),.3)", color: "var(--violet)" }}
          >
            <Icon.Play size={14} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="h-title truncate">
            {selected ? `${selected.avatar} ${selected.name}` : "Bots"}
          </h2>
          <p className="h-sub mt-0.5 line-clamp-1" style={{ fontSize: 12 }}>
            {selected
              ? selected.blurb || `${selected.tools.length} tool${selected.tools.length === 1 ? "" : "s"}`
              : "Agents that take a task, use tools, and stop for you on anything guarded."}
          </p>
        </div>
        {selected && (
          <button
            className="btn btn-icon btn-ghost"
            onClick={() => setModal({ open: true, editing: selected })}
            aria-label="Edit bot"
            data-tip="Tools, instructions, routine"
          >
            <Icon.Users size={14} />
          </button>
        )}
        <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close panel" data-tip="Close this panel">
          <Icon.Close size={14} />
        </button>
      </header>

      {api.error && (
        <p className="mx-3.5 mb-2 rounded-lg px-2.5 py-2 text-[11.5px] leading-snug" style={{ background: "rgba(var(--amber-rgb),.1)", color: "var(--text-dim)" }}>
          {api.error.includes("gather_bots")
            ? "The bots tables are missing. Apply supabase/migrations/0004_bots.sql."
            : api.error}
        </p>
      )}

      {selected ? (
        <BotDetail api={api} bot={selected} me={me} wireKey={wireKey} onOpenByok={onOpenByok} />
      ) : (
        <Roster api={api} onOpen={setSelectedId} onNew={() => setModal({ open: true, editing: null })} />
      )}

      {modal.open && (
        <BotModal
          key={modal.editing?.id ?? "new-bot"}
          open
          existing={modal.editing}
          groups={groups}
          httpEnabled={httpEnabled}
          sandboxEnabled={sandboxEnabled}
          onClose={() => setModal({ open: false, editing: null })}
          onSave={save}
          onDelete={
            modal.editing
              ? () => {
                  void api.removeBot(modal.editing!.id);
                  setSelectedId(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

/* ── Roster ───────────────────────────────────────────────────────────── */

function Roster({ api, onOpen, onNew }: { api: BotsApi; onOpen: (id: string) => void; onNew: () => void }) {
  return (
    <div className="scroll min-h-0 flex-1 px-3 pb-3">
      {api.pending.length > 0 && (
        <div
          className="a-rise mb-2 rounded-lg px-3 py-2"
          style={{ background: "rgba(var(--amber-rgb),.1)", border: "1px solid rgba(var(--amber-rgb),.3)" }}
        >
          <div className="flex items-center gap-1.5">
            <Icon.Lock size={11.5} />
            <span className="text-[11.5px] font-medium" style={{ color: "var(--text)" }}>
              {api.pending.length} call{api.pending.length === 1 ? "" : "s"} waiting on a person
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {api.pending.map((p) => (
              <button key={p.step.id} className="chip" onClick={() => onOpen(p.bot.id)}>
                {p.bot.avatar} {p.bot.name} · {toolLabel(p.step.tool ?? "")}
              </button>
            ))}
          </div>
        </div>
      )}

      {api.bots.length === 0 ? (
        <Empty
          icon={<Icon.Play size={17} />}
          title="No bots yet"
          body="A bot takes a task rather than a conversation: it reads memory, uses tools, and waits for you before it changes anything."
          action={
            <button className="btn btn-primary btn-sm" onClick={onNew}>
              <Icon.Plus size={12.5} />
              New bot
            </button>
          }
        />
      ) : (
        <>
          <ul className="flex flex-col gap-1.5 pt-1">
            {api.bots.map((b) => {
              const runs = api.runsFor(b.id);
              const live = runs.find(isOpen);
              const last = runs[0];
              const tn = tone(b.accent);
              return (
                <li key={b.id}>
                  <button
                    className="w-full rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.04)]"
                    style={{ border: "1px solid var(--line-soft)", background: "rgba(var(--ink-rgb),.02)" }}
                    onClick={() => onOpen(b.id)}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[15px]"
                        style={{ background: glowAt(b.accent, 0.16), border: `1px solid ${glowAt(b.accent, 0.45)}` }}
                      >
                        {b.avatar}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium" style={{ color: "var(--text)" }}>
                            {b.name}
                          </span>
                          {!b.enabled && <span className="chip">paused</span>}
                          {live && (
                            <span className="chip" style={{ color: tn.ink, borderColor: glowAt(b.accent, 0.5) }}>
                              {live.status === "awaiting_approval" ? "needs you" : "running"}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[11.5px]" style={{ color: "var(--text-faint)" }}>
                          {b.blurb || `${b.tools.length} tool${b.tools.length === 1 ? "" : "s"}`}
                        </p>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                      {b.schedule && <span className="chip">{describeSchedule(b.schedule)}</span>}
                      <span className="chip">{b.autonomy === "ask" ? "asks first" : "unattended"}</span>
                      {last && <span>last run {ago(last.started_at)}</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          <button className="btn btn-sm mt-2 w-full" onClick={onNew}>
            <Icon.Plus size={12.5} />
            New bot
          </button>
        </>
      )}
    </div>
  );
}

/* ── One bot ──────────────────────────────────────────────────────────── */

function BotDetail({
  api,
  bot,
  me,
  wireKey,
  onOpenByok,
}: {
  api: BotsApi;
  bot: Bot;
  me: Identity;
  wireKey: ByokWireKey | null;
  onOpenByok: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [triggersOpen, setTriggersOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const runs = useMemo(() => api.runsFor(bot.id).slice().reverse(), [api, bot.id]);
  const busy = api.busy.has(bot.id);
  const waiting = runs.find((r) => r.status === "awaiting_approval") ?? null;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [runs.length, api.runs, bot.id]);

  const start = async () => {
    const task = draft.trim();
    if (!task || busy) return;
    if (!wireKey) {
      onOpenByok();
      return;
    }
    setDraft("");
    setNote(null);
    const res = await api.startRun(bot, task, me.name, wireKey);
    if (res.error) setNote(res.error);
  };

  const decide = async (run: BotRun, step: BotStep, approve: boolean) => {
    if (!wireKey) {
      onOpenByok();
      return;
    }
    setNote(null);
    const res = await api.decide(run, step, approve, me.name, wireKey);
    if (res.error) setNote(res.error);
  };

  return (
    <>
      <div ref={scrollRef} className="scroll min-h-0 flex-1 px-3.5 pb-2">
        <TriggersStrip api={api} bot={bot} open={triggersOpen} onToggle={() => setTriggersOpen((v) => !v)} />

        {runs.length === 0 ? (
          <Empty
            icon={<Icon.Send size={17} />}
            title={`${bot.name} has not run yet`}
            body="Give it a task below. Every step it takes is written down as it happens, for everyone in the room."
          />
        ) : (
          <ul className="flex flex-col gap-4 pt-1">
            {runs.map((run) => (
              <RunBlock key={run.id} run={run} bot={bot} steps={api.stepsFor(run.id)} onDecide={decide} busy={busy} />
            ))}
          </ul>
        )}
      </div>

      <div className="shrink-0 border-t px-3 py-2.5" style={{ borderColor: "var(--line)" }}>
        {note && (
          <p className="mb-1.5 text-[11px] leading-snug" style={{ color: "var(--amber)" }}>
            {note}
          </p>
        )}
        {waiting && (
          <p className="mb-1.5 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
            This run is paused on a guarded call. Approve or deny it above before starting another task.
          </p>
        )}
        <div className="rounded-xl px-2.5 py-2" style={{ background: "rgba(var(--ink-rgb),.035)", border: "1px solid var(--line)" }}>
          <textarea
            className="w-full resize-none bg-transparent text-[13px] leading-[1.55] outline-none"
            style={{ color: "var(--text)", minHeight: 38, maxHeight: 130 }}
            rows={2}
            placeholder={`Give ${bot.name} a task…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void start();
              }
            }}
          />
          <div className="mt-1 flex items-center gap-1.5">
            <span className="chip">{bot.tools.length} tools</span>
            <span className="chip">{bot.autonomy === "ask" ? "asks first" : "unattended"}</span>
            <button
              className="btn btn-sm btn-ghost ml-auto"
              onClick={() => void api.updateBot(bot.id, { enabled: !bot.enabled })}
              data-tip="A paused bot ignores its routine, its webhook and the run button."
            >
              {bot.enabled ? "Pause" : "Resume"}
            </button>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => void start()}
              disabled={!draft.trim() || busy || !bot.enabled || Boolean(waiting)}
              data-tip="Start a run. Steps appear as they happen."
            >
              {busy ? <span className="spinner" /> : <Icon.Play size={12} />}
              Run
            </button>
          </div>
        </div>
        {!wireKey && (
          <p className="mt-1.5 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
            Runs need a model.{" "}
            <button className="underline-offset-2 hover:underline" style={{ color: "var(--amber)" }} onClick={onOpenByok}>
              Add a key
            </button>
            {" — routines and webhooks need one on the server (DEMO_KIRA_KEY)."}
          </p>
        )}
      </div>
    </>
  );
}

/* ── Triggers ─────────────────────────────────────────────────────────── */

function TriggersStrip({ api, bot, open, onToggle }: { api: BotsApi; bot: Bot; open: boolean; onToggle: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/api/bots/${bot.id}/webhook`;
  const reading = describeSchedule(bot.schedule);

  return (
    <div className="mb-3 mt-1 rounded-xl" style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line-soft)" }}>
      <button className="flex w-full items-center gap-2 px-3 py-2 text-left" onClick={onToggle}>
        <Icon.Link size={12.5} />
        <span className="text-[11.5px] font-medium" style={{ color: "var(--text)" }}>
          Triggers
        </span>
        <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
          {reading ? `routine ${reading}` : "no routine"} · webhook
        </span>
        <Icon.Chevron size={12} className={`ml-auto transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="border-t px-3 py-2.5" style={{ borderColor: "var(--line-soft)" }}>
          <div className="label mb-1">Routine</div>
          <p className="text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
            {reading ? (
              <>
                Fires {reading}
                {bot.next_run_at ? `, next at ${new Date(bot.next_run_at).toUTCString().slice(5, 22)} UTC` : ""}.{" "}
                {bot.schedule_task ? `Task: “${bot.schedule_task}”` : "No standing task set — edit the bot to add one."}
              </>
            ) : (
              "No routine. Add one when editing the bot."
            )}
          </p>
          <p className="mt-1 text-[10.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
            Routines are fired by a scheduler calling /api/bots/cron, and need a server-side key.
          </p>

          <div className="label mb-1 mt-3">Webhook</div>
          <code className="mono block truncate rounded px-2 py-1.5" style={{ fontSize: 10.5, background: "rgba(var(--ink-rgb),.05)", color: "var(--text-dim)" }}>
            POST {url}
          </code>
          <div className="mt-1.5 flex gap-1.5">
            <button
              className="btn btn-sm btn-ghost"
              onClick={async () => {
                const snippet = `curl -X POST ${url} \\\n  -H 'Authorization: Bearer ${bot.webhook_token}' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"task":"${(bot.schedule_task ?? "Do your standing job").replace(/"/g, '\\"')}"}'`;
                try {
                  await navigator.clipboard.writeText(snippet);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                } catch {
                  window.prompt("Copy this curl command", snippet);
                }
              }}
            >
              {copied ? <Icon.Check size={12} /> : <Icon.Copy size={12} />}
              {copied ? "Copied" : "Copy curl"}
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => void api.rotateToken(bot.id)} data-tip="Invalidates the old token immediately">
              <Icon.Refresh size={12} />
              Rotate token
            </button>
          </div>
          <p className="mt-1.5 text-[10.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
            Anyone with this token can spend model credit as {bot.name}. The token is shown here because this demo has no
            accounts — see the README&apos;s security notes.
          </p>
        </div>
      )}
    </div>
  );
}

/* ── One run ──────────────────────────────────────────────────────────── */

function RunBlock({
  run,
  bot,
  steps,
  onDecide,
  busy,
}: {
  run: BotRun;
  bot: Bot;
  steps: BotStep[];
  onDecide: (run: BotRun, step: BotStep, approve: boolean) => void;
  busy: boolean;
}) {
  const answer = run.output ?? null;
  const visible = steps.filter((s) => s.kind !== "answer");

  return (
    <li className="a-rise">
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-medium" style={{ color: "var(--text-dim)" }}>
          {run.actor}
        </span>
        <span className="chip">{run.trigger}</span>
        <span className="ml-auto text-[10.5px]" style={{ color: "var(--text-faint)" }}>
          {ago(run.started_at)}
        </span>
      </div>
      <p className="mt-1 text-[13px] leading-[1.55]" style={{ color: "var(--text)" }}>
        {run.task}
      </p>

      <ol className="mt-2 flex flex-col gap-1 border-l pl-3" style={{ borderColor: "var(--line)" }}>
        {visible.map((s) => (
          <StepRow key={s.id} step={s} run={run} bot={bot} onDecide={onDecide} busy={busy} />
        ))}
        {run.status === "running" && (
          <li className="flex items-center gap-2 py-0.5">
            <span className="spinner" />
            <span className="text-[11.5px]" style={{ color: "var(--text-faint)" }}>
              working…
            </span>
          </li>
        )}
      </ol>

      {answer && (
        <div
          className="mt-2 rounded-xl px-3 py-2.5"
          style={{ background: glowAt(bot.accent, 0.1), border: `1px solid ${glowAt(bot.accent, 0.3)}` }}
        >
          <div className="mb-1 flex items-center gap-1.5">
            <span className="text-[11px] font-medium" style={{ color: tone(bot.accent).ink }}>
              {bot.avatar} {bot.name}
            </span>
            {run.model && (
              <span className="mono" style={{ fontSize: 10, color: "var(--text-faint)" }}>
                {run.model}
              </span>
            )}
          </div>
          <p className="whitespace-pre-wrap text-[13px] leading-[1.6]" style={{ color: "var(--text)" }}>
            {answer}
          </p>
        </div>
      )}

      {run.error && (
        <p className="mt-2 rounded-lg px-2.5 py-2 text-[11.5px] leading-snug" style={{ background: "rgba(var(--red-rgb),.08)", color: "var(--text-dim)" }}>
          {run.error}
        </p>
      )}
    </li>
  );
}

function StepRow({
  step,
  run,
  bot,
  onDecide,
  busy,
}: {
  step: BotStep;
  run: BotRun;
  bot: Bot;
  onDecide: (run: BotRun, step: BotStep, approve: boolean) => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);

  if (step.kind === "approval_request") {
    const decided = step.status !== "pending";
    return (
      <li
        className="my-1 rounded-xl px-3 py-2.5"
        style={{
          background: decided ? "rgba(var(--ink-rgb),.03)" : "rgba(var(--amber-rgb),.1)",
          border: `1px solid ${decided ? "var(--line)" : "rgba(var(--amber-rgb),.35)"}`,
        }}
      >
        <div className="flex items-center gap-1.5">
          <Icon.Lock size={12} />
          <span className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
            {bot.name} wants to {toolLabel(step.tool ?? "").toLowerCase()}
          </span>
        </div>
        <pre
          className="mono mt-1.5 overflow-x-auto whitespace-pre-wrap rounded px-2 py-1.5"
          style={{ fontSize: 10.5, background: "rgba(var(--ink-rgb),.05)", color: "var(--text-dim)" }}
        >
          {JSON.stringify(step.input ?? {}, null, 2)}
        </pre>
        {decided ? (
          <p className="mt-1.5 text-[11px]" style={{ color: "var(--text-faint)" }}>
            {step.status === "approved" ? "Approved" : "Denied"}
            {step.decided_by ? ` by ${step.decided_by}` : ""}.
          </p>
        ) : (
          <div className="mt-2 flex gap-1.5">
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => onDecide(run, step, true)}>
              <Icon.Check size={12} />
              Approve
            </button>
            <button className="btn btn-sm" disabled={busy} onClick={() => onDecide(run, step, false)}>
              Deny
            </button>
            <span className="ml-auto self-center text-[10.5px]" style={{ color: "var(--text-faint)" }}>
              nothing has happened yet
            </span>
          </div>
        )}
      </li>
    );
  }

  if (step.kind === "plan") {
    return (
      <li className="py-0.5">
        <p className="text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
          {step.body}
        </p>
      </li>
    );
  }

  if (step.kind === "error") {
    return (
      <li className="py-0.5">
        <p className="text-[11.5px] leading-snug" style={{ color: "var(--red)" }}>
          {step.body}
        </p>
      </li>
    );
  }

  if (step.kind === "approval_decision") {
    return (
      <li className="py-0.5">
        <p className="text-[11px]" style={{ color: "var(--text-faint)" }}>
          {step.body}
        </p>
      </li>
    );
  }

  // tool_call / tool_result — one clickable line that opens the payload.
  const isResult = step.kind === "tool_result";
  const failed = isResult && step.output !== null && typeof step.output === "object" && "error" in step.output;
  return (
    <li>
      <button className="flex w-full items-center gap-1.5 py-0.5 text-left" onClick={() => setOpen((v) => !v)}>
        <span style={{ color: failed ? "var(--red)" : "var(--text-faint)" }}>
          {isResult ? <Icon.Check size={11} /> : <Icon.Chevron size={11} />}
        </span>
        <span className="mono truncate" style={{ fontSize: 11, color: failed ? "var(--red)" : "var(--text-dim)" }}>
          {toolLabel(step.tool ?? "")}
          {isResult && step.duration_ms !== null ? ` · ${step.duration_ms}ms` : ""}
        </span>
      </button>
      {open && (
        <pre
          className="mono mb-1 max-h-48 overflow-auto whitespace-pre-wrap rounded px-2 py-1.5"
          style={{ fontSize: 10, background: "rgba(var(--ink-rgb),.05)", color: "var(--text-dim)" }}
        >
          {JSON.stringify(isResult ? step.output : step.input, null, 2)}
        </pre>
      )}
    </li>
  );
}
