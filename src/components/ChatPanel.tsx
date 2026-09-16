"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentGroup, AgentSpec, Message, Peer } from "@/lib/types";
import type { RoomApi } from "@/lib/useRoom";
import { buildPrompt } from "@/lib/prompt";
import { retrieveDecisions } from "@/lib/decisions/retrieval";
import { retrieveRoomTalk } from "@/lib/roomTalk";
import { serializeRetrieval, serializeSections, hostOfUrl } from "@/lib/traces";
import { resolveKey, type ByokConfig } from "@/lib/byok";
import { LOCKED_KIRA_LABEL } from "@/lib/model";
import { ERR_SENTINEL, type ChatRequest } from "@/lib/wire";
import { tone, glowAt } from "@/lib/palette";
import { initials, type Identity } from "@/lib/identity";
import { Empty, Icon } from "./ui";
import BranchTree from "./BranchTree";
import { ago } from "./MemoryPane";
import { RetrievalView, SectionsView, WithCitations } from "./TraceParts";
import { composeWithFiles, ingestFiles, type AttachedDoc } from "@/lib/attachments";
import { ACCEPT } from "@/lib/parseDocument";

type Tab = "thread" | "branches" | "memory" | "context";

interface Streaming {
  messageId: string;
  traceId: string;
  agent: string;
  model: string;
  text: string;
  error: string | null;
  done: boolean;
}

/** Survives Strict Mode remounts so an ask-bar question is posted once. */
const consumedSeeds = new Set<number>();

export default function ChatPanel({
  group,
  api,
  me,
  byok,
  peers,
  activeThreadId,
  setActiveThreadId,
  onOpenByok,
  onEditGroup,
  onClose,
  setTyping,
  onOpenDecision,
  onOpenTrace,
  onOpenExtract,
  onOpenGroup,
  seedAsk,
  onSeedConsumed,
}: {
  group: AgentGroup | null;
  api: RoomApi;
  me: Identity;
  byok: ByokConfig;
  peers: Peer[];
  activeThreadId: string | null;
  setActiveThreadId: (id: string | null) => void;
  onOpenByok: () => void;
  onEditGroup: () => void;
  onClose: () => void;
  setTyping: (b: boolean) => void;
  onOpenDecision: (ref: string) => void;
  onOpenTrace: (traceId: string) => void;
  onOpenExtract: () => void;
  onOpenGroup: (groupId: string, threadId: string) => void;
  /** A question from the office ask bar; sent once this desk is open. */
  seedAsk?: { text: string; groupId: string | null; agentName?: string; n: number } | null;
  onSeedConsumed?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("thread");
  const [draft, setDraft] = useState("");
  const [stream, setStream] = useState<Streaming | null>(null);
  const [agentIdx, setAgentIdx] = useState(0);
  const [memDraft, setMemDraft] = useState(group?.memory ?? "");
  const [dryRunNote, setDryRunNote] = useState<string | null>(null);
  const [files, setFiles] = useState<AttachedDoc[]>([]);
  const [parsing, setParsing] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  const tn = tone(group?.accent ?? "violet");
  const agents = group?.agents ?? [];
  const agent: AgentSpec | null = agents[agentIdx] ?? agents[0] ?? null;

  const threads = api.tree(group?.id ?? null);
  const messages = activeThreadId ? api.messagesFor(activeThreadId) : [];
  const inherited = useMemo(
    () => (activeThreadId ? api.inheritedContext(activeThreadId) : []),
    [activeThreadId, api],
  );

  // The context tab previews retrieval for what you are typing, or for the
  // last question in the thread when the composer is empty.
  const lastUserText = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const previewQuery = draft.trim() || lastUserText;

  const assemble = useCallback(
    (query: string) => {
      const retrieval = query
        ? retrieveDecisions({ query, decisions: api.decisions, edges: api.edges })
        : null;
      const roomTalk = retrieveRoomTalk({
        query,
        messages: api.messages,
        threads: api.threads,
        groups: api.groups,
        excludeThreadId: activeThreadId,
        viewerId: me.id,
      });
      const prompt = buildPrompt({
        roomName: api.room?.name ?? "this workspace",
        notes: api.notes,
        group,
        agent,
        inherited,
        retrieval,
        decisions: api.decisions,
        edges: api.edges,
        roomTalk,
        teams: group ? undefined : api.groups,
      });
      return { retrieval, prompt, roomTalk };
    },
    [api.decisions, api.edges, api.room?.name, api.notes, api.messages, api.threads, api.groups, group, agent, inherited, activeThreadId, me.id],
  );

  const preview = useMemo(() => assemble(previewQuery), [assemble, previewQuery]);
  const resolved = resolveKey(byok, agent?.model);
  const elsewhere = useMemo(
    () =>
      retrieveRoomTalk({
        query: "",
        messages: api.messages,
        threads: api.threads,
        groups: api.groups,
        excludeThreadId: activeThreadId,
        viewerId: me.id,
        limit: 4,
      }),
    [api.messages, api.threads, api.groups, activeThreadId, me.id],
  );
  const starters = [
    "What is our auto-approval limit for claims?",
    "What did Pricing say about the minimum premium?",
    "Has Product actually decided on cancel-for-any-reason?",
  ];

  // Group swapped under us: reset local view state.
  const groupId = group?.id ?? null;
  useEffect(() => {
    setAgentIdx(0);
    setMemDraft(group?.memory ?? "");
    setTab("thread");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, stream?.text, activeThreadId, tab]);

  // The server saves the reply. Keep the streamed bubble until that row
  // arrives over realtime, so the message never flickers or doubles.
  const savedArrived = stream?.done && messages.some((m) => m.id === stream.messageId);
  useEffect(() => {
    if (savedArrived) setStream(null);
  }, [savedArrived]);

  const streamDone = stream?.done;
  const streamErr = stream?.error;
  const refetchMessages = api.refetchMessages;
  useEffect(() => {
    if (!streamDone || streamErr) return;
    // Realtime normally delivers the saved reply within a second. If it does
    // not, read it back directly rather than leaving the bubble hanging.
    const t = setTimeout(() => void refetchMessages(), 4000);
    return () => clearTimeout(t);
  }, [streamDone, streamErr, refetchMessages]);

  /* ── Send ─────────────────────────────────────────────────────────── */

  const send = useCallback(async (preset?: string) => {
    const text = (preset ?? composeWithFiles(draft, files)).trim();
    if (!text || (stream && !stream.done)) return;
    if (!resolved) {
      onOpenByok();
      return;
    }
    if (!api.room) return;

    let threadId = activeThreadId;
    if (!threadId) {
      const t = await api.createThread(group?.id ?? null, titleFrom(text), me.name);
      if (!t) return;
      threadId = t.id;
      setActiveThreadId(t.id);
    }

    setDraft("");
    setFiles([]);
    setDryRunNote(null);
    const priorMessages = api.messagesFor(threadId);
    await api.addMessage({
      thread_id: threadId,
      role: "user",
      content: text,
      author_name: me.name,
      agent_name: null,
      model: null,
    });

    const { retrieval, prompt } = assemble(text);
    const agentName = agent?.name ?? "Assistant";
    const messageId = crypto.randomUUID();
    const traceId = crypto.randomUUID();

    const payload: ChatRequest = {
      key: { baseUrl: resolved.baseUrl, apiKey: resolved.apiKey, model: resolved.model },
      system: prompt.system,
      messages: [
        ...priorMessages.map((m) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: m.role === "assistant" && m.agent_name ? `[${m.agent_name}] ${m.content}` : m.content,
        })),
        { role: "user" as const, content: text },
      ],
      agentName,
      persist: {
        roomId: api.room.id,
        threadId,
        groupId: group?.id ?? null,
        messageId,
        traceId,
        actor: me.name,
        agentName,
        query: text,
        retrieval: retrieval ? serializeRetrieval(retrieval) : {},
        sections: serializeSections(prompt),
        systemChars: prompt.system.length,
        approxTokens: prompt.approxTokens,
        inheritedCount: inherited.length,
      },
    };

    setStream({ messageId, traceId, agent: agentName, model: resolved.model, text: "", error: null, done: false });
    setTyping(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        setStream((s) => (s ? { ...s, done: true, error: j?.error ?? `Request failed (${res.status}).` } : s));
        return;
      }

      const reader = res.body?.getReader();
      const dec = new TextDecoder();
      let acc = "";
      while (reader) {
        const { value, done } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        const i = acc.indexOf(ERR_SENTINEL);
        if (i >= 0) {
          const failure = acc.slice(i + ERR_SENTINEL.length);
          acc = acc.slice(0, i);
          setStream((s) => (s ? { ...s, text: acc, error: failure, done: true } : s));
          return;
        }
        setStream((s) => (s ? { ...s, text: acc } : s));
      }
      setStream((s) => (s ? { ...s, done: true, error: acc.trim() ? null : "The model returned an empty reply." } : s));
    } catch (e) {
      setStream((s) => (s ? { ...s, done: true, error: readable(e) } : s));
    } finally {
      setTyping(false);
    }
  }, [
    draft,
    files,
    resolved,
    activeThreadId,
    api,
    group?.id,
    me.name,
    agent,
    assemble,
    inherited.length,
    onOpenByok,
    setActiveThreadId,
    setTyping,
    stream,
  ]);

  useEffect(() => {
    if (!seedAsk || (seedAsk.groupId ?? null) !== (group?.id ?? null) || !seedAsk.text.trim()) return;
    if (consumedSeeds.has(seedAsk.n)) return;
    consumedSeeds.add(seedAsk.n);
    if (seedAsk.agentName && agents.length) {
      const i = agents.findIndex((a) => a.name === seedAsk.agentName);
      if (i >= 0) setAgentIdx(i);
    }
    const text = seedAsk.text;
    onSeedConsumed?.();
    void send(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedAsk?.n, group?.id]);

  const postNote = useCallback(async () => {
    const text = draft.trim();
    if (!text || !api.room) return;
    let threadId = activeThreadId;
    if (!threadId) {
      const t = await api.createThread(group?.id ?? null, titleFrom(text), me.name);
      if (!t) return;
      threadId = t.id;
      setActiveThreadId(t.id);
    }
    setDraft("");
    await api.addMessage({
      thread_id: threadId,
      role: "user",
      content: text,
      author_name: me.name,
      agent_name: null,
      model: null,
    });
  }, [draft, api, activeThreadId, group?.id, me.name, setActiveThreadId]);

  /* ── Dry run: validate memory without a key or any model spend ────── */

  const dryRun = useCallback(async () => {
    const text = draft.trim() || lastUserText;
    if (!text || !api.room) return;
    const { retrieval, prompt } = assemble(text);
    const started = performance.now();
    const trace = await api.insertTrace({
      kind: "dry_run",
      status: "ok",
      thread_id: activeThreadId,
      group_id: group?.id ?? null,
      actor: me.name,
      agent_name: agent?.name ?? null,
      model: resolved?.model ?? null,
      provider_host: resolved ? hostOfUrl(resolved.baseUrl) : null,
      query: text,
      retrieval: retrieval ? serializeRetrieval(retrieval) : {},
      sections: serializeSections(prompt),
      system_chars: prompt.system.length,
      approx_tokens: prompt.approxTokens,
      inherited_count: inherited.length,
      duration_ms: Math.round(performance.now() - started),
      finished_at: new Date().toISOString(),
    });
    setDryRunNote(
      trace
        ? `Dry run saved. ${retrieval?.included.length ?? 0} decision${retrieval?.included.length === 1 ? "" : "s"} would be sent; nothing reached a model.`
        : "Dry run could not be saved.",
    );
    setTab("context");
    if (!draft.trim()) return;
    // Keep the typed question so the context tab previews exactly this run.
  }, [draft, lastUserText, api, assemble, activeThreadId, group?.id, me.name, agent, resolved, inherited.length]);

  const branchFrom = async (m: Message) => {
    const src = api.threads.find((t) => t.id === m.thread_id);
    if (!src) return;
    const t = await api.forkThread(src, m.id, me.name);
    if (t) {
      setActiveThreadId(t.id);
      setTab("thread");
    }
  };

  const newThread = async () => {
    const t = await api.createThread(group?.id ?? null, "New thread", me.name);
    if (t) {
      setActiveThreadId(t.id);
      setTab("thread");
      setTimeout(() => taRef.current?.focus(), 60);
    }
  };

  const activeThread = api.threads.find((t) => t.id === activeThreadId) ?? null;
  const watchers = peers.filter((p) => p.activeThreadId === activeThreadId && p.id !== me.id);
  const traceFor = (messageId: string) => api.traces.find((t) => t.message_id === messageId);
  const busy = !!stream && !stream.done;

  /* ── Render ───────────────────────────────────────────────────────── */

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <header className="shrink-0 px-3.5 pb-2.5 pt-3.5">
        <div className="flex items-start gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[14px] font-semibold"
            style={{
              background: `linear-gradient(180deg, ${glowAt(group?.accent ?? "violet", 0.34)}, ${glowAt(group?.accent ?? "violet", 0.1)})`,
              border: `1px solid ${glowAt(group?.accent ?? "violet", 0.6)}`,
              color: tn.ink,
            }}
          >
            {group ? group.name[0]?.toUpperCase() : <Icon.Sparkle size={15} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 className="h-title truncate">{group?.name ?? "Office"}</h2>
              {group?.acl === "private" && (
                <span style={{ color: "var(--text-faint)" }} title="Only its owner sees this group">
                  <Icon.Lock size={11.5} />
                </span>
              )}
            </div>
            <p className="h-sub mt-0.5 line-clamp-1" style={{ fontSize: 12 }}>
              {group ? group.blurb || `${agents.length} agent${agents.length === 1 ? "" : "s"}` : "Company memory · everyone can read this"}
            </p>
          </div>
          {group && (
            <button className="btn btn-icon btn-ghost" onClick={onEditGroup} aria-label="Edit team" data-tip="Edit this team's name, agents and persona">
              <Icon.Users size={14} />
            </button>
          )}
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close panel" data-tip="Close this panel">
            <Icon.Close size={14} />
          </button>
        </div>

        <div
          className="mt-3 flex gap-0.5 rounded-lg p-0.5"
          style={{ background: "rgba(var(--ink-rgb),.035)", border: "1px solid var(--line-soft)" }}
        >
          {(
            [
              ["thread", "Thread", "This conversation"],
              ["branches", `Branches${threads.length ? ` ${countAll(threads)}` : ""}`, "Forked threads. A branch inherits messages only up to the fork point."],
              ...(group ? ([["memory", "Team", "Notes only this team's agents see, on top of company memory"]] as [Tab, string, string][]) : []),
              ["context", "Context", "Exactly what would be sent to the model, including held-back records"],
            ] as [Tab, string, string][]
          ).map(([k, label, tip]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              data-tip={tip}
              className="flex-1 rounded-[7px] py-1.5 text-[11.5px] font-medium transition-all"
              style={{
                background: tab === k ? "rgba(var(--ink-rgb),.075)" : "transparent",
                color: tab === k ? "var(--text)" : "var(--text-faint)",
                boxShadow: tab === k ? "0 1px 0 0 rgba(var(--ink-rgb),.06) inset" : "none",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Body */}
      <div className="min-h-0 flex-1">
        {tab === "branches" && (
          <div className="scroll h-full">
            <BranchTree
              nodes={threads}
              activeId={activeThreadId}
              peers={peers.filter((p) => p.id !== me.id)}
              onSelect={(id) => {
                setActiveThreadId(id);
                setTab("thread");
              }}
              onNew={newThread}
              onDelete={(id) => {
                api.removeThread(id);
                if (id === activeThreadId) setActiveThreadId(null);
              }}
            />
          </div>
        )}

        {tab === "memory" && group && (
          <div className="scroll h-full px-3.5 py-3">
            <p className="h-sub mb-2" style={{ fontSize: 12 }}>
              Notes only this group&apos;s agents see, on top of pinned company notes and decision memory.
            </p>
            <textarea
              className="textarea"
              rows={10}
              placeholder="Current campaign, target segment, what was already tried…"
              value={memDraft}
              onChange={(e) => setMemDraft(e.target.value)}
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px]" style={{ color: "var(--text-faint)" }}>
                {memDraft === group.memory ? "Saved" : "Unsaved changes"}
              </span>
              <button
                className="btn btn-sm btn-primary"
                disabled={memDraft === group.memory}
                onClick={() => api.updateGroup(group.id, { memory: memDraft })}
              >
                Save notes
              </button>
            </div>

            <div className="label mb-2 mt-6">Visibility</div>
            <div className="flex gap-2">
              {(["team", "private"] as const).map((v) => (
                <button
                  key={v}
                  className="flex-1 rounded-lg px-3 py-2 text-left transition-all"
                  style={{
                    background: group.acl === v ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.025)",
                    border: `1px solid ${group.acl === v ? "rgba(var(--accent-rgb),.5)" : "var(--line)"}`,
                  }}
                  onClick={() => api.updateGroup(group.id, { acl: v, owner_key: v === "private" ? me.id : group.owner_key })}
                >
                  <div className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
                    {v === "team" ? "Team" : "Private"}
                  </div>
                  <div className="mt-0.5 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                    {v === "team" ? "Everyone in the room" : "Hidden from others in the app"}
                  </div>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
              Private groups are hidden in the interface, not by database policy. See the README&apos;s security notes.
            </p>
          </div>
        )}

        {tab === "context" && (
          <div className="scroll h-full px-3.5 py-3">
            {dryRunNote && (
              <div
                className="a-rise mb-3 flex items-start gap-2 rounded-lg px-3 py-2.5"
                style={{ background: "rgba(var(--moss-rgb),.08)", border: "1px solid rgba(var(--moss-rgb),.25)" }}
              >
                <Icon.Check size={13} className="mt-0.5 shrink-0" />
                <span className="text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                  {dryRunNote}
                </span>
              </div>
            )}

            <div
              className="mb-3 rounded-lg px-3 py-2.5"
              style={{ background: "var(--violet-dim)", border: "1px solid rgba(var(--accent-rgb),.25)" }}
            >
              <div className="flex items-center gap-2">
                <Icon.Eye size={13} />
                <span className="text-[11.5px] font-medium" style={{ color: "var(--text)" }}>
                  What {agent?.name ?? "this agent"} would be sent
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                {previewQuery ? (
                  <>
                    For: <span style={{ color: "var(--text)" }}>&ldquo;{previewQuery.slice(0, 120)}&rdquo;</span>
                    {draft.trim() ? "" : " (last question in this thread)"}
                  </>
                ) : (
                  "Type a question in the thread and the retrieval preview updates live."
                )}
              </p>
            </div>

            {preview.retrieval && (
              <div className="mb-4">
                <RetrievalView retrieval={serializeRetrieval(preview.retrieval)} onOpenDecision={onOpenDecision} />
              </div>
            )}

            <SectionsView sections={serializeSections(preview.prompt)} defaultOpen="decisions" />
          </div>
        )}

        {tab === "thread" && (
          <div ref={scrollRef} className="scroll h-full px-3.5 py-2">
            {activeThread && (
              <div className="mb-2 flex items-center gap-2 px-0.5">
                <span className="label truncate">{activeThread.title}</span>
                {activeThread.parent_id && (
                  <span className="chip" style={{ color: "var(--violet-hi)", borderColor: "rgba(var(--accent-rgb),.35)" }}>
                    <Icon.Branch size={10} />
                    branch
                  </span>
                )}
                {watchers.length > 0 && (
                  <span className="chip ml-auto" title={watchers.map((w) => w.name).join(", ")}>
                    <span className="dot" style={{ background: "var(--green)" }} />
                    {watchers.length} here
                  </span>
                )}
              </div>
            )}

            {inherited.length > 0 && (
              <div
                className="mb-3 rounded-lg px-3 py-2"
                style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px dashed var(--line-strong)" }}
              >
                <div className="flex items-center gap-1.5">
                  <Icon.Branch size={11.5} />
                  <span className="text-[11.5px]" style={{ color: "var(--text-dim)" }}>
                    Inherits {inherited.length} message{inherited.length === 1 ? "" : "s"} from the parent thread
                  </span>
                </div>
              </div>
            )}

            {messages.length === 0 && !stream ? (
              <div className="flex flex-col gap-3 px-0.5 pt-6">
                <Empty
                  icon={<Icon.Sparkle size={17} />}
                  title={agent ? `Ask ${agent.name}` : "Ask anything"}
                  body={
                    resolved
                      ? group
                        ? `${agent?.name ?? "The agent"} reads confirmed decisions and other tables' chats. Type below, or attach a file.`
                        : "This chat uses company memory. Attach a file, or pick a specialist team from the bar if you need one."
                      : "Add a key to send. You can still attach a file and dry-run retrieval first."
                  }
                />
                <div className="flex flex-wrap gap-1.5">
                  {starters.map((q) => (
                    <button
                      key={q}
                      className="chip text-left"
                      style={{ height: "auto", padding: "6px 10px", whiteSpace: "normal", maxWidth: "100%" }}
                      onClick={() => (resolved ? void send(q) : setDraft(q))}
                    >
                      {q}
                    </button>
                  ))}
                  <button className="chip" onClick={onOpenExtract}>
                    <Icon.Upload size={11} />
                    Upload a document
                  </button>
                </div>
                {elsewhere.length > 0 && (
                  <div className="mt-1">
                    <div className="label mb-1.5">Elsewhere in the room</div>
                    <ul className="flex flex-col gap-1">
                      {elsewhere.map((h) => (
                        <li key={h.threadId}>
                          <button
                            className="w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.04)]"
                            onClick={() => onOpenGroup(h.groupId, h.threadId)}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
                                {h.groupName}
                              </span>
                              <span className="truncate text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                                {h.threadTitle}
                              </span>
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                              {h.lines[h.lines.length - 1]?.who}: {h.lines[h.lines.length - 1]?.content}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <ul className="flex flex-col gap-3 pb-2">
                {messages.map((m) => (
                  <MessageRow
                    key={m.id}
                    m={m}
                    accent={group?.accent ?? "violet"}
                    onBranch={() => branchFrom(m)}
                    onOpenDecision={onOpenDecision}
                    traceId={m.role === "assistant" ? traceFor(m.id)?.id : undefined}
                    onOpenTrace={onOpenTrace}
                  />
                ))}
                {stream && !savedArrived && <StreamRow s={stream} accent={group?.accent ?? "violet"} onOpenTrace={onOpenTrace} />}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Composer */}
      {tab === "thread" && (
        <div className="shrink-0 border-t px-3 py-2.5" style={{ borderColor: "var(--line)" }}>
          {agents.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {agents.map((a, i) => (
                <button
                  key={a.name + i}
                  onClick={() => setAgentIdx(i)}
                  className="chip transition-all"
                  style={
                    i === agentIdx
                      ? { color: tn.ink, borderColor: glowAt(group?.accent ?? "violet", 0.55), background: glowAt(group?.accent ?? "violet", 0.14) }
                      : undefined
                  }
                  data-tip={a.role}
                >
                  {a.name}
                </button>
              ))}
            </div>
          )}

          <div className="rounded-xl px-2.5 py-2 transition-all" style={{ background: "rgba(var(--ink-rgb),.035)", border: "1px solid var(--line)" }}>
            {files.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <span key={`${f.name}-${i}`} className="chip" style={{ height: 26 }}>
                    <Icon.Doc size={12} />
                    <span className="max-w-[140px] truncate">{f.name}</span>
                    <button
                      className="btn btn-icon btn-ghost"
                      style={{ width: 18, height: 18 }}
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <Icon.Close size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <textarea
              ref={taRef}
              className="w-full resize-none bg-transparent text-[13px] leading-[1.55] outline-none"
              style={{ color: "var(--text)", minHeight: 38, maxHeight: 130 }}
              rows={2}
              placeholder={agent ? `Message ${agent.name}…` : "Ask anything…"}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (resolved) void send();
                  else void dryRun();
                }
              }}
            />
            <div className="mt-1 flex items-center gap-1.5">
              <button
                className="btn btn-icon btn-ghost"
                style={{ width: 28, height: 28 }}
                aria-label="Attach a file"
                data-tip="PDF, Word or Markdown — read on this device"
                disabled={parsing || busy}
                onClick={() => fileRef.current?.click()}
              >
                {parsing ? <span className="spinner" /> : <Icon.Paperclip size={14} />}
              </button>
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple
                accept={ACCEPT}
                onChange={(e) => {
                  if (e.target.files) {
                    const list = e.target.files;
                    setParsing(true);
                    void ingestFiles(list)
                      .then(({ docs, warnings }) => {
                        setFiles((prev) => [...prev, ...docs]);
                        if (warnings[0]) setDryRunNote(warnings[0]);
                      })
                      .finally(() => setParsing(false));
                  }
                  e.target.value = "";
                }}
              />
              <span className="chip" data-tip={`Chat uses ${LOCKED_KIRA_LABEL}. The demo does not let you change it.`}>
                {resolved?.demo ? "Free model" : resolved?.providerLabel ?? "No key"}
              </span>

              {resolved && byok.provider === "custom" && (
                <span className="mono truncate" style={{ color: "var(--text-faint)", maxWidth: 110 }}>
                  {resolved.model}
                </span>
              )}

              <button
                className="btn btn-sm btn-ghost ml-auto"
                onClick={() => void postNote()}
                disabled={!draft.trim() || busy}
                data-tip="Leave a note in this thread without calling a model. Other tables can retrieve it."
              >
                Post
              </button>
              <button
                className={`btn btn-sm ${resolved ? "btn-ghost" : "btn-primary"}`}
                onClick={() => void dryRun()}
                disabled={!(draft.trim() || lastUserText)}
                data-tip="Run retrieval and build the prompt without calling a model."
              >
                <Icon.Eye size={11.5} />
                Dry run
              </button>
              {resolved && (
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => void send()}
                  disabled={(!draft.trim() && files.length === 0) || busy}
                  data-tip="Send. Company memory is read automatically."
                >
                  {busy ? <span className="spinner" /> : <Icon.Send size={13.5} />}
                  Send
                </button>
              )}
            </div>
          </div>

          {resolved?.demo && (
            <p className="mt-1.5 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
              Demo model is on ({LOCKED_KIRA_LABEL}, locked). Ask, post a note, or{" "}
              <button className="underline-offset-2 hover:underline" style={{ color: "var(--text)" }} onClick={onOpenExtract}>
                extract a document
              </button>
              .
            </p>
          )}
          {!resolved && (
            <p className="mt-1.5 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
              No key needed to check the memory layer: a dry run shows exactly which decisions would be sent.{" "}
              <button className="underline-offset-2 hover:underline" style={{ color: "var(--amber)" }} onClick={onOpenByok}>
                Add a key to chat
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Message rows ─────────────────────────────────────────────────────── */

function MessageRow({
  m,
  accent,
  onBranch,
  onOpenDecision,
  traceId,
  onOpenTrace,
}: {
  m: Message;
  accent: string;
  onBranch: () => void;
  onOpenDecision: (ref: string) => void;
  traceId?: string;
  onOpenTrace: (id: string) => void;
}) {
  const isAgent = m.role === "assistant";
  const tn = tone(isAgent ? accent : "teal");
  return (
    <li className="group a-rise relative">
      <div className="flex items-start gap-2.5">
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9.5px] font-semibold"
          style={
            isAgent
              ? {
                  background: `linear-gradient(180deg, ${glowAt(accent, 0.4)}, ${glowAt(accent, 0.14)})`,
                  border: `1px solid ${glowAt(accent, 0.6)}`,
                  color: tn.ink,
                }
              : { background: tn.base, color: "var(--on-accent)" }
          }
        >
          {isAgent ? <Icon.Sparkle size={11} /> : initials(m.author_name)}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[12px] font-semibold" style={{ color: "var(--text)" }}>
              {isAgent ? m.agent_name ?? "Agent" : m.author_name}
            </span>
            {isAgent && m.model && (
              <span className="mono truncate" style={{ color: "var(--text-faint)", fontSize: 10 }}>
                {m.model}
              </span>
            )}
            <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
              {ago(m.created_at)}
            </span>
          </div>
          <div className="prose-msg mt-1">
            {isAgent ? <WithCitations text={m.content} onOpenDecision={onOpenDecision} /> : m.content}
          </div>
        </div>
      </div>

      <div className="absolute -top-1 right-0 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        {traceId && (
          <button className="btn btn-sm" style={{ background: "var(--panel-solid)" }} onClick={() => onOpenTrace(traceId)} data-tip="Inspect this turn: retrieval, prompt sections, timing">
            <Icon.Eye size={11.5} />
            Trace
          </button>
        )}
        <button
          className="btn btn-sm"
          style={{ background: "var(--panel-solid)" }}
          onClick={onBranch}
          data-tip="Fork a new thread from this point. It inherits messages only up to here."
        >
          <Icon.Branch size={11.5} />
          Branch
        </button>
      </div>
    </li>
  );
}

function StreamRow({ s, accent, onOpenTrace }: { s: Streaming; accent: string; onOpenTrace: (id: string) => void }) {
  const tn = tone(accent);
  return (
    <li className="a-rise">
      <div className="flex items-start gap-2.5">
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          style={{
            background: `linear-gradient(180deg, ${glowAt(accent, 0.4)}, ${glowAt(accent, 0.14)})`,
            border: `1px solid ${glowAt(accent, 0.6)}`,
            color: tn.ink,
          }}
        >
          <Icon.Sparkle size={11} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[12px] font-semibold" style={{ color: "var(--text)" }}>
              {s.agent}
            </span>
            <span className="mono truncate" style={{ color: "var(--text-faint)", fontSize: 10 }}>
              {s.model}
            </span>
            {s.done && !s.error && (
              <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                saving…
              </span>
            )}
          </div>

          {s.text ? (
            <div className="prose-msg mt-1">
              <WithCitations text={s.text} />
              {!s.done && <span className="caret" />}
            </div>
          ) : (
            !s.error && (
              <div className="mt-2 flex flex-col gap-1.5">
                {[92, 74, 58].map((w, i) => (
                  <div key={i} className="shimmer rounded" style={{ height: 8, width: `${w}%`, background: "rgba(var(--ink-rgb),.05)" }} />
                ))}
              </div>
            )
          )}

          {s.error && (
            <div
              className="a-rise mt-2 rounded-lg px-3 py-2.5"
              style={{ background: "rgba(var(--red-rgb),.1)", border: "1px solid rgba(var(--red-rgb),.28)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12px] font-medium" style={{ color: "var(--red)" }}>
                  Could not finish
                </div>
                <button className="btn btn-sm" onClick={() => onOpenTrace(s.traceId)}>
                  Trace
                </button>
              </div>
              <div className="mt-0.5 text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                {s.error}
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/* ── Helpers ──────────────────────────────────────────────────────────── */

function titleFrom(s: string) {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > 46 ? `${t.slice(0, 46)}…` : t;
}

function countAll(nodes: { children: unknown[] }[]): number {
  let n = 0;
  const walk = (list: { children: unknown[] }[]) => {
    for (const x of list) {
      n++;
      walk(x.children as { children: unknown[] }[]);
    }
  };
  walk(nodes);
  return n;
}

function readable(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as Error).message);
  return "Network error talking to /api/chat.";
}
