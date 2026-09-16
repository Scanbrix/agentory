"use client";

import { useMemo, useState } from "react";
import type { AgentGroup, Peer } from "@/lib/types";
import type { Identity } from "@/lib/identity";
import type { AgentNow } from "@/lib/activity";
import { byAttention } from "@/lib/activity";
import { tone } from "@/lib/palette";
import { AgentFace, PersonFace, Thinking } from "./Faces";
import { RecentList, type FeedAction, type FeedEntry } from "./ActivityFeed";
import { Icon } from "./ui";

/**
 * "In the office": everyone in the room, agents first, each with what they
 * are doing in plain words. The list and the floor are the same space:
 * a row opens the desk it describes.
 */
export default function Roster({
  groups,
  agents,
  peers,
  meId,
  reviewCount,
  recent,
  focusedGroupId,
  onOpenGroup,
  onOpenBot,
  onOpenPeer,
  onNewTeam,
  onNewBot,
  onOpenReview,
  onFeed,
  onCollapse,
  me,
  onEditSelf,
}: {
  groups: AgentGroup[];
  agents: AgentNow[];
  peers: Peer[];
  meId: string;
  me?: Identity;
  reviewCount: number;
  recent: FeedEntry[];
  focusedGroupId: string | null;
  onOpenGroup: (g: AgentGroup) => void;
  onOpenBot: (botId: string) => void;
  onOpenPeer: (p: Peer) => void;
  onNewTeam: () => void;
  onNewBot: () => void;
  onOpenReview: () => void;
  onFeed: (a: FeedAction) => void;
  onCollapse: () => void;
  onEditSelf?: () => void;
}) {
  const [tab, setTab] = useState<"now" | "recent">("now");
  const working = agents.filter((a) => a.state === "busy").length;
  const waiting = agents.filter((a) => a.state === "waiting");
  const bots = useMemo(() => agents.filter((a) => a.kind === "bot").sort(byAttention), [agents]);
  const others = peers.filter((p) => p.id !== meId);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-2 px-4 pb-2 pt-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="sign" style={{ fontSize: 17 }}>
            In the office
          </h2>
          <p className="mt-0.5 text-[12px]" style={{ color: "var(--text-faint)" }}>
            {working ? (
              <span style={{ color: "var(--violet-hi)", fontWeight: 600 }}>
                {working} agent{working === 1 ? "" : "s"} working
              </span>
            ) : (
              "All agents free"
            )}
            {" · "}
            {peers.length} {peers.length === 1 ? "person" : "people"} here
          </p>
        </div>
        <button className="btn btn-icon btn-ghost btn-sm" onClick={onCollapse} aria-label="Hide the list" data-tip="Hide the list">
          <Icon.Sidebar size={15} />
        </button>
      </header>

      <div className="mx-4 mb-1 flex gap-1 rounded-full p-1" style={{ background: "rgba(var(--ink-rgb),.05)" }} role="tablist">
        {(
          [
            ["now", "Now"],
            ["recent", "Recent"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className="flex-1 rounded-full py-1 text-[12px] font-semibold transition-all"
            style={{
              background: tab === k ? "#fff" : "transparent",
              color: tab === k ? "var(--text)" : "var(--text-faint)",
              boxShadow: tab === k ? "0 1px 3px rgba(22,22,40,.12)" : "none",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "recent" ? (
        <div className="scroll min-h-0 flex-1 px-2 pb-3 pt-2">
          <RecentList entries={recent} onAction={onFeed} />
        </div>
      ) : (
        <div className="scroll min-h-0 flex-1 px-2 pb-3">
          {(waiting.length > 0 || reviewCount > 0) && (
            <Section title="Needs you">
              {waiting.map((a) => (
                <Row key={a.id} now={a} onClick={() => a.botId && onOpenBot(a.botId)} />
              ))}
              {reviewCount > 0 && (
                <button
                  className="flex w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left transition-colors hover:bg-[rgba(var(--amber-rgb),0.1)]"
                  onClick={onOpenReview}
                >
                  <span
                    className="tnum flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold"
                    style={{ background: "#f2a627", color: "#1c1405" }}
                  >
                    {reviewCount}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold">Check new team knowledge</span>
                    <span className="block text-[12px]" style={{ color: "var(--text-faint)" }}>
                      Agents can’t use it until someone approves
                    </span>
                  </span>
                </button>
              )}
            </Section>
          )}

          {groups.map((g) => {
            const t = tone(g.accent);
            const mine = agents.filter((a) => a.kind === "agent" && a.groupId === g.id);
            return (
              <Section
                key={g.id}
                title={g.name}
                swatch={t.base}
                active={focusedGroupId === g.id}
                action={
                  <button className="btn btn-ghost btn-sm" onClick={() => onOpenGroup(g)} style={{ height: 24, padding: "0 9px" }}>
                    Talk
                  </button>
                }
              >
                {mine.map((a) => (
                  <Row key={a.id} now={a} onClick={() => onOpenGroup(g)} />
                ))}
              </Section>
            );
          })}

          <Section
            title="Task agents"
            action={
              <button className="btn btn-ghost btn-sm" onClick={onNewBot} style={{ height: 24, padding: "0 9px" }}>
                <Icon.Plus size={12} />
                New
              </button>
            }
          >
            {bots.length ? (
              bots.map((a) => <Row key={a.id} now={a} onClick={() => a.botId && onOpenBot(a.botId)} />)
            ) : (
              <p className="px-2 pb-1 text-[12px] leading-snug" style={{ color: "var(--text-faint)" }}>
                Agents that take a job, use tools and ask before anything risky.
              </p>
            )}
          </Section>

          <Section title="People">
            {me && onEditSelf && (
              <button
                className="flex w-full items-center gap-3 rounded-[14px] px-2 py-1.5 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.045)]"
                onClick={onEditSelf}
              >
                <PersonFace name={me.name} accent={me.accent} look={me.look} size={28} ring="var(--ink)" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">You · {me.name}</span>
                  <span className="block truncate text-[12px]" style={{ color: "var(--text-faint)" }}>
                    Change how you look
                  </span>
                </span>
              </button>
            )}
            {others.map((p) => (
              <button
                key={p.id}
                className="flex w-full items-center gap-3 rounded-[14px] px-2 py-1.5 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.045)]"
                onClick={() => onOpenPeer(p)}
              >
                <PersonFace name={p.name} accent={p.accent} look={p.look} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{p.name}</span>
                  <span className="block truncate text-[12px]" style={{ color: "var(--text-faint)" }}>
                    {p.activeThreadTitle
                      ? `${p.typing ? "Typing in" : "In"} ${p.activeGroupName ?? "a chat"} · ${p.activeThreadTitle}`
                      : "Walking around"}
                  </span>
                </span>
              </button>
            ))}
          </Section>

          <button
            className="mx-2 mt-3 flex w-[calc(100%-16px)] items-center justify-center gap-2 rounded-[14px] py-2.5 text-[12.5px] font-semibold transition-colors hover:bg-[rgba(var(--ink-rgb),0.05)]"
            style={{ color: "var(--text-dim)", boxShadow: "inset 0 0 0 1.5px rgba(var(--ink-rgb),.1)" }}
            onClick={onNewTeam}
          >
            <Icon.Plus size={13} />
            New agent team
          </button>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  swatch,
  action,
  active,
  children,
}: {
  title: string;
  swatch?: string;
  action?: React.ReactNode;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-3">
      <div className="flex h-7 items-center gap-2 px-2">
        {swatch && <span className="h-2 w-2 rounded-full" style={{ background: swatch }} />}
        <span className="text-[12px] font-bold" style={{ color: active ? "var(--text)" : "var(--text-dim)" }}>
          {title}
        </span>
        <span className="ml-auto">{action}</span>
      </div>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

function Row({ now, onClick }: { now: AgentNow; onClick: () => void }) {
  const busy = now.state === "busy";
  const waiting = now.state === "waiting";
  return (
    <button
      className="group flex w-full items-center gap-3 rounded-[14px] px-2 py-1.5 text-left transition-colors hover:bg-[rgba(var(--ink-rgb),0.045)]"
      onClick={onClick}
      style={busy ? { background: "rgba(var(--accent-rgb),.07)" } : waiting ? { background: "rgba(var(--amber-rgb),.1)" } : undefined}
    >
      <AgentFace accent={now.accent} state={now.state} avatar={now.avatar} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold">{now.name}</span>
          {busy && <Thinking />}
        </span>
        <span
          className="block truncate text-[12px]"
          style={{ color: waiting ? "var(--amber)" : busy ? "var(--violet-hi)" : "var(--text-faint)" }}
          title={now.doing ?? now.role}
        >
          {now.doing ?? (now.role || "Ready")}
        </span>
      </span>
    </button>
  );
}
