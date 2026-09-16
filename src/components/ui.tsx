"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/* ── Icons ────────────────────────────────────────────────────────────── */

type IconProps = { className?: string; size?: number };
const base = (size = 15) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export const Icon = {
  Plus: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Close: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ),
  Branch: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <circle cx="6" cy="5" r="2.2" />
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="12" r="2.2" />
      <path d="M6 7.2v9.6M8.2 5h4.6a3 3 0 0 1 3 3v1.8" />
    </svg>
  ),
  Key: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <circle cx="8" cy="14" r="4" />
      <path d="m10.8 11.2 8-8M17 5l2 2M14 8l2 2" />
    </svg>
  ),
  Users: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19" />
      <circle cx="10" cy="7.5" r="3.2" />
      <path d="M20 19v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.4 4.7a3.2 3.2 0 0 1 0 5.9" />
    </svg>
  ),
  Send: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M4.5 12h6M5.3 5.2l14 6.3a.6.6 0 0 1 0 1l-14 6.3a.5.5 0 0 1-.7-.6L6 12 4.6 5.8a.5.5 0 0 1 .7-.6Z" />
    </svg>
  ),
  Trash: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M4 7h16M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
    </svg>
  ),
  Copy: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="2.4" />
      <path d="M5.5 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5" />
    </svg>
  ),
  Check: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="m4.5 12.5 5 5 10-11" />
    </svg>
  ),
  Lock: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.4" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
    </svg>
  ),
  Eye: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  ),
  Brain: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M12 5.5a2.8 2.8 0 0 0-5.3-1.3A2.6 2.6 0 0 0 4.4 8 2.8 2.8 0 0 0 5 13a2.7 2.7 0 0 0 2 4.4A2.7 2.7 0 0 0 12 19V5.5Z" />
      <path d="M12 5.5a2.8 2.8 0 0 1 5.3-1.3A2.6 2.6 0 0 1 19.6 8a2.8 2.8 0 0 1-.6 5 2.7 2.7 0 0 1-2 4.4A2.7 2.7 0 0 1 12 19" />
    </svg>
  ),
  Link: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 1 0-5.7-5.7l-1.4 1.4" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 1 0 5.7 5.7l1.4-1.4" />
    </svg>
  ),
  Sparkle: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5Z" />
      <path d="M18.5 4v3M20 5.5h-3" />
    </svg>
  ),
  Chevron: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="m9 5 7 7-7 7" />
    </svg>
  ),
  Pin: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M12 21v-6.5M8.5 3.5h7l-.8 5.2 2.6 2.4a1 1 0 0 1-.7 1.7H7.4a1 1 0 0 1-.7-1.7l2.6-2.4-.8-5.2Z" />
    </svg>
  ),
  Pulse: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M3 12h3.5l2.5-6 4 12 2.5-6H21" />
    </svg>
  ),
  Graph: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <circle cx="5.5" cy="6" r="2.3" />
      <circle cx="18.5" cy="7.5" r="2.3" />
      <circle cx="11" cy="18" r="2.3" />
      <path d="M7.7 6.4 16.2 7.1M6.6 8.1l3.3 7.8M17.2 9.6l-4.9 6.6" />
    </svg>
  ),
  Inbox: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5" />
      <path d="M5.3 6.2 3.5 13.5v4.3A1.7 1.7 0 0 0 5.2 19.5h13.6a1.7 1.7 0 0 0 1.7-1.7v-4.3l-1.8-7.3a1.7 1.7 0 0 0-1.6-1.2H6.9a1.7 1.7 0 0 0-1.6 1.2Z" />
    </svg>
  ),
  Paperclip: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M8.5 12.5 15 6a3.2 3.2 0 0 1 4.5 4.5l-8.2 8.2a4.6 4.6 0 0 1-6.5-6.5l7.8-7.8" />
    </svg>
  ),
  Upload: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M12 16.5V7.5M12 7.5 8.5 11M12 7.5 15.5 11" />
      <path d="M5 16.5v1.5A1.5 1.5 0 0 0 6.5 19.5h11A1.5 1.5 0 0 0 19 18v-1.5" />
    </svg>
  ),
  Play: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M7 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1l-11-6.8a.6.6 0 0 0-.9.5Z" />
    </svg>
  ),
  Doc: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5L14 3.5Z" />
      <path d="M14 3.5V7.5h4M9 12.5h6M9 16h4" />
    </svg>
  ),
  Refresh: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" />
    </svg>
  ),
  Wifi: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M4.5 10a10.5 10.5 0 0 1 15 0M7.8 13.4a6 6 0 0 1 8.4 0" />
      <circle cx="12" cy="17.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  ),
  More: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <circle cx="5.5" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.3" fill="currentColor" />
    </svg>
  ),
  Share: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M12 14.5V3.8M12 3.8 8 7.8M12 3.8l4 4" />
      <path d="M8.5 10.5H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1.5" />
    </svg>
  ),
  ArrowUp: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className} strokeWidth={2.2}>
      <path d="M12 19V5.5M6 11.2l6-6 6 6" />
    </svg>
  ),
  ChevronDown: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  Sidebar: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M9.5 4.5v15" />
    </svg>
  ),
  Book: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M5 5.5A2 2 0 0 1 7 3.5h11.5v14H7a2 2 0 0 0-2 2v-14Z" />
      <path d="M5 19.5a2 2 0 0 0 2 2h11.5v-4M9 8h6" />
    </svg>
  ),
  Chip: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" />
      <path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3" />
    </svg>
  ),
  User: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.8 20a7.2 7.2 0 0 1 14.4 0" />
    </svg>
  ),
  Edit: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <path d="M4.5 16.8V19.5H7.2L17.6 9.1 14.9 6.4 4.5 16.8Z" />
      <path d="m13.4 4.9 2.7 2.7" />
    </svg>
  ),
  Help: ({ size, className }: IconProps) => (
    <svg {...base(size)} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.55 9.4a2.55 2.55 0 1 1 3.65 2.28c-.72.52-1.1 1-1.1 1.92" />
      <path d="M12 17.2h.01" />
    </svg>
  ),
};

/* ── Modal ────────────────────────────────────────────────────────────── */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  width = 520,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  width?: number;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  // Portalled to the body because a modal can be opened from inside a docked
  // panel, and those panels animate with a transform — which would otherwise
  // become the containing block for `position: fixed` and pin the dialog
  // inside the panel instead of over the room.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div
        className="absolute inset-0 a-fade"
        style={{ background: "rgba(30,30,40,.22)", backdropFilter: "blur(8px) saturate(1.2)", WebkitBackdropFilter: "blur(8px) saturate(1.2)" }}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="panel a-pop relative flex max-h-[86vh] w-full flex-col overflow-hidden"
        style={{ maxWidth: width, borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-pop)" }}
      >
        <header className="flex items-start gap-3 px-6 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="sign" style={{ fontSize: 21, lineHeight: 1.15, letterSpacing: "-0.02em" }}>{title}</h2>
            {subtitle && <p className="h-sub mt-1.5 max-w-[56ch]">{subtitle}</p>}
          </div>
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <Icon.Close size={15} />
          </button>
        </header>
        <div className="scroll flex-1 px-6 pb-5 pt-2">{children}</div>
        {footer && (
          <footer
            className="flex items-center justify-end gap-2 px-6 py-4"
            style={{ boxShadow: "inset 0 1px 0 var(--line-soft)" }}
          >
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ── Form field ───────────────────────────────────────────────────────── */

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {hint && (
        <span className="mt-1.5 block text-[11.5px] leading-[1.5]" style={{ color: "var(--text-faint)" }}>
          {hint}
        </span>
      )}
    </label>
  );
}

/* ── Empty state ──────────────────────────────────────────────────────── */

export function Empty({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="a-rise flex flex-col items-center px-5 py-9 text-center">
      <div
        className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full"
        style={{
          color: "var(--violet)",
          background: "#fff",
          boxShadow: "var(--shadow-card)",
        }}
      >
        {icon}
      </div>
      <p className="sign mb-1.5" style={{ fontSize: 16 }}>
        {title}
      </p>
      <p className="h-sub max-w-[30ch]" style={{ fontSize: 12.5, color: "var(--text-faint)" }}>
        {body}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ── Section header ───────────────────────────────────────────────────── */

export function SectionHead({
  title,
  count,
  right,
}: {
  title: string;
  count?: number;
  right?: ReactNode;
}) {
  return (
    <div className="flex h-9 items-center justify-between gap-2 px-3.5">
      <div className="flex items-center gap-2">
        <span className="label">{title}</span>
        {count !== undefined && count > 0 && (
          <span
            className="tnum rounded-full px-1.5"
            style={{ color: "var(--text-faint)", fontSize: 11, fontWeight: 600, background: "rgba(var(--ink-rgb),.05)" }}
          >
            {count}
          </span>
        )}
      </div>
      {right}
    </div>
  );
}

/* ── Copy-to-clipboard button ─────────────────────────────────────────── */

export function CopyButton({
  value,
  label = "Copy link",
  icon = "link",
}: {
  value?: string;
  label?: string;
  icon?: "link" | "share";
}) {
  const [done, setDone] = useCopyState();
  const Mark = icon === "share" ? Icon.Share : Icon.Link;
  return (
    <button
      className="btn btn-sm"
      data-tip="Copy this room's URL so someone else can walk in"
      onClick={async () => {
        const url = (value || (typeof window !== "undefined" ? window.location.href : "")).trim();
        if (!url) return;
        try {
          await navigator.clipboard.writeText(url);
          setDone();
        } catch {
          try {
            const ta = document.createElement("textarea");
            ta.value = url;
            ta.setAttribute("readonly", "");
            ta.style.position = "fixed";
            ta.style.top = "-9999px";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
            setDone();
          } catch {
            window.prompt("Copy this room URL", url);
          }
        }
      }}
    >
      {done ? <Icon.Check size={12.5} /> : <Mark size={12.5} />}
      <span className="hidden sm:inline">{done ? "Copied" : label}</span>
    </button>
  );
}

/** One floating tooltip for anything marked `data-tip`. Mount once at the room root. */
export function TipLayer() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; place: "above" | "below" } | null>(null);

  useEffect(() => {
    const show = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-tip]");
      if (!el) return;
      const text = el.getAttribute("data-tip");
      if (!text) return;
      const r = el.getBoundingClientRect();
      const place: "above" | "below" = r.top < 56 ? "below" : "above";
      const pad = 12;
      const half = 130;
      const x = Math.min(window.innerWidth - half - pad, Math.max(half + pad, r.left + r.width / 2));
      const y = place === "below" ? r.bottom : r.top;
      setTip({ text, x, y, place });
    };
    const hide = (e: PointerEvent) => {
      const from = (e.target as Element | null)?.closest?.("[data-tip]");
      const to = e.relatedTarget instanceof Element ? e.relatedTarget.closest("[data-tip]") : null;
      if (from && from !== to) setTip(null);
    };
    document.addEventListener("pointerover", show);
    document.addEventListener("pointerout", hide);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("pointerout", hide);
    };
  }, []);

  if (!tip || typeof document === "undefined") return null;
  return createPortal(
    <div className="tip-float tip-float-fixed" data-place={tip.place} style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>,
    document.body,
  );
}

function useCopyState(): [boolean, () => void] {
  const [done, setDone] = useState(false);
  return [
    done,
    () => {
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    },
  ];
}
