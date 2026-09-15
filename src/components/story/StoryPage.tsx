"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { Icon } from "@/components/ui";
import { DEMO_ROOM_NAME, DEMO_SLUG } from "@/lib/demo";
import HeroStage from "./HeroStage";
import Lifecycle from "./Lifecycle";
import { BrandChip, BrandMark, MODEL_MARKS, SOURCE_MARKS } from "./marks";

export default function StoryPage({
  variant,
  company = "your company",
  onClose,
  onOpenDemo,
  footer,
}: {
  variant: "landing" | "overlay";
  company?: string;
  onClose?: () => void;
  onOpenDemo?: () => void;
  footer?: ReactNode;
}) {
  const router = useRouter();
  const [name, setName] = useState("");

  const go = (raw?: string) => {
    const slug = slugify(raw ?? name) || "hq";
    router.push(`/r/${slug}`);
  };

  return (
    <div className="story-page">
      <div className="story-grid pointer-events-none fixed inset-0 z-0" />

      <header className="sticky top-0 z-50 flex items-center justify-between border-b border-[var(--story-border)] bg-[color-mix(in_srgb,var(--story-canvas)_90%,transparent)] px-6 py-5 backdrop-blur-md md:px-12">
        {variant === "landing" ? (
          <Link href="/" className="flex items-center gap-2">
            <Logo size={20} />
            <span className="text-sm font-bold tracking-tight text-[var(--story-obsidian)]">Agentory</span>
          </Link>
        ) : (
          <div className="flex items-center gap-2">
            <Logo size={20} />
            <span className="text-sm font-bold tracking-tight text-[var(--story-obsidian)]">How it works</span>
          </div>
        )}
        <nav className="hidden items-center gap-8 md:flex">
          <a href="#flow" className="text-xs font-medium text-[var(--story-subtle)] transition-colors hover:text-[var(--story-obsidian)]">
            Product
          </a>
          <a href="#features" className="text-xs font-medium text-[var(--story-subtle)] transition-colors hover:text-[var(--story-obsidian)]">
            How it works
          </a>
        </nav>
        <div className="flex items-center gap-3">
          {variant === "landing" ? (
            <a href={`/r/${DEMO_SLUG}`} className="story-btn-solid">
              <span className="story-shimmer" />
              <span className="relative z-10">Open demo</span>
            </a>
          ) : (
            <>
              {onOpenDemo && (
                <button className="story-btn-ghost" onClick={onOpenDemo}>
                  Back to the room
                </button>
              )}
              {onClose && (
                <button className="story-btn-ghost px-2.5" onClick={onClose} aria-label="Close">
                  <Icon.Close size={14} />
                </button>
              )}
            </>
          )}
        </div>
      </header>

      <section className="relative z-10 flex min-h-[min(88vh,40rem)] flex-col items-center justify-between gap-14 px-6 pb-16 pt-14 md:px-12 lg:flex-row lg:px-20">
        <div className="relative z-10 max-w-[36rem] space-y-8">
          <div className="space-y-5">
            <h1 id="story-title" className="story-display text-[var(--story-obsidian)]">
              Shared memory.
              <br />
              <span className="text-[var(--story-subtle)]">For the whole company.</span>
            </h1>
            <p className="story-lede">
              Agentory pulls the decisions already living in Gmail, Drive, Granola, Notion and Slack. You bring your own model. One governed context layer — so nobody works in isolation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {variant === "landing" ? (
              <a href={`/r/${DEMO_SLUG}`} className="story-btn-solid story-btn-lg">
                <span className="story-shimmer" />
                <span className="relative z-10">Open the demo</span>
                <Icon.Chevron size={16} className="relative z-10" />
              </a>
            ) : (
              onOpenDemo && (
                <button className="story-btn-solid story-btn-lg" onClick={onOpenDemo}>
                  <span className="story-shimmer" />
                  <span className="relative z-10">Back to {company}</span>
                </button>
              )
            )}
            <a href="#flow" className="story-btn-ghost story-btn-lg">
              See the flow
            </a>
          </div>
        </div>
        <div className="relative w-full max-w-xl">
          <HeroStage />
          <p className="mt-3 text-center text-[12px] text-[var(--story-subtle)]">
            Same people as the loft — a teammate walking the table, agents retrieving a decision.
          </p>
        </div>
      </section>

      <section className="relative z-10 border-y border-[var(--story-border)] bg-white py-12">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-8 px-6 md:flex-row md:px-12">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--story-subtle)]">
            Connects to the stack you already have
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-4 md:justify-end">
            {SOURCE_MARKS.map((m) => (
              <span key={m.name} className="inline-flex items-center gap-2 text-[13px] font-medium tracking-tight text-[var(--story-obsidian)]">
                <BrandMark src={m.src} name={m.name} size={16} />
                {m.name}
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="relative z-10">
        <Lifecycle />
      </div>

      <section id="features" className="relative z-10 px-6 py-24 md:px-12 lg:px-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-xl">
              <h2 className="story-section-title text-[var(--story-obsidian)]">
                Structured context.
                <span className="mt-1 block text-[var(--story-subtle)]">Not a pile of pasted notes.</span>
              </h2>
              <p className="story-lede mt-5">
                Confirmed decisions, superseded rules, as-of dates, and traces — one layer every person and every agent in the room reads.
              </p>
            </div>
            {variant === "landing" && (
              <a href={`/r/${DEMO_SLUG}`} className="shrink-0 border-b border-[var(--story-obsidian)] pb-1 text-[13px] font-medium transition-opacity hover:opacity-70">
                Walk into the room
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <article className="story-feature group relative overflow-hidden md:col-span-8">
              <div className="story-feature-grid" />
              <div className="relative z-10 flex h-full flex-col justify-between p-10">
                <div className="max-w-md">
                  <h3 className="mb-3 text-2xl font-semibold text-[var(--story-obsidian)]">Decision lineage</h3>
                  <p className="leading-relaxed text-[var(--story-subtle)]">
                    Traverse from the answer back to the record. Replaced decisions never reach the agent; their successor does.
                  </p>
                </div>
                <div className="relative mt-12 h-28 w-full overflow-hidden border-t border-[var(--story-border)] pt-6">
                  <svg className="h-full w-full" viewBox="0 0 600 80" preserveAspectRatio="xMidYMid meet" aria-hidden>
                    <path d="M20,40 C100,40 120,16 200,16 C280,16 300,64 380,64 C460,64 480,40 560,40" fill="none" stroke="#E5E5E5" strokeWidth="1.5" strokeDasharray="4 4" />
                    <path d="M20,40 C100,40 120,16 200,16 C280,16 300,64 380,64 C460,64 480,40 560,40" fill="none" stroke="#111" strokeWidth="1.5" className="story-draw" />
                    <circle cx="20" cy="40" r="4" fill="#111" />
                    <circle cx="200" cy="16" r="4" fill="#fff" stroke="#111" strokeWidth="1.5" />
                    <circle cx="380" cy="64" r="4" fill="#fff" stroke="#111" strokeWidth="1.5" />
                    <circle cx="560" cy="40" r="4" fill="#111" />
                  </svg>
                </div>
              </div>
            </article>

            <article className="story-feature group md:col-span-4">
              <div className="flex h-full flex-col p-10">
                <h3 className="mb-3 text-xl font-semibold text-[var(--story-obsidian)]">Immutable as-of</h3>
                <p className="mb-8 text-sm leading-relaxed text-[var(--story-subtle)]">
                  Time-travel the rulebook. Inspect what governed on any date with zero ambiguity.
                </p>
                <div className="relative mt-auto h-28">
                  <div className="absolute top-4 h-12 w-[80%] scale-90 rounded-t-md border border-[var(--story-border)] bg-[var(--story-border)]/40 opacity-0 transition-all duration-500 group-hover:top-0 group-hover:opacity-100" />
                  <div className="absolute top-8 h-12 w-[90%] scale-95 rounded-t-md border border-[var(--story-border)] bg-[var(--story-canvas)] opacity-50 transition-all duration-500 group-hover:top-6 group-hover:opacity-80" />
                  <div className="relative z-10 flex h-16 items-center gap-4 rounded border border-[var(--story-border)] bg-white px-4 shadow-sm transition-transform duration-300 group-hover:-translate-y-1">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <div className="flex-1">
                      <div className="mb-1 flex justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--story-obsidian)]">Current</span>
                        <span className="font-mono text-[10px] text-[var(--story-subtle)]">DEC-0006</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded bg-[var(--story-canvas)]">
                        <div className="h-full w-2/3 bg-[var(--story-obsidian)]/20" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article className="story-feature group md:col-span-12">
              <div className="flex flex-col items-center gap-12 p-10 md:flex-row">
                <div className="max-w-lg flex-1">
                  <h3 className="mb-2 text-xl font-semibold text-[var(--story-obsidian)]">Bring your own model</h3>
                  <p className="leading-relaxed text-[var(--story-subtle)]">
                    Swap providers without rebuilding context. Dry runs work with no key. Traces show exactly what was sent, and what was held back.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {MODEL_MARKS.map((m) => (
                      <BrandChip key={m.name} src={m.src} name={m.name} />
                    ))}
                    <span className="story-brand-chip">Kira AI</span>
                    <span className="story-brand-chip">Any OpenAI-compatible URL</span>
                  </div>
                </div>
                <div className="relative flex h-32 flex-1 items-center justify-center gap-6">
                  <div className="flex -space-x-2">
                    {SOURCE_MARKS.slice(0, 4).map((m) => (
                      <span key={m.name} className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--story-border)] bg-white">
                        <BrandMark src={m.src} name={m.name} size={18} />
                      </span>
                    ))}
                  </div>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[var(--story-subtle)]">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                  <div className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-[var(--story-border)]">
                    <span className="text-[10px] font-semibold">LLM</span>
                  </div>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[var(--story-subtle)]">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                  <div className="rounded border border-[var(--story-border)] bg-white px-3 py-2 text-xs font-semibold shadow-sm">Memory</div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="relative z-10 overflow-hidden bg-[var(--story-obsidian)] py-24 text-white">
        <div className="pointer-events-none absolute inset-0 opacity-10" style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "32px 32px" }} />
        <div className="relative z-10 mx-auto max-w-6xl px-6 md:px-12">
          <h2 className="story-section-title max-w-2xl text-white">
            Stop answering the company from a private chat.
          </h2>
          <p className="mt-6 max-w-xl text-[1.0625rem] leading-[1.65] text-white/55">
            Today, decisions hide in inboxes and meeting notes. The demo on the next screen is the memory layer, live. The connectors are the product we are building toward.
          </p>
        </div>
      </section>

      {variant === "landing" && (
        <section className="relative z-10 border-b border-[var(--story-border)] px-6 py-24 md:px-12">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="story-section-title text-[var(--story-obsidian)]">Walk into the room.</h2>
            <p className="story-lede mx-auto mt-4">
              {DEMO_ROOM_NAME} is a fictional company with a live memory layer. Ask an agent, upload a document, or open another table&apos;s chat. Rooms are shared by URL.
            </p>
            <div className="mx-auto mt-10 flex max-w-lg flex-col gap-3">
              <button className="story-btn-solid story-btn-lg w-full justify-between" onClick={() => go(DEMO_SLUG)}>
                <span className="story-shimmer" />
                <span className="relative z-10 flex items-center gap-2">
                  Open the demo room
                </span>
                <span className="relative z-10 text-[11px] font-medium opacity-70">chat is live</span>
              </button>
              <div className="flex gap-2">
                <input
                  className="story-input"
                  placeholder="Or start an empty room, e.g. acme-hq"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && go()}
                />
                <button className="story-btn-ghost story-btn-lg" onClick={() => go()}>
                  Create room
                  <Icon.Chevron size={14} />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {footer}

      <footer className="relative z-10 bg-white px-6 py-16 md:px-12">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-10 md:flex-row">
          <div className="max-w-xs space-y-4">
            <div className="flex items-center gap-2">
              <Logo size={16} />
              <span className="text-sm font-bold tracking-tight">Agentory</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--story-subtle)]">
              Shared memory for a company. People and agents, in one room.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}
