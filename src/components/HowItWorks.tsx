"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./ui";
import { LOCKED_KIRA_MODEL } from "@/lib/model";

export default function HowItWorks({
  company,
  onClose,
  onOpenInspector,
  onOpenClaims,
}: {
  company: string;
  onClose: () => void;
  onOpenInspector?: () => void;
  onOpenClaims?: () => void;
  onOpenByok?: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 sm:p-6"
      style={{ background: "color-mix(in srgb, #111 42%, transparent)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-title"
      data-how-sheet
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="story-page !min-h-0 max-h-[min(92dvh,44rem)] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-[#eaeaea] bg-[#fafafa] text-[#111] shadow-[0_24px_80px_-24px_rgba(17,17,17,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#eaeaea] bg-[#fafafa] px-6 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#737373]">Evaluate this room</p>
            <h2 id="how-title" className="mt-1 text-[17px] font-semibold tracking-tight">
              How it works
            </h2>
          </div>
          <button className="story-btn-ghost px-2.5" onClick={onClose} aria-label="Close">
            <Icon.Close size={14} />
          </button>
        </header>

        <div className="px-6 py-7">
          <div className="space-y-8">
            <p className="text-[15px] leading-[1.6]">
              {company} is the live product, not a click dummy. Walk a table, ask, extract, confirm. The loft behind this sheet is still running.
            </p>

            <ul className="space-y-3 text-[13.5px] leading-[1.6] text-[#737373]">
              <li>
                <span className="font-medium text-[#111]">Nothing third-party is connected.</span> No Gmail, Drive, Granola, Notion or Slack in this demo. Those connectors are the product we are building toward. Today you drop a file or paste notes.
              </li>
              <li>
                <span className="font-medium text-[#111]">Chat uses a Kira AI key.</span> The model is locked to {LOCKED_KIRA_MODEL} — visitors cannot switch it from the demo tab.
              </li>
              <li>
                <span className="font-medium text-[#111]">Decision extraction stays on this device.</span> Files are parsed here; candidates go to the review queue. Agents never see a candidate until a person confirms it.
              </li>
            </ul>

            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Why this holds together</h3>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-[#737373]">
                People and agents share one memory. A replaced rule does not leak back into an answer. Another table&apos;s thread can be retrieved, so you are not isolated in a private chat. Dry run shows what would be sent before any model is called. Traces keep that inspectable. That is the contract — not a simulation of it.
              </p>
            </div>

            <ol className="flex flex-col gap-2.5">
              <EvalStep
                n="01"
                title="Ask Claims a governing question"
                body="Open Triage. Try “What is our auto-approval limit?” The answer should cite the current rule, not the one it replaced."
                action={
                  onOpenClaims && (
                    <button className="story-btn-solid" onClick={onOpenClaims}>
                      Open Claims
                    </button>
                  )
                }
              />
              <EvalStep
                n="02"
                title="Extract without spending the key"
                body="Extract in the header. Sample notes or a PDF. Confirm in Memory → Review. Until then, a dry run must not retrieve the candidate."
              />
              <EvalStep
                n="03"
                title="Read another table"
                body="Walk to Pricing or Product, or use Elsewhere in the room. Ask Claims what they said. The reply should name the group, not invent it."
              />
              <EvalStep
                n="04"
                title="Inspector"
                body="Logic checks pass without a model. Live checks prove this deployment, not a screenshot."
                action={
                  onOpenInspector && (
                    <button className="story-btn-ghost" onClick={onOpenInspector}>
                      Open Inspector
                    </button>
                  )
                }
              />
            </ol>

            <p className="text-[12.5px] leading-relaxed text-[#737373]">
              <kbd className="guide-kbd">W</kbd>
              <kbd className="guide-kbd">A</kbd>
              <kbd className="guide-kbd">S</kbd>
              <kbd className="guide-kbd">D</kbd>
              walk · <kbd className="guide-kbd">E</kbd> uses whatever you are standing next to. Esc closes this sheet.
            </p>

            <button className="story-btn-solid story-btn-lg w-full justify-center" onClick={onClose}>
              Back to the room
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function EvalStep({ n, title, body, action }: { n: string; title: string; body: string; action?: ReactNode }) {
  return (
    <li className="flex gap-3.5 rounded-xl border border-[#eaeaea] bg-white p-4">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#eaeaea] font-mono text-[10px] font-medium">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold">{title}</div>
        <p className="mt-1 text-[12.5px] leading-[1.55] text-[#737373]">{body}</p>
        {action && <div className="mt-2.5">{action}</div>}
      </div>
    </li>
  );
}
