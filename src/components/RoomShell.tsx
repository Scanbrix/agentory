"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useRecent, type FeedAction } from "./ActivityFeed";
import HowItWorks from "./HowItWorks";
import { Logo } from "./Logo";
import Roster from "./Roster";
import AskBar, { type AskTarget } from "./AskBar";
import AddMenu, { InviteModal } from "./AddMenu";
import CharacterModal from "./CharacterModal";
import { PersonFace } from "./Faces";
import { CopyButton, Icon, TipLayer } from "./ui";
import { useRoom } from "@/lib/useRoom";
import { useBots } from "@/lib/useBots";
import { usePresence } from "@/lib/usePresence";
import { loadIdentity, saveIdentity, identityExists, type Identity } from "@/lib/identity";
import { EMPTY_BYOK, loadByok, resolveKey, saveByok, type ByokConfig } from "@/lib/byok";
import { LOCKED_KIRA_LABEL } from "@/lib/model";
import { supabaseConfigured } from "@/lib/supabase";
import { HTTP_ENABLED, SANDBOX_ENABLED } from "@/lib/bots/catalog";
import { DEMO_DISCLAIMER } from "@/lib/demo";
import { officeNow } from "@/lib/activity";
import { lookFromSeed } from "@/lib/look";
import type { ZoneId } from "@/lib/hq/layout";
import type { AgentGroup, Peer } from "@/lib/types";

type Dock =
  | { kind: "group"; id: string }
  | { kind: "office" }
  | { kind: "peer"; id: string }
  | { kind: "bots"; botId: string | null }
  | null;

const ZONE_NAME: Record<ZoneId, string> = {
  library: "team knowledge",
  review: "the review desk",
  inspector: "the inspector",
  pinned: "team notes",
  board: "the decisions board",
  reception: "reception",
  lounge: "how it works",
  sign: "the company name",
};

const ROSTER_INSET = 320;
const MEMORY_INSET = 374;
const DOCK_INSET = 444;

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
  const [listOpen, setListOpen] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [botCreateNonce, setBotCreateNonce] = useState(0);
  const [seedAsk, setSeedAsk] = useState<{ text: string; groupId: string | null; agentName?: string; n: number } | null>(null);
  const [lookOpen, setLookOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState<false | "person" | "huddle">(false);

  // localStorage does not exist during SSR, so identity and the BYOK config
  // can only be read once we are on the client.
  useEffect(() => {
    const firstVisit = !identityExists();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMe(loadIdentity());
    setByok(loadByok());
    setCapture(new URLSearchParams(window.location.search).has("capture"));
    if (window.innerWidth < 1100) setListOpen(false);
    if (firstVisit) setLookOpen(true);
  }, []);

  const api = useRoom(slug);
  const bots = useBots(api.room?.id ?? null);
  const recent = useRecent(api);

  const openBot = useCallback((botId: string) => setDock({ kind: "bots", botId }), []);

  // Private groups are hidden from everyone but their owner, in the interface only.
  const visibleGroups = useMemo(
    () => api.groups.filter((g) => g.acl !== "private" || !g.owner_key || g.owner_key === me?.id),
    [api.groups, me?.id],
  );

  const activityList = useMemo(
    () =>
      officeNow({
        groups: visibleGroups,
        traces: api.traces,
        bots: bots.bots,
        runs: bots.runs,
        pending: bots.pending,
      }),
    [visibleGroups, api.traces, bots.bots, bots.runs, bots.pending],
  );
  const activity = useMemo(() => new Map(activityList.map((a) => [a.id, a])), [activityList]);

  const focusedGroup = useMemo(
    () => (dock?.kind === "group" ? visibleGroups.find((g) => g.id === dock.id) ?? null : null),
    [dock, visibleGroups],
  );
  const activeThread = api.threads.find((t) => t.id === activeThreadId) ?? null;

  const presenceState = useMemo(
    () => ({
      activeThreadId: activeThread?.id ?? null,
      activeThreadTitle: activeThread?.title ?? null,
      activeGroupName: focusedGroup?.name ?? (dock?.kind === "office" ? "Office" : null),
      typing,
    }),
    [activeThread?.id, activeThread?.title, focusedGroup?.name, dock?.kind, typing],
  );

  const fallbackMe: Identity = me ?? { id: "loading", name: "You", accent: "violet", look: lookFromSeed(1) };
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

  const renameSelf = useCallback(() => {
    setLookOpen(true);
  }, []);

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
        const g = await api.createGroup({ ...d, owner_key: d.acl === "private" ? me?.id ?? "" : "" });
        if (g) openGroup(g);
      }
    },
    [api, groupModal.editing, openGroup, me?.id],
  );

  const ask = useCallback(
    (target: AskTarget, text: string) => {
      if (target.kind === "office") {
        setDock({ kind: "office" });
        const existing = api.threads.filter((t) => t.group_id === null);
        setActiveThreadId(existing[existing.length - 1]?.id ?? null);
        setSeedAsk({ text, groupId: null, n: Date.now() });
        return;
      }
      openGroup(target.group);
      setSeedAsk({ text, groupId: target.group.id, agentName: target.agent?.name, n: Date.now() });
    },
    [api.threads, openGroup],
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

  const showRoster = !capture && listOpen && !memory.open && api.status === "ready";
  const showAsk = !capture && dock?.kind !== "group" && dock?.kind !== "office" && api.status === "ready";
  const leftInset = capture ? 0 : memory.open ? MEMORY_INSET : showRoster ? ROSTER_INSET : 0;
  const rightInset = !capture && dock ? DOCK_INSET : 0;
  const panelBottom = showAsk ? 108 : 12;

  return (
    <div className="relative h-dvh w-full overflow-hidden" style={{ background: "var(--studio)" }}>
      {!capture && <TipLayer />}
      {api.status === "ready" && (
        <HQ
          me={me}
          peersRef={peersRef}
          peers={peers}
          groups={visibleGroups}
          bots={bots.bots}
          activity={activity}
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
          leftInset={leftInset}
          rightInset={rightInset}
          onMove={move}
          onOpenGroup={openGroup}
          onOpenBot={openBot}
          onOpenPeer={openPeer}
          onOpenZone={openZone}
          onNear={setNear}
          onEditSelf={() => setLookOpen(true)}
        />
      )}

      {!capture && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3">
          <div className="panel pointer-events-auto a-rise flex items-center gap-2.5 rounded-2xl py-1.5 pl-2 pr-2">
            <Logo size={28} />
            <div className="min-w-0 leading-none">
              <button
                type="button"
                onClick={() => void renameCompany()}
                data-tip="Rename the company. Everyone in the office sees the new name."
                className="sign max-w-[200px] truncate whitespace-nowrap text-left sm:max-w-[280px]"
                style={{ fontSize: 15, letterSpacing: "-0.02em", color: "var(--text)" }}
              >
                {api.room?.name ?? "…"}
              </button>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="dot" style={{ background: connected ? "var(--green)" : "var(--amber)" }} />
                <span className="text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                  {connected ? `${peers.length} here` : "connecting…"}
                </span>
              </div>
            </div>
            {!listOpen && !memory.open && (
              <button
                className="btn btn-icon btn-ghost btn-sm"
                onClick={() => setListOpen(true)}
                aria-label="Show who’s in the office"
                data-tip="Who’s in the office"
              >
                <Icon.Sidebar size={15} />
              </button>
            )}
          </div>

          <div className="pointer-events-auto relative flex items-center gap-1.5">
            <div className="panel a-rise flex items-center gap-1 rounded-2xl p-1.5">
              <AddMenu
                onTeam={() => setGroupModal({ open: true, editing: null })}
                onBot={() => {
                  setDock({ kind: "bots", botId: null });
                  setBotCreateNonce((n) => n + 1);
                }}
                onInvite={() => setInviteOpen("person")}
                onHuddle={() => setInviteOpen("huddle")}
              />
              <CopyButton label="Share" icon="share" />
              <button
                className="btn btn-sm"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setDetailsOpen((o) => !o)}
                aria-expanded={detailsOpen}
                aria-haspopup="menu"
                data-tip="Knowledge, inspector, key, and how it works"
                style={detailsOpen ? { background: "rgba(var(--ink-rgb),.1)" } : undefined}
              >
                Details
                <Icon.ChevronDown size={12} className={detailsOpen ? "rotate-180" : undefined} />
              </button>
            </div>
            {detailsOpen && (
              <DetailsMenu
                reviewCount={memoryStats.review}
                botsPending={bots.pending.length}
                botsRunning={bots.runs.some((r) => r.status === "running")}
                tracesRunning={api.traces.some((t) => t.status === "running")}
                keyLabel={resolved ? (resolved.demo ? LOCKED_KIRA_LABEL : resolved.providerLabel) : "Add a key"}
                hasKey={!!resolved}
                isDemo={api.isDemo}
                me={me}
                onHow={() => {
                  setDetailsOpen(false);
                  setStoryOpen(true);
                }}
                onMemory={() => {
                  setDetailsOpen(false);
                  if (memory.open) setMemory((m) => ({ ...m, open: false }));
                  else openMemory("decisions");
                }}
                onExtract={() => {
                  setDetailsOpen(false);
                  setExtractOpen(true);
                }}
                onInspector={() => {
                  setDetailsOpen(false);
                  setInspector({ open: true, traceId: null });
                }}
                onBots={() => {
                  setDetailsOpen(false);
                  setDock((d) => (d?.kind === "bots" ? null : { kind: "bots", botId: null }));
                }}
                onByok={() => {
                  setDetailsOpen(false);
                  setByokOpen(true);
                }}
                onRenameCompany={() => {
                  setDetailsOpen(false);
                  void renameCompany();
                }}
                onRenameSelf={() => {
                  setDetailsOpen(false);
                  renameSelf();
                }}
                onClose={() => setDetailsOpen(false)}
              />
            )}
          </div>
        </header>
      )}

      {showRoster && (
        <aside
          className="panel a-slide-l absolute left-3 z-20 flex w-[300px] flex-col overflow-hidden rounded-2xl"
          style={{ top: 70, bottom: panelBottom }}
        >
          <Roster
            groups={visibleGroups}
            agents={activityList}
            peers={peers}
            meId={me.id}
            me={me}
            reviewCount={memoryStats.review}
            recent={recent}
            focusedGroupId={focusedGroup?.id ?? null}
            onOpenGroup={openGroup}
            onOpenBot={openBot}
            onOpenPeer={openPeer}
            onNewTeam={() => setGroupModal({ open: true, editing: null })}
            onNewBot={() => {
              setDock({ kind: "bots", botId: null });
              setBotCreateNonce((n) => n + 1);
            }}
            onOpenReview={() => openMemory("review")}
            onFeed={onFeed}
            onCollapse={() => setListOpen(false)}
            onEditSelf={() => setLookOpen(true)}
          />
        </aside>
      )}

      {memory.open && (
        <aside
          className="panel a-slide-l absolute left-3 z-20 flex w-[360px] flex-col overflow-hidden rounded-2xl"
          style={{ top: 70, bottom: panelBottom }}
        >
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

      {dock && (
        <aside
          className="panel a-slide absolute right-3 z-20 flex w-[430px] flex-col overflow-hidden rounded-2xl"
          style={{ top: 70, bottom: panelBottom }}
        >
          {dock.kind === "bots" ? (
            <BotsPanel
              key={`${dock.botId ?? "roster"}-${botCreateNonce}`}
              api={bots}
              groups={visibleGroups}
              me={me}
              wireKey={resolved ? { baseUrl: resolved.baseUrl, apiKey: resolved.apiKey, model: resolved.model } : null}
              httpEnabled={HTTP_ENABLED()}
              sandboxEnabled={SANDBOX_ENABLED()}
              initialBotId={dock.botId}
              createNonce={botCreateNonce}
              onClose={() => setDock(null)}
              onOpenByok={() => setByokOpen(true)}
            />
          ) : dock.kind === "office" || focusedGroup ? (
            <ChatPanel
              group={focusedGroup}
              api={api}
              me={me}
              byok={byok}
              peers={peers}
              activeThreadId={activeThreadId}
              setActiveThreadId={setActiveThreadId}
              onOpenByok={() => setByokOpen(true)}
              onEditGroup={() => focusedGroup && setGroupModal({ open: true, editing: focusedGroup })}
              onClose={() => {
                setDock(null);
                setActiveThreadId(null);
              }}
              setTyping={setTyping}
              onOpenDecision={setDecisionRef}
              onOpenTrace={(id) => setInspector({ open: true, traceId: id })}
              onOpenExtract={() => setExtractOpen(true)}
              onOpenGroup={(gid, tid) => {
                const g = api.groups.find((x) => x.id === gid);
                if (g) openGroup(g, tid);
              }}
              seedAsk={seedAsk}
              onSeedConsumed={() => setSeedAsk(null)}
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

      {showAsk && (
        <div
          className="pointer-events-none absolute z-20"
          style={{
            left: leftInset + 16,
            right: rightInset + 16,
            bottom: 12,
          }}
        >
          <AskBar
            groups={visibleGroups}
            nearLabel={nearLabel}
            hasKey={!!resolved}
            onAsk={ask}
            onNeedKey={() => setByokOpen(true)}
          />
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
      {lookOpen && (
        <CharacterModal
          me={me}
          onSave={(next) => {
            setMe(next);
            saveIdentity(next);
          }}
          onClose={() => setLookOpen(false)}
        />
      )}
      {inviteOpen && <InviteModal huddle={inviteOpen === "huddle"} onClose={() => setInviteOpen(false)} />}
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

function DetailsMenu({
  reviewCount,
  botsPending,
  botsRunning,
  tracesRunning,
  keyLabel,
  hasKey,
  isDemo,
  me,
  onHow,
  onMemory,
  onExtract,
  onInspector,
  onBots,
  onByok,
  onRenameCompany,
  onRenameSelf,
  onClose,
}: {
  reviewCount: number;
  botsPending: number;
  botsRunning: boolean;
  tracesRunning: boolean;
  keyLabel: string;
  hasKey: boolean;
  isDemo: boolean;
  me: Identity;
  onHow: () => void;
  onMemory: () => void;
  onExtract: () => void;
  onInspector: () => void;
  onBots: () => void;
  onByok: () => void;
  onRenameCompany: () => void;
  onRenameSelf: () => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  return (
    <div ref={root} className="chrome-menu a-pop absolute right-0 top-[calc(100%+8px)] w-[268px]" role="menu">
      <button role="menuitem" onClick={onHow}>
        <Icon.Help size={15} />
        How it works
      </button>
      <button role="menuitem" onClick={onMemory}>
        <Icon.Book size={15} />
        <span className="flex-1">Team knowledge</span>
        {reviewCount > 0 && (
          <span className="tnum rounded-full px-1.5 text-[11px] font-extrabold" style={{ background: "#f2a627", color: "#1c1405" }}>
            {reviewCount}
          </span>
        )}
      </button>
      <button role="menuitem" onClick={onExtract}>
        <Icon.Upload size={15} />
        Extract a document
      </button>
      <button role="menuitem" onClick={onInspector}>
        <Icon.Pulse size={15} />
        <span className="flex-1">Inspector</span>
        {tracesRunning && <span className="dot" style={{ background: "var(--amber)" }} />}
      </button>
      <button role="menuitem" onClick={onBots}>
        <Icon.Chip size={15} />
        <span className="flex-1">Task agents</span>
        {botsPending > 0 ? (
          <span className="tnum rounded-full px-1.5 text-[11px] font-extrabold" style={{ background: "#f2a627", color: "#1c1405" }}>
            {botsPending}
          </span>
        ) : (
          botsRunning && <span className="dot" style={{ background: "var(--amber)" }} />
        )}
      </button>
      <div className="sep" />
      <button role="menuitem" onClick={onByok}>
        <Icon.Key size={15} />
        <span className="flex-1">{hasKey ? keyLabel : "Add a key to chat"}</span>
      </button>
      <button role="menuitem" onClick={onRenameCompany}>
        <Icon.Edit size={15} />
        Rename company
      </button>
      <button role="menuitem" onClick={onRenameSelf}>
        <PersonFace name={me.name} accent={me.accent} look={me.look} size={22} />
        <span className="min-w-0 flex-1 truncate text-left">Change look · {me.name}</span>
      </button>
      {isDemo && (
        <p className="px-2.5 pb-1.5 pt-1 text-[11px] leading-snug" style={{ color: "var(--text-faint)" }}>
          {DEMO_DISCLAIMER}
        </p>
      )}
    </div>
  );
}

export { Logo } from "./Logo";

function Booting({ overlay = false }: { overlay?: boolean }) {
  return (
    <div
      className={`${overlay ? "absolute" : "fixed"} inset-0 z-30 flex items-center justify-center`}
      style={{ background: overlay ? "rgba(235,234,230,.86)" : "var(--studio)" }}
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
    <div className="fixed inset-0 flex items-center justify-center p-8" style={{ background: "var(--studio)" }}>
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
