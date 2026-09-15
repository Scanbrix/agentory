"use client";

import { useState } from "react";
import type { MemoryNote } from "@/lib/types";
import { Empty, Icon, SectionHead } from "./ui";

export default function MemoryPane({
  notes,
  onAdd,
  onRemove,
  approxTokens,
}: {
  notes: MemoryNote[];
  onAdd: (body: string) => void;
  onRemove: (id: string) => void;
  approxTokens: number;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);

  const submit = () => {
    const v = draft.trim();
    if (!v) return;
    // Blank-line separated paste becomes one note per paragraph.
    for (const chunk of v.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean)) onAdd(chunk);
    setDraft("");
    setOpen(false);
  };

  return (
    <div className="flex min-h-0 flex-col">
      <SectionHead
        title="Pinned notes"
        count={notes.length}
        right={
          <button className="btn btn-sm btn-ghost" onClick={() => setOpen((o) => !o)}>
            <Icon.Plus size={12.5} />
            Add
          </button>
        }
      />

      <div className="px-3.5 pb-2">
        <div
          className="flex items-center gap-1.5 rounded-md px-2 py-1.5"
          style={{ background: "var(--violet-dim)", border: "1px solid rgba(var(--accent-rgb),.22)" }}
        >
          <Icon.Sparkle size={11.5} className="shrink-0" />
          <span className="text-[11px] leading-tight" style={{ color: "var(--text-dim)" }}>
            Sent with <strong style={{ color: "var(--text)" }}>every</strong> prompt. Keep them short;
            decisions are retrieved per question
          </span>
          <span className="mono ml-auto tabular-nums" style={{ color: "var(--text-faint)" }}>
            ~{approxTokens}t
          </span>
        </div>
      </div>

      {open && (
        <div className="a-rise px-3.5 pb-3">
          <textarea
            className="textarea"
            rows={5}
            autoFocus
            placeholder={"Paste anything the whole company should know.\n\nBlank lines split it into separate notes."}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
              if (e.key === "Escape") setOpen(false);
            }}
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px]" style={{ color: "var(--text-faint)" }}>
              ⌘↵ to save
            </span>
            <div className="flex gap-1.5">
              <button className="btn btn-sm" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-sm btn-primary" onClick={submit} disabled={!draft.trim()}>
                Save to memory
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="scroll min-h-0 flex-1 px-3.5 pb-3">
        {notes.length === 0 && !open ? (
          <Empty
            icon={<Icon.Brain size={17} />}
            title="No pinned notes"
            body="Short facts every agent should always see, like tone of voice or who the company is. Anything with a why belongs in decisions."
            action={
              <button className="btn btn-sm btn-primary" onClick={() => setOpen(true)}>
                <Icon.Plus size={12.5} />
                Pin a note
              </button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-1.5">
            {notes.map((n, i) => (
              <li
                key={n.id}
                className="group a-rise relative rounded-lg px-3 py-2.5"
                style={{
                  background: "rgba(var(--ink-rgb),.028)",
                  border: "1px solid var(--line-soft)",
                  animationDelay: `${Math.min(i, 8) * 22}ms`,
                }}
              >
                <p
                  className="whitespace-pre-wrap text-[12.5px] leading-[1.55]"
                  style={{ color: "var(--text)" }}
                >
                  {n.body}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                    {n.author_name}
                  </span>
                  <span style={{ color: "var(--text-faint)" }}>·</span>
                  <span className="text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                    {ago(n.created_at)}
                  </span>
                </div>
                <button
                  className="btn btn-icon btn-ghost absolute right-1.5 top-1.5 opacity-0 transition-opacity group-hover:opacity-100"
                  style={{ height: 24, width: 24 }}
                  onClick={() => onRemove(n.id)}
                  aria-label="Remove note"
                >
                  <Icon.Trash size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - +new Date(iso)) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
