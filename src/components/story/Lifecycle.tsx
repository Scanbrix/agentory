"use client";

import { useEffect, useRef, useState } from "react";
import { BrandChip, SOURCE_MARKS, MODEL_MARKS } from "./marks";

const STEPS = [
  {
    n: "01",
    label: "Connect",
    title: "The tools you already live in",
    body: "Gmail, Drive, Granola, Notion, Slack — and the rest of the stack. Nothing is copied out of your perimeter.",
    visual: "sources",
  },
  {
    n: "02",
    label: "Extract",
    title: "Decisions, not documents",
    body: "What was decided, who owned it, what it replaced. A person confirms before any agent can see it.",
    visual: "decision",
  },
  {
    n: "03",
    label: "BYOK",
    title: "The model you already trust",
    body: "OpenAI, Anthropic, Kira, or any OpenAI-compatible endpoint. The key stays in the browser. The memory stays yours.",
    visual: "models",
  },
  {
    n: "04",
    label: "Share",
    title: "One memory. Nobody isolated",
    body: "Walk into a teammate's thread. Spin up another agent. Every person and every agent reads the same governed context.",
    visual: "share",
  },
];

export default function Lifecycle() {
  const sectionRef = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const scroller = section.closest("[data-story-scroll]");
    const handle = () => {
      const rect = section.getBoundingClientRect();
      const viewH = scroller instanceof HTMLElement ? scroller.clientHeight : window.innerHeight;
      const travel = Math.max(rect.height - viewH, 1);
      const progress = Math.max(0, Math.min(0.999, -rect.top / travel));
      setIndex(Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length)));
    };
    handle();
    const target: EventTarget = scroller ?? window;
    target.addEventListener("scroll", handle, { passive: true });
    return () => target.removeEventListener("scroll", handle);
  }, []);

  const step = STEPS[index]!;

  return (
    <section
      id="flow"
      ref={sectionRef}
      className="relative border-b border-[var(--story-border)] bg-[var(--story-canvas)]"
      style={{ height: "280vh" }}
    >
      <div className="sticky top-0 flex h-screen w-full items-center bg-[var(--story-canvas)] pt-[4.5rem]">
        <div className="pointer-events-none absolute inset-0 story-dotgrid opacity-60" />
        <div className="relative z-10 mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-12 px-6 py-10 md:grid-cols-12 md:px-12">
          <ol className="md:col-span-4">
            {STEPS.map((s, i) => (
              <li key={s.n} className="relative flex gap-4 py-3">
                {i < STEPS.length - 1 && (
                  <span
                    className="absolute bottom-0 left-[5px] top-8 w-px bg-[var(--story-border)]"
                    aria-hidden
                  />
                )}
                <span
                  className={`relative z-10 mt-1 h-[11px] w-[11px] shrink-0 rounded-full border transition-colors duration-300 ${
                    i <= index
                      ? "border-[var(--story-obsidian)] bg-[var(--story-obsidian)]"
                      : "border-[var(--story-border)] bg-[var(--story-canvas)]"
                  }`}
                />
                <div>
                  <span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--story-subtle)]">
                    {s.n} {s.label}
                  </span>
                  <span
                    className={`mt-1 block text-[15px] font-medium tracking-tight transition-colors duration-300 ${
                      i === index ? "text-[var(--story-obsidian)]" : "text-[var(--story-subtle)]"
                    }`}
                  >
                    {s.title}
                  </span>
                </div>
              </li>
            ))}
          </ol>

          <div className="md:col-span-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--story-subtle)]">
              {step.n} {step.label}
            </p>
            <h3 className="story-step-title mt-3">{step.title}</h3>
            <p className="story-lede mt-4 max-w-[34rem]">{step.body}</p>
            <div className="mt-8">{visual(step.visual)}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

function visual(kind: string) {
  if (kind === "sources") {
    return (
      <div className="flex max-w-[28rem] flex-wrap gap-2">
        {SOURCE_MARKS.slice(0, 5).map((m) => (
          <BrandChip key={m.name} src={m.src} name={m.name} />
        ))}
      </div>
    );
  }
  if (kind === "decision") {
    return (
      <div className="inline-block rounded-lg border border-[var(--story-border)] bg-white p-4 text-left shadow-sm">
        <span className="block font-mono text-[11px] text-[var(--story-subtle)]">DEC-0006 · confirmed</span>
        <span className="mt-1.5 block text-[15px] font-medium tracking-tight text-[var(--story-obsidian)]">
          Auto-approve claims under €250
        </span>
      </div>
    );
  }
  if (kind === "models") {
    return (
      <div className="flex flex-wrap gap-2">
        {MODEL_MARKS.map((m) => (
          <BrandChip key={m.name} src={m.src} name={m.name} />
        ))}
        <span className="story-brand-chip">Kira AI</span>
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 rounded-md bg-[var(--story-obsidian)] px-3.5 py-2 text-[13px] font-medium text-white">
      Shared · in force
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </span>
  );
}
