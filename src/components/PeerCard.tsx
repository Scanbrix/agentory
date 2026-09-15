"use client";

import type { Message, Peer } from "@/lib/types";
import { tone, glowAt } from "@/lib/palette";
import { initials } from "@/lib/identity";
import { Empty, Icon } from "./ui";

/**
 * Clicking a teammate's avatar. The point of the product in one panel: you can
 * see which agent thread they are in, and step straight into it.
 */
export default function PeerCard({
  peer,
  onJoinThread,
  onClose,
  recent,
}: {
  peer: Peer;
  onJoinThread: (threadId: string) => void;
  onClose: () => void;
  recent: Message[];
}) {
  const tn = tone(peer.accent);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2.5 px-3.5 pb-3 pt-3.5">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold"
          style={{
            background: `linear-gradient(180deg, ${tn.hi}, ${tn.base})`,
            color: "var(--on-accent)",
            boxShadow: `0 0 0 3px ${glowAt(peer.accent, 0.16)}`,
          }}
        >
          {initials(peer.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="h-title truncate">{peer.name}</h2>
          <div className="mt-1 flex items-center gap-1.5">
            <span className="dot" style={{ background: "var(--green)" }} />
            <span className="text-[11.5px]" style={{ color: "var(--text-dim)" }}>
              In the room
            </span>
          </div>
        </div>
        <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
          <Icon.Close size={14} />
        </button>
      </header>

      <div className="scroll min-h-0 flex-1 px-3.5 pb-3">
        {peer.activeThreadId && peer.activeThreadTitle ? (
          <>
            <div className="label mb-2">Currently reading</div>
            <div
              className="a-rise rounded-xl p-3.5"
              style={{
                background: `linear-gradient(180deg, ${glowAt(peer.accent, 0.14)}, rgba(var(--ink-rgb),.02))`,
                border: `1px solid ${glowAt(peer.accent, 0.34)}`,
              }}
            >
              {peer.activeGroupName && (
                <div className="mb-1.5 flex items-center gap-1.5">
                  <Icon.Users size={11.5} />
                  <span className="text-[11px] font-medium" style={{ color: tn.ink }}>
                    {peer.activeGroupName}
                  </span>
                </div>
              )}
              <div className="text-[13px] font-medium leading-snug" style={{ color: "var(--text)" }}>
                {peer.activeThreadTitle}
              </div>
              {recent.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {recent.map((m) => (
                    <li key={m.id} className="text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                      <span className="font-medium" style={{ color: "var(--text)" }}>
                        {m.role === "assistant" ? m.agent_name ?? "Agent" : m.author_name}:
                      </span>{" "}
                      {m.content.slice(0, 180)}
                      {m.content.length > 180 ? "…" : ""}
                    </li>
                  ))}
                </ul>
              )}
              {peer.typing && (
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="spinner" />
                  <span className="text-[11px]" style={{ color: "var(--text-dim)" }}>
                    An agent is answering…
                  </span>
                </div>
              )}
              <button
                className="btn btn-sm btn-primary mt-3 w-full"
                onClick={() => onJoinThread(peer.activeThreadId!)}
              >
                <Icon.Eye size={12.5} />
                Open this thread
              </button>
            </div>

            <p
              className="mt-3 px-0.5 text-[11.5px] leading-[1.55]"
              style={{ color: "var(--text-faint)" }}
            >
              You get the full transcript. Ask from here and the agent can retrieve this chat — and
              other tables&apos; — the same way.
            </p>
          </>
        ) : (
          <Empty
            icon={<Icon.Users size={17} />}
            title="Not in a thread"
            body={`${peer.name} is walking around the room. When they open an agent thread it shows up here — and above their head.`}
          />
        )}
      </div>
    </div>
  );
}
