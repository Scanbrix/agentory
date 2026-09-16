"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import { nextRunAt } from "./bots/schedule";
import type { Bot, BotDraft, BotRun, BotStep } from "./bots/types";
import type { ByokWireKey, BotApproveRequest, BotRunRequest, BotRunResponse } from "./wire";

/**
 * Bots, their runs and every step of those runs, live.
 *
 * A run is watched over Realtime rather than over the request that started it:
 * the steps are rows, so a teammate who did not press the button — or who
 * opened the room halfway through — sees exactly the same thing.
 */
export interface BotsApi {
  ready: boolean;
  error: string | null;
  bots: Bot[];
  runs: BotRun[];
  runsFor: (botId: string) => BotRun[];
  stepsFor: (runId: string) => BotStep[];
  /** Guarded calls anywhere in the room that are still waiting on a person. */
  pending: { step: BotStep; run: BotRun; bot: Bot }[];
  busy: Set<string>;
  createBot: (draft: BotDraft, by: string) => Promise<Bot | null>;
  updateBot: (id: string, patch: Partial<Bot>) => Promise<void>;
  removeBot: (id: string) => Promise<void>;
  rotateToken: (id: string) => Promise<string | null>;
  startRun: (bot: Bot, task: string, actor: string, key: ByokWireKey | null) => Promise<BotRunResponse>;
  decide: (
    run: BotRun,
    step: BotStep,
    approve: boolean,
    by: string,
    key: ByokWireKey | null,
  ) => Promise<BotRunResponse>;
}

const RUN_LIMIT = 40;
const STEP_LIMIT = 600;

export function useBots(roomId: string | null): BotsApi {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bots, setBots] = useState<Bot[]>([]);
  const [runs, setRuns] = useState<BotRun[]>([]);
  const [steps, setSteps] = useState<BotStep[]>([]);
  /** Runs this browser started and is still awaiting a response for. */
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const chanRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    const sb = getSupabase();

    (async () => {
      const filter = `room_id=eq.${roomId}`;
      const channel = sb
        .channel(`room-bots-${roomId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "gather_bots", filter }, (p) =>
          apply(setBots, p, byCreated),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "gather_bot_runs", filter }, (p) =>
          apply(setRuns, p, byStarted),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "gather_bot_steps", filter }, (p) =>
          apply(setSteps, p, byIdx),
        );
      chanRef.current = channel;
      channel.subscribe();

      const [b, r, s] = await Promise.all([
        sb.from("gather_bots").select("*").eq("room_id", roomId).order("created_at"),
        sb.from("gather_bot_runs").select("*").eq("room_id", roomId).order("started_at", { ascending: false }).limit(RUN_LIMIT),
        sb.from("gather_bot_steps").select("*").eq("room_id", roomId).order("created_at", { ascending: false }).limit(STEP_LIMIT),
      ]);
      if (cancelled) return;
      const failed = [b, r, s].find((x) => x.error);
      if (failed?.error) {
        // A room that predates the bots migration should still open.
        setError(failed.error.message);
        setReady(true);
        return;
      }
      setBots((b.data ?? []) as Bot[]);
      setRuns(((r.data ?? []) as BotRun[]).slice().sort(byStarted));
      setSteps(((s.data ?? []) as BotStep[]).slice().sort(byIdx));
      setReady(true);
    })();

    return () => {
      cancelled = true;
      if (chanRef.current) {
        getSupabase().removeChannel(chanRef.current);
        chanRef.current = null;
      }
    };
  }, [roomId]);

  const runsByBot = useMemo(() => {
    const m = new Map<string, BotRun[]>();
    for (const r of runs) {
      const list = m.get(r.bot_id) ?? [];
      list.push(r);
      m.set(r.bot_id, list);
    }
    return m;
  }, [runs]);

  const stepsByRun = useMemo(() => {
    const m = new Map<string, BotStep[]>();
    for (const s of steps) {
      const list = m.get(s.run_id) ?? [];
      list.push(s);
      m.set(s.run_id, list);
    }
    return m;
  }, [steps]);

  const runsFor = useCallback((botId: string) => runsByBot.get(botId) ?? [], [runsByBot]);
  const stepsFor = useCallback((runId: string) => stepsByRun.get(runId) ?? [], [stepsByRun]);

  const pending = useMemo(() => {
    const botById = new Map(bots.map((b) => [b.id, b]));
    const runById = new Map(runs.map((r) => [r.id, r]));
    const out: { step: BotStep; run: BotRun; bot: Bot }[] = [];
    for (const s of steps) {
      if (s.kind !== "approval_request" || s.status !== "pending") continue;
      const run = runById.get(s.run_id);
      const bot = run ? botById.get(run.bot_id) : undefined;
      if (run && bot && run.status === "awaiting_approval") out.push({ step: s, run, bot });
    }
    return out;
  }, [steps, runs, bots]);

  /* ── Writes ─────────────────────────────────────────────────────────── */

  const createBot = useCallback(
    async (draft: BotDraft, by: string) => {
      if (!roomId) return null;
      const { data, error: err } = await getSupabase()
        .from("gather_bots")
        .insert({
          room_id: roomId,
          ...draftRow(draft),
          webhook_token: freshToken(),
          created_by: by,
        })
        .select()
        .single();
      if (err || !data) {
        setError(err?.message ?? "Could not create the bot.");
        return null;
      }
      upsert(setBots, data as Bot, byCreated);
      return data as Bot;
    },
    [roomId],
  );

  const updateBot = useCallback(async (id: string, patch: Partial<Bot>) => {
    const row = { ...patch, updated_at: new Date().toISOString() };
    setBots((prev) => prev.map((b) => (b.id === id ? { ...b, ...row } : b)));
    const { error: err } = await getSupabase().from("gather_bots").update(row).eq("id", id);
    if (err) setError(err.message);
  }, []);

  const removeBot = useCallback(async (id: string) => {
    setBots((prev) => prev.filter((b) => b.id !== id));
    await getSupabase().from("gather_bots").delete().eq("id", id);
  }, []);

  const rotateToken = useCallback(
    async (id: string) => {
      const token = freshToken();
      await updateBot(id, { webhook_token: token });
      return token;
    },
    [updateBot],
  );

  const startRun = useCallback(
    async (bot: Bot, task: string, actor: string, key: ByokWireKey | null): Promise<BotRunResponse> => {
      setBusy((prev) => new Set(prev).add(bot.id));
      const payload: BotRunRequest = { botId: bot.id, task, actor, key };
      try {
        const res = await fetch("/api/bots/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = (await res.json().catch(() => null)) as Partial<BotRunResponse> & { error?: string };
        return {
          runId: json?.runId ?? "",
          status: json?.status ?? (res.ok ? "ok" : "error"),
          output: json?.output ?? null,
          error: json?.error ?? (res.ok ? null : `Run failed (${res.status}).`),
        };
      } catch (e) {
        return { runId: "", status: "error", output: null, error: readable(e) };
      } finally {
        setBusy((prev) => {
          const next = new Set(prev);
          next.delete(bot.id);
          return next;
        });
      }
    },
    [],
  );

  const decide = useCallback(
    async (run: BotRun, step: BotStep, approve: boolean, by: string, key: ByokWireKey | null) => {
      setBusy((prev) => new Set(prev).add(run.bot_id));
      const payload: BotApproveRequest = { runId: run.id, stepId: step.id, approve, by, key };
      try {
        const res = await fetch("/api/bots/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = (await res.json().catch(() => null)) as Partial<BotRunResponse> & { error?: string };
        return {
          runId: json?.runId ?? run.id,
          status: json?.status ?? (res.ok ? "ok" : "error"),
          output: json?.output ?? null,
          error: json?.error ?? (res.ok ? null : `Could not continue the run (${res.status}).`),
        };
      } catch (e) {
        return { runId: run.id, status: "error", output: null, error: readable(e) };
      } finally {
        setBusy((prev) => {
          const next = new Set(prev);
          next.delete(run.bot_id);
          return next;
        });
      }
    },
    [],
  );

  return {
    ready,
    error,
    bots,
    runs,
    runsFor,
    stepsFor,
    pending,
    busy,
    createBot,
    updateBot,
    removeBot,
    rotateToken,
    startRun,
    decide,
  };
}

/** Schedule changes have to move the clock: nothing server-side does it for us. */
export function draftRow(draft: BotDraft) {
  return {
    name: draft.name,
    avatar: draft.avatar,
    accent: draft.accent,
    blurb: draft.blurb,
    instructions: draft.instructions,
    model: draft.model,
    tools: draft.tools,
    autonomy: draft.autonomy,
    max_steps: draft.max_steps,
    group_id: draft.group_id,
    schedule: draft.schedule,
    schedule_task: draft.schedule_task,
    next_run_at: draft.schedule ? nextRunAt(draft.schedule)?.toISOString() ?? null : null,
  };
}

export function freshToken() {
  const part = () => crypto.randomUUID().replace(/-/g, "");
  return `${part()}${part()}`.slice(0, 48);
}

/* ── Local state helpers ──────────────────────────────────────────────── */

type Setter<T> = React.Dispatch<React.SetStateAction<T[]>>;
const byCreated = (a: Bot, b: Bot) => a.created_at.localeCompare(b.created_at);
const byStarted = (a: BotRun, b: BotRun) => b.started_at.localeCompare(a.started_at);
const byIdx = (a: BotStep, b: BotStep) => (a.run_id === b.run_id ? a.idx - b.idx : a.created_at.localeCompare(b.created_at));

function upsert<T extends { id: string }>(set: Setter<T>, row: T, sort: (a: T, b: T) => number) {
  set((prev) => {
    const next = prev.some((p) => p.id === row.id) ? prev.map((p) => (p.id === row.id ? row : p)) : [...prev, row];
    return [...next].sort(sort);
  });
}

function apply<T extends { id: string }>(
  set: Setter<T>,
  payload: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> },
  sort: (a: T, b: T) => number,
) {
  if (payload.eventType === "DELETE") {
    const id = (payload.old as { id?: string }).id;
    if (id) set((prev) => prev.filter((p) => p.id !== id));
    return;
  }
  const row = payload.new as unknown as T;
  if (row?.id) upsert(set, row, sort);
}

function readable(e: unknown) {
  return e instanceof Error ? e.message : "The request failed.";
}
