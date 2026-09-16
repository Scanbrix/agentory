"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import HQ, { type NearTarget } from "./hq/HQ";
import MemoryRail, { type RailTab } from "./MemoryRail";
import DecisionModal from "./DecisionModal";
import ExtractModal from "./ExtractModal";
import GraphModal from "./GraphModal";
import Inspector from "./Inspector";
import ChatPanel from "./ChatPanel";
import PeerCard from "./PeerCard";
import ByokModal from "./ByokModal";
import BotsPanel from "./BotsPanel";
import GroupModal, { type GroupDraft } from "./GroupModal";
import ActivityFeed, { type FeedAction } from "./ActivityFeed";
import HowItWorks from "./HowItWorks";
import { Logo } from "./Logo";
import { CopyButton, Icon, TipLayer } from "./ui";
import { useRoom } from "@/lib/useRoom";
import { useBots } from "@/lib/useBots";
import { usePresence } from "@/lib/usePresence";
import { loadIdentity, saveIdentity, initials, type Identity } from "@/lib/identity";
import { EMPTY_BYOK, loadByok, resolveKey, saveByok, type ByokConfig } from "@/lib/byok";
import { tone } from "@/lib/palette";
import { LOCKED_KIRA_LABEL } from "@/lib/model";
import { supabaseConfigured } from "@/lib/supabase";
import { HTTP_ENABLED, SANDBOX_ENABLED } from "@/lib/bots/catalog";
import { DEMO_DISCLAIMER } from "@/lib/demo";
import type { ZoneId } from "@/lib/hq/layout";
import type { AgentGroup, Peer } from "@/lib/types";

type Dock =
  | { kind: "group"; id: string }
  | { kind: "peer"; id: string }
  | { kind: "bots"; botId: string | null }
  | null;

const ZONE_NAME: Record<ZoneId, string> = {
  library: "the decision library",
  review: "the review desk",
  inspector: "the inspector",
  pinned: "the pinned notes",
  board: "the in-force board",
  reception: "reception",
  lounge: "how it works",
  sign: "the company sign",
};

export default function RoomShell({ slug }: { slug: string }) {
  const [me, setMe] = useState<Identity | null>(null);
  const [byok, setByok] = useState<ByokConfig>(EMPTY_BYOK);
  const [dock, setDock] = useState<Dock>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [byokOpen, setByokOpen] = useState(false);
  const [groupModal, setGroupModal] = useState<{ open: boolean; editing: AgentGroup | null }>({ open: false, editing: null });
  const [near, setNear] = useState<NearTarget>(null);
  const [memory, setMemory] = useState<{ open: boolean; tab: RailTab; nonce: number }>({ open: false, tab: "decisions", nonce: 0 });
  const [decisionRef, setDecisionRef] = useState<string | null>(null);
  const [extractOpen, setExtractOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [inspector, setInspector] = useState<{ open: boolean; traceId: string | null }>({ open: false, traceId: null });
  const [storyOpen, setStoryOpen] = useState(false);
  const [capture, setCapture] = useState(false);

  // localStorage does not exist during SSR, so identity and the BYOK config
  // can only be read once we are on the client.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMe(loadIdentity());
    setByok(loadByok());
    setCapture(new URLSearchParams(window.location.search).has("capture"));
  }, []);

  const api = useRoom(slug);
  const bots = useBots(api.room?.id ?? null);

  // What each bot character in the room is doing right now.
  const botsBusy = useMemo(
    () => new Set(bots.runs.filter((r) => r.status === "running").map((r) => r.bot_id)),
    [bots.runs],
  );
  const botsWaiting = useMemo(() => new Set(bots.pending.map((p) => p.bot.id)), [bots.pending]);

  const openBot = useCallback((botId: string) => setDock({ kind: "bots", botId }), []);

  // Private groups are hidden from everyone but their owner, in the interface only.
  const visibleGroups = useMemo(
    () => api.groups.filter((g) => g.acl !== "private" || !g.owner_key || g.owner_key === me?.id),
    [api.groups, me?.id],
  );

  const focusedGroup = useMemo(
    () => (dock?.kind === "group" ? visibleGroups.find((g) => g.id === dock.id) ?? null : null),
    [dock, visibleGroups],
  );
  const activeThread = api.threads.find((t) => t.id === activeThreadId) ?? null;

  const presenceState = useMemo(
    () => ({
      activeThreadId: activeThread?.id ?? null,
      activeThreadTitle: activeThread?.title ?? null,
      activeGroupName: focusedGroup?.name ?? null,
      typing,
    }),
    [activeThread?.id, activeThread?.title, focusedGroup?.name, typing],
  );

  const fallbackMe: Identity = me ?? { id: "loading", name: "You", accent: "violet" };
  const { peers, peersRef, connected, move, stats } = usePresence(api.room?.id ?? null, fallbackMe, presenceState);
  const focusedPeer: Peer | null = dock?.kind === "peer" ? peers.find((p) => p.id === dock.id) ?? null : null;

  /* ── What the room shows about memory ─────────────────────────────── */

  const memoryStats = useMemo(() => {
    const replaced = new Set(api.edges.filter((e) => e.confirmed && e.type === "supersedes").map((e) => e.to_id));
    const reviewed = api.decisions.filter((d) => d.status !== "candidate" && d.status !== "rejected");
    return {
      spines: reviewed.map((d) => (replaced.has(d.id) ? ("old" as const) : ("in" as const))),
      inForce: reviewed.filter((d) => !replaced.has(d.id)).length,
      total: reviewed.length,
      review: api.decisions.filter((d) => d.status === "candidate").length + api.edges.filter((e) => !e.confirmed).length,
    };
  }, [api.decisions, api.edges]);

  /* ── Actions ──────────────────────────────────────────────────────── */

  const openGroup = useCallback(
    (g: AgentGroup, threadId?: string) => {
      setDock({ kind: "group", id: g.id });
      const inGroup = api.threads.filter((t) => t.group_id === g.id);
      setActiveThreadId(threadId ?? inGroup[inGroup.length - 1]?.id ?? null);
    },
    [api.threads],
  );

  const openPeer = useCallback((p: Peer) => setDock({ kind: "peer", id: p.id }), []);

  const openMemory = useCallback((tab: RailTab) => setMemory((m) => ({ open: true, tab, nonce: m.nonce + 1 })), []);

  const renameCompany = useCallback(async () => {
    const current = api.room?.name ?? "";
    const next = window.prompt("Company name — this is the fictional demo company, not a real one.", current)?.trim();
    if (!next || next === current) return;
    try {
      await api.renameRoom(next);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not rename the company.");
    }
  }, [api]);

  const openZone = useCallback(
    (z: ZoneId) => {
      if (z === "library" || z === "board") openMemory("decisions");
      else if (z === "review") openMemory("review");
      else if (z === "pinned") openMemory("pinned");
      else if (z === "lounge") setStoryOpen(true);
      else if (z === "inspector") setInspector({ open: true, traceId: null });
      else if (z === "reception") setGroupModal({ open: true, editing: null });
      else if (z === "sign") void renameCompany();
    },
    [openMemory, renameCompany],
  );

  const joinPeerThread = useCallback(
    (threadId: string) => {
      const t = api.threads.find((x) => x.id === threadId);
      if (!t) return;
      const g = api.groups.find((x) => x.id === t.group_id);
      if (g) setDock({ kind: "group", id: g.id });
      setActiveThreadId(threadId);
    },
    [api.threads, api.groups],
  );

  const onFeed = useCallback(
    (a: FeedAction) => {
      if (a.kind === "group") {
        const g = visibleGroups.find((x) => x.id === a.groupId);
        if (g) openGroup(g, a.threadId);
      } else if (a.kind === "decision") setDecisionRef(a.ref);
      else if (a.kind === "trace") setInspector({ open: true, traceId: a.traceId });
      else openMemory("review");
    },
    [visibleGroups, openGroup, openMemory],
  );

  const saveGroup = useCallback(
    async (d: GroupDraft) => {
      if (groupModal.editing) {
        await api.updateGroup(groupModal.editing.id, {
          ...d,
          owner_key: d.acl === "private" ? groupModal.editing.owner_key || me?.id || "" : groupModal.editing.owner_key,
        });
      } else {
        // New groups take the next free desk cluster in the HQ.
        const g = await api.createGroup({ ...d, owner_key: d.acl === "private" ? me?.id ?? "" : "" });
        if (g) openGroup(g);
      }
    },
    [api, groupModal.editing, openGroup, me?.id],
  );

  /* ── Guards ───────────────────────────────────────────────────────── */

  if (!supabaseConfigured)
    return (
      <Fatal
        title="Supabase is not configured"
        body="Copy .env.example to .env.local, fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then restart the dev server."
      />
    );
  if (!me) return <Booting />;
  if (api.status === "error") return <Fatal title="Could not open the room" body={api.error ?? "Unknown error."} />;

  const resolved = resolveKey(byok);
  const openedDecision = decisionRef ? api.decisions.find((d) => d.ref === decisionRef) ?? null : null;
  const nearLabel =
    near?.kind === "group"
      ? near.group.name
      : near?.kind === "bot"
        ? `${near.bot.avatar} ${near.bot.name}`
        : near?.kind === "zone"
          ? ZONE_NAME[near.zone]
          : null;

  return (
    <div className="relative h-dvh w-full overflow-hidden" style={{ background: "var(--bg)" }}>
      {!capture && <TipLayer />}
      {api.status === "ready" && (
        <HQ
          me={me}
          peersRef={peersRef}
          peers={peers}
          groups={visibleGroups}
          bots={bots.bots}
          botsBusy={botsBusy}
          botsWaiting={botsWaiting}
          roomName={api.room?.name ?? slug}
          tagline={api.isDemo ? "shared memory · everyone in the room" : "shared company memory"}
          inForce={memoryStats.inForce}
          decisionTotal={memoryStats.total}
          reviewCount={memoryStats.review}
          pinnedCount={api.notes.length}
          spines={memoryStats.spines}
          health={{ presence: connected, db: api.dbChannelState }}
          traces={api.traces}
          messages={api.messages}
          threads={api.threads}
          focusedGroupId={focusedGroup?.id ?? null}
          selfThreadTitle={activeThread?.title ?? null}
          leftInset={memory.open ? 374 : 0}
          rightInset={dock ? 444 : 0}
          onMove={move}
          onOpenGroup={openGroup}
          onOpenBot={openBot}
          onOpenPeer={openPeer}
          onOpenZone={openZone}
          onNear={setNear}
        />
      )}

      {!capture && (
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3">
        <div className="panel pointer-events-auto a-rise flex items-center gap-3 rounded-xl py-1.5 pl-2 pr-3">
          <Logo size={30} />
          <div className="leading-none">
            <button
              type="button"
              onClick={() => void renameCompany()}
              data-tip="Rename the fictional demo company. Seed notes that mention the old name update too, live for everyone in the room."
              className="sign max-w-[180px] truncate whitespace-nowrap text-left sm:max-w-none"
              style={{ fontSize: 12.5, letterSpacing: ".06em", color: "var(--text)" }}
            >
              {api.room?.name ?? "…"}
            </button>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="dot" style={{ background: connected ? "var(--green)" : "var(--amber)" }} />
              <span className="mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>
                {connected ? `${peers.length} in the room` : "connecting…"}
              </span>
            </div>
          </div>
          {peers.length > 0 && (
            <>
              <div className="h-7 w-px" style={{ background: "var(--line)" }} />
              <div className="flex -space-x-1.5">
                {peers.slice(0, 5).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => p.id !== me.id && openPeer(p)}
                    data-tip={p.id === me.id ? `${p.name} (you)` : `${p.name}: see the thread they are looking at`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold transition-transform hover:z-10 hover:-translate-y-0.5"
                    style={{ background: tone(p.accent).base, color: "var(--on-accent)", border: "2px solid var(--panel-solid)" }}
                  >
                    {initials(p.name)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {api.isDemo && (
          <div
            className="panel pointer-events-auto a-rise hidden cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 lg:flex"
            data-tip={`${DEMO_DISCLAIMER} Click to rename.`}
            onClick={() => void renameCompany()}
          >
            <span className="dot" style={{ background: "var(--amber)" }} />
            <span className="text-[11.5px]" style={{ color: "var(--text-dim)" }}>
              Fictional · click to rename
            </span>
          </div>
        )}

        <div className="panel pointer-events-auto a-rise flex items-center gap-1.5 rounded-xl p-1.5">
          <button
            className="btn btn-sm"
            onClick={() => setStoryOpen(true)}
            data-tip="How this demo is meant to be evaluated"
            aria-pressed={storyOpen}
            style={storyOpen ? { borderColor: "rgba(var(--accent-rgb),.4)", color: "var(--violet)" } : undefined}
          >
            <Icon.Help size={12.5} />
            <span className="hidden lg:inline">How it works</span>
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setExtractOpen(true)}
            data-tip="Drop a PDF or notes. Extraction runs on this device."
          >
            <Icon.Upload size={12.5} />
            <span className="hidden lg:inline">Extract</span>
          </button>
          <button
            className="btn btn-sm"
            onClick={() => (memory.open ? setMemory((m) => ({ ...m, open: false })) : openMemory("decisions"))}
            aria-pressed={memory.open}
            data-tip="Decision library, review queue and pinned notes — the memory every agent reads"
            style={memory.open ? { borderColor: "rgba(var(--accent-rgb),.4)", color: "var(--violet)" } : undefined}
          >
            <Icon.Brain size={12.5} />
            <span className="hidden lg:inline">Memory</span>
            {memoryStats.review > 0 && (
              <span className="mono rounded px-1" style={{ fontSize: 10, background: "rgba(var(--amber-rgb),.16)", color: "var(--amber)" }}>
                {memoryStats.review}
              </span>
            )}
          </button>
          <button className="btn btn-sm" onClick={() => setInspector({ open: true, traceId: null })} data-tip="Run health checks and inspect traces — evidence the memory layer works">
            <Icon.Pulse size={12.5} />
            <span className="hidden lg:inline">Inspector</span>
            {api.traces.some((t) => t.status === "running") && <span className="dot" style={{ background: "var(--amber)" }} />}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setDock((d) => (d?.kind === "bots" ? null : { kind: "bots", botId: null }))}
            aria-pressed={dock?.kind === "bots"}
            data-tip="Bots take a task rather than a conversation: they use tools and stop for you on anything guarded."
            style={dock?.kind === "bots" ? { borderColor: "rgba(var(--accent-rgb),.4)", color: "var(--violet)" } : undefined}
          >
            <Icon.Play size={12} />
            <span className="hidden lg:inline">Bots</span>
            {bots.pending.length > 0 ? (
              <span className="mono rounded px-1" style={{ fontSize: 10, background: "rgba(var(--amber-rgb),.16)", color: "var(--amber)" }}>
                {bots.pending.length}
              </span>
            ) : (
              bots.runs.some((r) => r.status === "running") && <span className="dot" style={{ background: "var(--amber)" }} />
            )}
          </button>
          <CopyButton label="Invite" />
          <button
            className="btn btn-sm"
            onClick={() => setByokOpen(true)}
            data-tip={resolved ? (resolved.demo ? `${LOCKED_KIRA_LABEL} — locked for this demo.` : `Using ${resolved.providerLabel}.`) : "Add a key to chat. Dry runs work without one."}
            style={resolved && !resolved.demo ? undefined : resolved?.demo ? undefined : { color: "var(--amber)", borderColor: "rgba(var(--amber-rgb),.4)", background: "rgba(var(--amber-rgb),.08)" }}
          >
            <Icon.Key size={12.5} />
            <span className="hidden md:inline">{resolved ? resolved.providerLabel : "Add key"}</span>
          </button>
          <button
            className="flex items-center gap-1.5 rounded-[7px] px-1.5 py-1 transition-colors hover:bg-[rgba(var(--ink-rgb),0.05)]"
            onClick={() => {
              const name = window.prompt("Your display name", me.name)?.trim();
              if (name) {
                const next = { ...me, name };
                setMe(next);
                saveIdentity(next);
              }
            }}
            data-tip="Change the name other people in the room see on you"
          >
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full text-[9.5px] font-bold"
              style={{ background: tone(me.accent).base, color: "var(--on-accent)" }}
            >
              {initials(me.name)}
            </span>
            <span className="hidden text-[12px] font-medium 2xl:inline" style={{ color: "var(--text-dim)" }}>
              {me.name}
            </span>
          </button>
        </div>
      </header>
      )}
      {memory.open && (
        <aside className="panel a-slide-l absolute bottom-3 left-3 top-[70px] z-20 flex w-[360px] flex-col overflow-hidden rounded-2xl">
          <MemoryRail
            key={memory.nonce}
            api={api}
            me={me}
            initialTab={memory.tab}
            onClose={() => setMemory((m) => ({ ...m, open: false }))}
            onOpenDecision={setDecisionRef}
            onOpenGraph={() => setGraphOpen(true)}
            onOpenExtract={() => setExtractOpen(true)}
          />
        </aside>
      )}

      {/* Right: the group you walked into, or the teammate you clicked. */}
      {dock && (
        <aside className="panel a-slide absolute bottom-3 right-3 top-[70px] z-20 flex w-[430px] flex-col overflow-hidden rounded-2xl">
          {dock.kind === "bots" ? (
            <BotsPanel
              key={dock.botId ?? "roster"}
              api={bots}
              groups={visibleGroups}
              me={me}
              wireKey={resolved ? { baseUrl: resolved.baseUrl, apiKey: resolved.apiKey, model: resolved.model } : null}
              httpEnabled={HTTP_ENABLED()}
              sandboxEnabled={SANDBOX_ENABLED()}
              initialBotId={dock.botId}
              onClose={() => setDock(null)}
              onOpenByok={() => setByokOpen(true)}
            />
          ) : focusedGroup ? (
            <ChatPanel
              group={focusedGroup}
              api={api}
              me={me}
              byok={byok}
              peers={peers}
              activeThreadId={activeThreadId}
              setActiveThreadId={setActiveThreadId}
              onOpenByok={() => setByokOpen(true)}
              onEditGroup={() => setGroupModal({ open: true, editing: focusedGroup })}
              onClose={() => {
                setDock(null);
                setActiveThreadId(null);
              }}
              setTyping={setTyping}
              onByokChange={(c) => {
                setByok(c);
                saveByok(c);
              }}
              onOpenDecision={setDecisionRef}
              onOpenTrace={(id) => setInspector({ open: true, traceId: id })}
              onOpenExtract={() => setExtractOpen(true)}
              onOpenGroup={(gid, tid) => {
                const g = api.groups.find((x) => x.id === gid);
                if (g) openGroup(g, tid);
              }}
            />
          ) : focusedPeer ? (
            <PeerCard
              peer={focusedPeer}
              onJoinThread={joinPeerThread}
              onClose={() => setDock(null)}
              recent={
                focusedPeer.activeThreadId
                  ? api.messagesFor(focusedPeer.activeThreadId).slice(-3)
                  : []
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-6 text-center">
              <p className="h-sub">That teammate just left the room.</p>
            </div>
          )}
        </aside>
      )}

      {!capture && !memory.open && api.status === "ready" && <ActivityFeed api={api} onAction={onFeed} />}

      {/* Movement and "use this" hint. */}
      {!capture && (
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
        <div className="panel pointer-events-auto a-rise flex items-center gap-2 rounded-full py-1.5 pl-2.5 pr-3">
          {nearLabel ? (
            <>
              <Key>E</Key>
              <span className="text-[12px]" style={{ color: "var(--text-dim)" }}>
                open <strong style={{ color: "var(--text)" }}>{nearLabel}</strong>
              </span>
            </>
          ) : (
            <>
              <Key>W</Key>
              <Key>A</Key>
              <Key>S</Key>
              <Key>D</Key>
              <span className="text-[12px]" style={{ color: "var(--text-faint)" }} data-tip="WASD is screen-relative: W walks up the screen. Click any labelled thing, or the floor.">
                or click the floor to walk · click anything labelled
              </span>
            </>
          )}
        </div>
      </div>
      )}

      {api.status === "loading" && <Booting overlay />}

      {inspector.open && (
        <Inspector
          api={api}
          slug={slug}
          connected={connected}
          peers={peers}
          resolved={resolved}
          presenceStats={stats}
          initialTraceId={inspector.traceId}
          onClose={() => setInspector({ open: false, traceId: null })}
          onOpenDecision={setDecisionRef}
        />
      )}
      {graphOpen && <GraphModal decisions={api.decisions} edges={api.edges} onClose={() => setGraphOpen(false)} onOpenDecision={setDecisionRef} />}
      {extractOpen && <ExtractModal api={api} me={me} byok={byok} onClose={() => setExtractOpen(false)} onOpenByok={() => setByokOpen(true)} />}
      {openedDecision && (
        <DecisionModal key={openedDecision.id} decision={openedDecision} api={api} me={me} onClose={() => setDecisionRef(null)} onOpenDecision={setDecisionRef} />
      )}
      {byokOpen && (
        <ByokModal
          open
          onClose={() => setByokOpen(false)}
          config={byok}
          onChange={(c) => {
            setByok(c);
            saveByok(c);
          }}
        />
      )}
      {groupModal.open && (
        <GroupModal
          key={groupModal.editing?.id ?? "new-group"}
          open
          existing={groupModal.editing}
          onClose={() => setGroupModal({ open: false, editing: null })}
          onSave={saveGroup}
          onDelete={
            groupModal.editing
              ? () => {
                  api.removeGroup(groupModal.editing!.id);
                  setDock(null);
                }
              : undefined
          }
        />
      )}
      {storyOpen && (
        <HowItWorks
          company={api.room?.name ?? "this company"}
          onClose={() => setStoryOpen(false)}
          onOpenInspector={() => {
            setStoryOpen(false);
            setInspector({ open: true, traceId: null });
          }}
          onOpenClaims={() => {
            setStoryOpen(false);
            const g = visibleGroups.find((x) => /claims/i.test(x.name));
            if (g) openGroup(g);
          }}
          onOpenByok={() => {
            setStoryOpen(false);
            setByokOpen(true);
          }}
        />
      )}
    </div>
  );
}

/* ── Small pieces ─────────────────────────────────────────────────────── */

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      className="flex h-5 min-w-[20px] items-center justify-center rounded px-1 text-[10px] font-bold"
      style={{
        background: "var(--panel-solid)",
        border: "1px solid var(--line-strong)",
        borderBottomWidth: 2,
        color: "var(--text-dim)",
        fontFamily: "var(--face-display)",
      }}
    >
      {children}
    </kbd>
  );
}

/** A tiny isometric desk block: the HQ in one glyph. */
export { Logo } from "./Logo";

function Booting({ overlay = false }: { overlay?: boolean }) {
  return (
    <div
      className={`${overlay ? "absolute" : "fixed"} inset-0 z-30 flex items-center justify-center`}
      style={{ background: overlay ? "rgba(242,236,224,.86)" : "var(--bg)" }}
    >
      <div className="a-fade flex flex-col items-center gap-3">
        <Logo size={40} />
        <div className="flex items-center gap-2">
          <span className="spinner" />
          <span className="text-[12.5px]" style={{ color: "var(--text-dim)" }}>
            Opening the office…
          </span>
        </div>
      </div>
    </div>
  );
}

function Fatal({ title, body }: { title: string; body: string }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center p-8" style={{ background: "var(--bg)" }}>
      <div className="panel a-pop max-w-[440px] rounded-2xl p-6">
        <div className="mb-3 flex items-center gap-2.5">
          <Logo size={28} />
          <h1 className="h-title">{title}</h1>
        </div>
        <p className="h-sub">{body}</p>
      </div>
    </div>
  );
}
