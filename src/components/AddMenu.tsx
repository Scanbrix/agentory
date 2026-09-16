"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton, Icon } from "./ui";
import { Modal } from "./ui";

export default function AddMenu({
  onTeam,
  onBot,
  onInvite,
  onHuddle,
}: {
  onTeam: () => void;
  onBot: () => void;
  onInvite: () => void;
  onHuddle: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const go = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={root} className="relative">
      <button
        className="btn btn-primary btn-sm"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Icon.Plus size={13} />
        Add
      </button>
      {open && (
        <div className="chrome-menu a-pop absolute right-0 top-[calc(100%+8px)] w-[280px]" role="menu">
          <button role="menuitem" onClick={() => go(onTeam)}>
            <Icon.Users size={15} />
            <span className="min-w-0 flex-1 text-left">
              <span className="block">Agent team</span>
              <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                Several AI agents at a table
              </span>
            </span>
          </button>
          <button role="menuitem" onClick={() => go(onBot)}>
            <Icon.Chip size={15} />
            <span className="min-w-0 flex-1 text-left">
              <span className="block">Task agent</span>
              <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                One AI that takes a job
              </span>
            </span>
          </button>
          <div className="sep" />
          <button role="menuitem" onClick={() => go(onInvite)}>
            <Icon.User size={15} />
            <span className="min-w-0 flex-1 text-left">
              <span className="block">Invite a person</span>
              <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                They walk in with the link
              </span>
            </span>
          </button>
          <button role="menuitem" onClick={() => go(onHuddle)}>
            <Icon.Link size={15} />
            <span className="min-w-0 flex-1 text-left">
              <span className="block">Invite a group of people</span>
              <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                Same office, several teammates
              </span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

export function InviteModal({ onClose, huddle }: { onClose: () => void; huddle?: boolean }) {
  return (
    <Modal
      open
      onClose={onClose}
      width={440}
      title={huddle ? "Invite a group of people" : "Invite a teammate"}
      subtitle="No account. They open this link, pick how they look, and walk into the same office."
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Done
          </button>
          <CopyButton label="Copy link" icon="share" />
        </>
      }
    >
      <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--text-dim)" }}>
        {huddle
          ? "Send this link to everyone who should be here. Each person appears as themselves. Agent teams are AI desks you add separately."
          : "People in the room are the team. Agent teams are AI desks you add separately. Share the link with anyone who should be here."}
      </p>
    </Modal>
  );
}
