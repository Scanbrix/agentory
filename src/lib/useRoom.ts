"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import { ensureDemoConversations, openOrCreateRoom, resetDemoRoom } from "./seed";
import { DEMO_SLUG } from "./demo";
import { buildThreadTree, groupByThread, inheritedContext as inheritedFor } from "./threads";
import type { AgentGroup, AgentSpec, MemoryNote, Message, Room, Thread, ThreadNode } from "./types";
import type { Decision, DecisionEdge, DecisionVersion, ExtractionResult } from "./decisions/types";
import { formatRef } from "./decisions/types";
import type { Trace } from "./traces";

export type RoomStatus = "loading" | "ready" | "error";

/** Counts of live change events received, per table. Shown in the inspector. */
export type EventCounts = Record<string, number>;

export interface RoomApi {
  status: RoomStatus;
  error: string | null;
  room: Room | null;
  isDemo: boolean;
  notes: MemoryNote[];
  groups: AgentGroup[];
  threads: Thread[];
  messages: Message[];
  decisions: Decision[];
  edges: DecisionEdge[];
  versions: DecisionVersion[];
  traces: Trace[];
  dbChannelState: string;
  events: EventCounts;
  lastEventAt: number | null;
  tree: (groupId: string | null) => ThreadNode[];
  messagesFor: (threadId: string) => Message[];
  /** Ancestor transcript up to each fork point — what a branch inherits. */
  inheritedContext: (threadId: string) => Message[];
  addNote: (body: string, author: string) => Promise<void>;
  removeNote: (id: string) => Promise<void>;
  createGroup: (g: Partial<AgentGroup> & { name: string }) => Promise<AgentGroup | null>;
  updateGroup: (id: string, patch: Partial<AgentGroup>) => Promise<void>;
  removeGroup: (id: string) => Promise<void>;
  createThread: (groupId: string | null, title: string, by: string) => Promise<Thread | null>;
  forkThread: (from: Thread, atMessageId: string, by: string) => Promise<Thread | null>;
  renameThread: (id: string, title: string) => Promise<void>;
  removeThread: (id: string) => Promise<void>;
  addMessage: (m: Omit<Message, "id" | "created_at"> & { id?: string }) => Promise<Message | null>;
  addCandidates: (items: ExtractionResult[], sourceLabel: string, excerpt: string, by: string) => Promise<number>;
  confirmDecision: (d: Decision, by: string) => Promise<void>;
  rejectDecision: (d: Decision, by: string) => Promise<void>;
  confirmEdge: (e: DecisionEdge) => Promise<void>;
  removeEdge: (e: DecisionEdge) => Promise<void>;
  insertTrace: (t: Partial<Trace>) => Promise<Trace | null>;
  removeTrace: (id: string) => Promise<void>;
  resetDemo: () => Promise<void>;
  refetchMessages: () => Promise<void>;
  /** Rename the company. Seed notes that spell out the old name follow along. */
  renameRoom: (name: string) => Promise<void>;
}

const TRACE_LIMIT = 120;

export function useRoom(slug: string): RoomApi {
  const [status, setStatus] = useState<RoomStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [notes, setNotes] = useState<MemoryNote[]>([]);
  const [groups, setGroups] = useState<AgentGroup[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [edges, setEdges] = useState<DecisionEdge[]>([]);
  const [versions, setVersions] = useState<DecisionVersion[]>([]);
  const [traces, setTraces] = useState<Trace[]>([]);
  const [dbChannelState, setDbChannelState] = useState("idle");
  const [events, setEvents] = useState<EventCounts>({});
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const chanRef = useRef<RealtimeChannel | null>(null);
  const [loadNonce, setLoadNonce] = useState(0);

  /* ── Bootstrap: open the room, subscribe, then load a snapshot ─────── */
  useEffect(() => {
    let cancelled = false;
    const sb = getSupabase();

    (async () => {
      try {
        const r = await openOrCreateRoom(sb, slug, prettyName(slug));
        if (cancelled) return;
        setRoom(r);

        /* Live sync is subscribed BEFORE the snapshot loads. Events that land
           while the snapshot is in flight are buffered and replayed on top of
           it, so a write made during load is never lost. */
        const count = (table: string) => {
          setEvents((prev) => ({ ...prev, [table]: (prev[table] ?? 0) + 1 }));
          setLastEventAt(Date.now());
        };
        const byNewest = <T extends { created_at: string }>(a: T, b: T) =>
          +new Date(b.created_at) - +new Date(a.created_at);
        const bySeq = (a: Decision, b: Decision) => a.seq - b.seq;

        type Change = Parameters<typeof applyChange>[1];
        const appliers: Record<string, (p: Change) => void> = {
          gather_memory_notes: (p) => applyChange(setNotes, p, byNewest),
          gather_groups: (p) => applyChange(setGroups, p),
          gather_threads: (p) => applyChange(setThreads, p),
          gather_messages: (p) => applyChange(setMessages, p),
          gather_decisions: (p) => applyChange(setDecisions, p, bySeq),
          gather_decision_edges: (p) => applyChange(setEdges, p),
          gather_decision_versions: (p) => applyChange(setVersions, p),
          gather_traces: (p) => {
            // Probes are health-check plumbing; counted, not listed.
            if ((p.new as Partial<Trace> | undefined)?.kind === "probe") return;
            applyChange(setTraces, p, byNewest);
          },
        };

        let snapshotApplied = false;
        const buffered: [string, Change][] = [];
        const filter = `room_id=eq.${r.id}`;
        let channel = sb.channel(`room-db-${r.id}-${loadNonce}`);
        for (const table of Object.keys(appliers)) {
          channel = channel.on("postgres_changes", { event: "*", schema: "public", table, filter }, (payload) => {
            count(table);
            if (snapshotApplied) appliers[table]!(payload as Change);
            else buffered.push([table, payload as Change]);
          });
        }
        channel = channel.on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "gather_rooms", filter: `id=eq.${r.id}` },
          (payload) => {
            count("gather_rooms");
            const row = payload.new as Partial<Room>;
            if (row?.name) setRoom((prev) => (prev ? { ...prev, name: row.name! } : prev));
          },
        );
        chanRef.current = channel;

        await new Promise<void>((resolve) => {
          // Proceed after 5s even if the socket is slow: the room still works
          // from the snapshot, and the inspector shows the channel state.
          const t = setTimeout(resolve, 5000);
          channel.subscribe((state) => {
            setDbChannelState(state);
            if (state === "SUBSCRIBED" || state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
              clearTimeout(t);
              resolve();
            }
          });
        });
        if (cancelled) return;

        const [n, g, t, m, d, e, v, tr] = await Promise.all([
          sb.from("gather_memory_notes").select("*").eq("room_id", r.id).order("created_at", { ascending: false }),
          sb.from("gather_groups").select("*").eq("room_id", r.id).order("created_at"),
          sb.from("gather_threads").select("*").eq("room_id", r.id).order("created_at"),
          sb.from("gather_messages").select("*").eq("room_id", r.id).order("created_at"),
          sb.from("gather_decisions").select("*").eq("room_id", r.id).order("seq"),
          sb.from("gather_decision_edges").select("*").eq("room_id", r.id).order("created_at"),
          sb.from("gather_decision_versions").select("*").eq("room_id", r.id).order("version"),
          sb
            .from("gather_traces")
            .select("*")
            .eq("room_id", r.id)
            .neq("kind", "probe")
            .order("created_at", { ascending: false })
            .limit(TRACE_LIMIT),
        ]);
        if (cancelled) return;
        const failed = [n, g, t, m, d, e, v, tr].find((x) => x.error);
        if (failed?.error) throw failed.error;

        const nextGroups = (g.data ?? []) as AgentGroup[];
        let nextThreads = (t.data ?? []) as Thread[];
        let nextMessages = (m.data ?? []) as Message[];

        if (slug === DEMO_SLUG && nextMessages.length === 0 && nextGroups.length > 0) {
          await ensureDemoConversations(sb, r.id, nextGroups);
          const [t2, m2] = await Promise.all([
            sb.from("gather_threads").select("*").eq("room_id", r.id).order("created_at"),
            sb.from("gather_messages").select("*").eq("room_id", r.id).order("created_at"),
          ]);
          if (!t2.error && t2.data) nextThreads = t2.data as Thread[];
          if (!m2.error && m2.data) nextMessages = m2.data as Message[];
        }
        if (cancelled) return;

        setNotes((n.data ?? []) as MemoryNote[]);
        setGroups(nextGroups);
        setThreads(nextThreads);
        setMessages(nextMessages);
        setDecisions((d.data ?? []) as Decision[]);
        setEdges((e.data ?? []) as DecisionEdge[]);
        setVersions((v.data ?? []) as DecisionVersion[]);
        setTraces((tr.data ?? []) as Trace[]);

        snapshotApplied = true;
        for (const [table, payload] of buffered.splice(0)) appliers[table]!(payload);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setError(messageOf(err));
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      if (chanRef.current) {
        getSupabase().removeChannel(chanRef.current);
        chanRef.current = null;
      }
    };
  }, [slug, loadNonce]);

  /* ── Derived ───────────────────────────────────────────────────────── */

  const byThread = useMemo(() => groupByThread(messages), [messages]);
  const messagesFor = useCallback((id: string) => byThread.get(id) ?? [], [byThread]);
  const tree = useCallback((groupId: string | null) => buildThreadTree(threads, byThread, groupId), [threads, byThread]);
  const inheritedContext = useCallback((id: string) => inheritedFor(id, threads, byThread), [threads, byThread]);

  /* ── Notes, groups, threads, messages ──────────────────────────────── */

  const addNote = useCallback(
    async (body: string, author: string) => {
      if (!room || !body.trim()) return;
      const { data, error } = await getSupabase()
        .from("gather_memory_notes")
        .insert({ room_id: room.id, body: body.trim(), author_name: author })
        .select()
        .single();
      if (!error && data) {
        upsertLocal(setNotes, data as MemoryNote, (a, b) => +new Date(b.created_at) - +new Date(a.created_at));
      }
    },
    [room],
  );

  const removeNote = useCallback(async (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    await getSupabase().from("gather_memory_notes").delete().eq("id", id);
  }, []);

  const createGroup = useCallback(
    async (g: Partial<AgentGroup> & { name: string }) => {
      if (!room) return null;
      const { data, error } = await getSupabase()
        .from("gather_groups")
        .insert({
          room_id: room.id,
          name: g.name,
          blurb: g.blurb ?? "",
          accent: g.accent ?? "violet",
          acl: g.acl ?? "team",
          owner_key: g.owner_key ?? "",
          memory: g.memory ?? "",
          x: g.x ?? 700,
          y: g.y ?? 500,
          agents: (g.agents ?? []) as AgentSpec[],
        })
        .select()
        .single();
      if (error || !data) return null;
      upsertLocal(setGroups, data as AgentGroup);
      return data as AgentGroup;
    },
    [room],
  );

  const updateGroup = useCallback(async (id: string, patch: Partial<AgentGroup>) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
    await getSupabase().from("gather_groups").update(patch).eq("id", id);
  }, []);

  const removeGroup = useCallback(async (id: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== id));
    await getSupabase().from("gather_groups").delete().eq("id", id);
  }, []);

  const createThread = useCallback(
    async (groupId: string | null, title: string, by: string) => {
      if (!room) return null;
      const { data, error } = await getSupabase()
        .from("gather_threads")
        .insert({ room_id: room.id, group_id: groupId, title, created_by: by })
        .select()
        .single();
      if (error || !data) return null;
      upsertLocal(setThreads, data as Thread);
      return data as Thread;
    },
    [room],
  );

  const forkThread = useCallback(
    async (from: Thread, atMessageId: string, by: string) => {
      if (!room) return null;
      const { data, error } = await getSupabase()
        .from("gather_threads")
        .insert({
          room_id: room.id,
          group_id: from.group_id,
          parent_id: from.id,
          fork_message_id: atMessageId,
          title: `${stripBranch(from.title)} · branch`,
          created_by: by,
        })
        .select()
        .single();
      if (error || !data) return null;
      upsertLocal(setThreads, data as Thread);
      return data as Thread;
    },
    [room],
  );

  const renameThread = useCallback(async (id: string, title: string) => {
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)));
    await getSupabase().from("gather_threads").update({ title }).eq("id", id);
  }, []);

  const removeThread = useCallback(async (id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
    await getSupabase().from("gather_threads").delete().eq("id", id);
  }, []);

  const addMessage = useCallback(
    async (m: Omit<Message, "id" | "created_at"> & { id?: string }) => {
      if (!room) return null;
      const { data, error } = await getSupabase()
        .from("gather_messages")
        .insert({ ...m, room_id: room.id })
        .select()
        .single();
      if (error || !data) return null;
      upsertLocal(setMessages, data as Message);
      return data as Message;
    },
    [room],
  );

  const refetchMessages = useCallback(async () => {
    if (!room) return;
    const { data } = await getSupabase()
      .from("gather_messages")
      .select("*")
      .eq("room_id", room.id)
      .order("created_at");
    if (data) setMessages(data as Message[]);
  }, [room]);

  /* ── Decision memory ───────────────────────────────────────────────── */

  const addCandidates = useCallback(
    async (items: ExtractionResult[], sourceLabel: string, excerpt: string, by: string) => {
      if (!room || items.length === 0) return 0;
      const sb = getSupabase();
      const refIndex = new Map(decisions.map((d) => [d.ref.toUpperCase(), d]));
      const titleIndex = decisions.map((d) => ({ d, t: d.title.toLowerCase() }));

      let created = 0;
      for (const item of items) {
        // The seq is derived from the current max; a concurrent insert trips
        // the (room_id, ref) unique constraint, so retry with the next number.
        for (let attempt = 0; attempt < 4; attempt++) {
          const { data: maxRow } = await sb
            .from("gather_decisions")
            .select("seq")
            .eq("room_id", room.id)
            .order("seq", { ascending: false })
            .limit(1)
            .maybeSingle();
          const seq = ((maxRow?.seq as number | undefined) ?? 0) + 1;
          const { data, error } = await sb
            .from("gather_decisions")
            .insert({
              room_id: room.id,
              ref: formatRef(seq),
              seq,
              title: item.title,
              status: "candidate",
              department: item.department ?? "other",
              decided_at: item.decided_at,
              decision_maker: item.decision_maker,
              stakeholders: item.stakeholders,
              problem: item.problem,
              reasoning: item.reasoning,
              options_considered: item.options_considered,
              evidence: [{ type: "manual", excerpt: excerpt.slice(0, 1200), source_url: null, source_ref: sourceLabel }],
              review_after: item.review_after,
              confidence: item.confidence,
              inferred_fields: item.inferred_fields,
              extraction_note: item.extraction_note,
              source: "extracted",
              created_by: by,
            })
            .select()
            .single();
          if (error) {
            if (error.code === "23505") continue;
            throw error;
          }
          const row = data as Decision;
          upsertLocal(setDecisions, row, (a, b) => a.seq - b.seq);
          created++;

          // Relationships the source declared become *proposed* edges.
          for (const rel of item.related ?? []) {
            const target =
              refIndex.get(rel.ref.toUpperCase()) ??
              titleIndex.find(({ t }) => t.includes(rel.ref.toLowerCase()) || rel.ref.toLowerCase().includes(t))?.d;
            if (!target || target.id === row.id) continue;
            const edge = await sb
              .from("gather_decision_edges")
              .insert({
                room_id: room.id,
                from_id: row.id,
                to_id: target.id,
                type: rel.type,
                rationale: `Declared in "${sourceLabel}".`,
                proposed_by: "ai",
                confirmed: false,
              })
              .select()
              .single();
            if (!edge.error && edge.data) upsertLocal(setEdges, edge.data as DecisionEdge);
          }
          break;
        }
      }
      return created;
    },
    [room, decisions],
  );

  const writeVersion = useCallback(
    async (d: Decision, next: Partial<Decision>, summary: string, by: string) => {
      if (!room) return;
      const version = d.version + 1;
      const snapshot = { ...d, ...next };
      const sb = getSupabase();
      const upd = await sb
        .from("gather_decisions")
        .update({ ...next, version, updated_at: new Date().toISOString() })
        .eq("id", d.id)
        .select()
        .single();
      if (upd.error) throw upd.error;
      upsertLocal(setDecisions, upd.data as Decision, (a, b) => a.seq - b.seq);
      const ver = await sb
        .from("gather_decision_versions")
        .insert({
          room_id: room.id,
          decision_id: d.id,
          version,
          snapshot: { ...snapshot, version },
          diff_summary: summary,
          created_by: by,
        })
        .select()
        .single();
      if (!ver.error && ver.data) upsertLocal(setVersions, ver.data as DecisionVersion);
    },
    [room],
  );

  const confirmDecision = useCallback(
    async (d: Decision, by: string) => {
      await writeVersion(
        d,
        { status: "confirmed", confirmed_by: by, confirmed_at: new Date().toISOString() },
        `Confirmed by ${by}. Now retrievable by agents.`,
        by,
      );
    },
    [writeVersion],
  );

  const rejectDecision = useCallback(
    async (d: Decision, by: string) => {
      await writeVersion(d, { status: "rejected" }, `Rejected by ${by}. Never shown to agents.`, by);
    },
    [writeVersion],
  );

  const confirmEdge = useCallback(async (e: DecisionEdge) => {
    setEdges((prev) => prev.map((x) => (x.id === e.id ? { ...x, confirmed: true } : x)));
    await getSupabase().from("gather_decision_edges").update({ confirmed: true }).eq("id", e.id);
  }, []);

  const removeEdge = useCallback(async (e: DecisionEdge) => {
    setEdges((prev) => prev.filter((x) => x.id !== e.id));
    await getSupabase().from("gather_decision_edges").delete().eq("id", e.id);
  }, []);

  /* ── Traces ────────────────────────────────────────────────────────── */

  const insertTrace = useCallback(
    async (t: Partial<Trace>) => {
      if (!room) return null;
      const { data, error } = await getSupabase()
        .from("gather_traces")
        .insert({ ...t, room_id: room.id })
        .select()
        .single();
      if (error || !data) return null;
      const row = data as Trace;
      if (row.kind !== "probe") {
        upsertLocal(setTraces, row, (a, b) => +new Date(b.created_at) - +new Date(a.created_at));
      }
      return row;
    },
    [room],
  );

  const removeTrace = useCallback(async (id: string) => {
    setTraces((prev) => prev.filter((t) => t.id !== id));
    await getSupabase().from("gather_traces").delete().eq("id", id);
  }, []);

  const resetDemo = useCallback(async () => {
    if (!room || slug !== DEMO_SLUG) return;
    setStatus("loading");
    try {
      await resetDemoRoom(getSupabase(), room.id);
      setEvents({});
      setLoadNonce((n) => n + 1);
    } catch (err) {
      setError(messageOf(err));
      setStatus("error");
    }
  }, [room, slug]);

  const renameRoom = useCallback(
    async (name: string) => {
      const next = name.trim().slice(0, 60);
      if (!room || !next || next === room.name) return;
      const previous = room.name;
      setRoom({ ...room, name: next });
      const sb = getSupabase();
      const { error } = await sb.from("gather_rooms").update({ name: next }).eq("id", room.id);
      if (error) {
        setRoom((prev) => (prev ? { ...prev, name: previous } : prev));
        throw error;
      }
      // Keep the seed notes consistent with the new name.
      const affected = notes.filter((n) => n.author_name === "Demo seed" && n.body.includes(previous));
      for (const n of affected) {
        const body = n.body.split(previous).join(next);
        setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, body } : x)));
        await sb.from("gather_memory_notes").update({ body }).eq("id", n.id);
      }
    },
    [room, notes],
  );

  return {
    renameRoom,
    status,
    error,
    room,
    isDemo: slug === DEMO_SLUG,
    notes,
    groups,
    threads,
    messages,
    decisions,
    edges,
    versions,
    traces,
    dbChannelState,
    events,
    lastEventAt,
    tree,
    messagesFor,
    inheritedContext,
    addNote,
    removeNote,
    createGroup,
    updateGroup,
    removeGroup,
    createThread,
    forkThread,
    renameThread,
    removeThread,
    addMessage,
    addCandidates,
    confirmDecision,
    rejectDecision,
    confirmEdge,
    removeEdge,
    insertTrace,
    removeTrace,
    resetDemo,
    refetchMessages,
  };
}

/* ── Helpers ──────────────────────────────────────────────────────────── */

interface HasId {
  id: string;
}

type Setter<T> = React.Dispatch<React.SetStateAction<T[]>>;

function upsertLocal<T extends HasId>(set: Setter<T>, row: T, sort?: (a: T, b: T) => number) {
  set((prev) => {
    const next = prev.some((p) => p.id === row.id) ? prev.map((p) => (p.id === row.id ? row : p)) : [...prev, row];
    return sort ? [...next].sort(sort) : next;
  });
}

function applyChange<T extends HasId>(
  set: Setter<T>,
  payload: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> },
  sort?: (a: T, b: T) => number,
) {
  if (payload.eventType === "DELETE") {
    const id = (payload.old as { id?: string }).id;
    if (id) set((prev) => prev.filter((p) => p.id !== id));
    return;
  }
  const row = payload.new as unknown as T;
  if (!row?.id) return;
  upsertLocal(set, row, sort);
}

function prettyName(slug: string) {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    // Keep short segments as acronyms: "acme-hq" -> "Acme HQ".
    .map((w) => (w.length <= 3 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1)))
    .join(" ");
}

function stripBranch(title: string) {
  return title.replace(/\s*·\s*branch(\s*\d+)?$/i, "");
}

function messageOf(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as Error).message);
  return "Something went wrong talking to Supabase.";
}
