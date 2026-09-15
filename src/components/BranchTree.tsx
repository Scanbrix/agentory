"use client";

import type { Peer, ThreadNode } from "@/lib/types";
import { tone } from "@/lib/palette";
import { initials } from "@/lib/identity";
import { Empty, Icon } from "./ui";
import { ago } from "./MemoryPane";

export default function BranchTree({
  nodes,
  activeId,
  peers,
  onSelect,
  onNew,
  onDelete,
}: {
  nodes: ThreadNode[];
  activeId: string | null;
  peers: Peer[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}) {
  if (nodes.length === 0) {
    return (
      <Empty
        icon={<Icon.Branch size={17} />}
        title="No threads yet"
        body="Start one, then branch it at any message to explore an alternative without losing the original."
        action={
          <button className="btn btn-sm btn-primary" onClick={onNew}>
            <Icon.Plus size={12.5} />
            New thread
          </button>
        }
      />
    );
  }

  const rows: ThreadNode[] = [];
  const walk = (n: ThreadNode) => {
    rows.push(n);
    n.children.forEach(walk);
  };
  nodes.forEach(walk);

  return (
    <div className="px-2.5 py-2">
      <ul className="flex flex-col gap-0.5">
        {rows.map((n, i) => {
          const active = n.id === activeId;
          const watchers = peers.filter((p) => p.activeThreadId === n.id);
          return (
            <li
              key={n.id}
              className="a-rise"
              style={{ paddingLeft: n.depth * 16, animationDelay: `${Math.min(i, 10) * 20}ms` }}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelect(n.id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(n.id)}
                className="group relative flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 transition-colors"
                style={{
                  background: active ? "var(--violet-dim)" : "transparent",
                  border: `1px solid ${active ? "rgba(var(--accent-rgb),.4)" : "transparent"}`,
                }}
                onMouseEnter={(e) => {
                  if (!active) e.currentTarget.style.background = "rgba(var(--ink-rgb),.04)";
                }}
                onMouseLeave={(e) => {
                  if (!active) e.currentTarget.style.background = "transparent";
                }}
              >
                {/* Branch elbow */}
                {n.depth > 0 && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute"
                    style={{
                      left: -9,
                      top: -2,
                      bottom: "50%",
                      width: 9,
                      borderLeft: "1px solid var(--line-strong)",
                      borderBottom: "1px solid var(--line-strong)",
                      borderBottomLeftRadius: 7,
                    }}
                  />
                )}

                <span style={{ color: active ? "var(--violet-hi)" : "var(--text-faint)" }}>
                  {n.depth > 0 ? <Icon.Branch size={13} /> : <Icon.Sparkle size={13} />}
                </span>

                <div className="min-w-0 flex-1">
                  <div
                    className="truncate text-[12.5px] leading-tight"
                    style={{ color: active ? "var(--text)" : "var(--text-dim)", fontWeight: active ? 550 : 450 }}
                  >
                    {n.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                      {n.messageCount} message{n.messageCount === 1 ? "" : "s"}
                    </span>
                    <span style={{ color: "var(--text-faint)", fontSize: 10 }}>·</span>
                    <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                      {ago(n.created_at)}
                    </span>
                  </div>
                </div>

                {/* Who is reading this thread right now */}
                {watchers.length > 0 && (
                  <div className="flex -space-x-1.5" title={watchers.map((w) => w.name).join(", ")}>
                    {watchers.slice(0, 3).map((w) => (
                      <span
                        key={w.id}
                        className="flex h-[18px] w-[18px] items-center justify-center rounded-full text-[8.5px] font-semibold"
                        style={{
                          background: tone(w.accent).base,
                          color: "var(--on-accent)",
                          border: "1.5px solid var(--panel-solid)",
                        }}
                      >
                        {initials(w.name)}
                      </span>
                    ))}
                  </div>
                )}

                <button
                  className="btn btn-icon btn-ghost opacity-0 transition-opacity group-hover:opacity-100"
                  style={{ height: 22, width: 22 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(n.id);
                  }}
                  aria-label="Delete thread"
                >
                  <Icon.Trash size={11.5} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <button className="btn btn-sm mt-2 w-full" onClick={onNew}>
        <Icon.Plus size={12.5} />
        New thread
      </button>
    </div>
  );
}
