"use client";

import type { Accent } from "@/lib/types";
import type { AgentState } from "@/lib/activity";
import { tone } from "@/lib/palette";
import { hashOf, hairHex, lookFromSeed, skinHex, type Look } from "@/lib/look";

/**
 * An agent's face as it appears in lists: the same helmet, visor and
 * team-coloured ears as the figure in the office, so a row and a desk
 * are recognisably the same colleague.
 */
export function AgentFace({
  accent,
  state = "idle",
  size = 30,
  avatar,
}: {
  accent: Accent | string;
  state?: AgentState;
  size?: number;
  avatar?: string | null;
}) {
  const t = tone(accent);
  const eye = state === "waiting" ? "#ffcf7a" : state === "busy" ? "#e7e8ff" : state === "off" ? "#6a6a74" : "#9ea3ff";
  const bulb = state === "waiting" ? "#f2a627" : state === "busy" ? "#7c82ff" : state === "off" ? "#c9c6be" : t.hi;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <path d="M16 4v4" stroke="#bdbab2" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="16" cy="3.8" r="2.6" fill={bulb} className={state === "busy" || state === "waiting" ? "face-bulb" : undefined} />
        <circle cx="5.4" cy="19.5" r="3.4" fill={t.base} />
        <circle cx="26.6" cy="19.5" r="3.4" fill={t.ink} opacity=".85" />
        <circle cx="16" cy="18.5" r="11" fill="url(#helmet)" />
        <defs>
          <radialGradient id="helmet" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.6" stopColor="#f1f0ec" />
            <stop offset="1" stopColor="#d6d4cd" />
          </radialGradient>
        </defs>
        <rect x="7.6" y="16.4" width="16.8" height="8" rx="4" fill="#22222a" />
        <rect x="11.2" y="18.4" width="2.6" height="4" rx="1.3" fill={eye} />
        <rect x="18.2" y="18.4" width="2.6" height="4" rx="1.3" fill={eye} />
      </svg>
      {avatar && (
        <span
          className="absolute -bottom-1 -right-1 flex h-[15px] w-[15px] items-center justify-center rounded-full text-[9px] leading-none"
          style={{ background: "#fff", boxShadow: "0 1px 3px rgba(22,22,40,.2)" }}
          aria-hidden
        >
          {avatar}
        </span>
      )}
    </span>
  );
}

/** A person in lists: the same head as the figure on the floor. */
export function PersonFace({
  name,
  accent,
  look,
  size = 28,
  ring,
}: {
  name: string;
  accent: Accent | string;
  look?: Look | null;
  size?: number;
  ring?: string;
}) {
  const t = tone(accent);
  const L = look ?? lookFromSeed(hashOf(name));
  const skin = skinHex(L);
  const hair = hairHex(L);
  return (
    <span
      className="relative inline-flex shrink-0 overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        background: skin,
        boxShadow: ring ? `0 0 0 2px ${ring}` : `inset 0 0 0 1px ${t.glow}33`,
      }}
      aria-hidden
    >
      <svg width={size} height={size} viewBox="0 0 32 32">
        {L.hairStyle !== "bald" && <ellipse cx="16" cy="11" rx="12" ry="9" fill={hair} />}
        {L.hairStyle === "bob" && <rect x="3" y="14" width="26" height="12" rx="6" fill={hair} />}
        {L.hairStyle === "bun" && <circle cx="17" cy="4" r="4" fill={hair} />}
        {L.hairStyle === "curls" && (
          <>
            <circle cx="5" cy="16" r="4" fill={hair} />
            <circle cx="27" cy="16" r="4" fill={hair} />
          </>
        )}
        <circle cx="16" cy="18" r="11" fill={skin} />
        {L.hairStyle === "side" && <path d="M8 10 Q16 4 24 12 L22 14 Q16 8 10 13Z" fill={hair} />}
        {L.hairStyle !== "bald" && L.hairStyle !== "side" && <path d="M6 16 A11 11 0 0 1 26 16 Q16 6 6 16Z" fill={hair} />}
        <circle cx="12" cy="19" r="1.5" fill="#1b1b20" />
        <circle cx="20" cy="19" r="1.5" fill="#1b1b20" />
        {L.extra === "glasses" && (
          <g fill="none" stroke="#1b1b20" strokeWidth="1.4">
            <circle cx="12" cy="19" r="3.2" />
            <circle cx="20" cy="19" r="3.2" />
            <path d="M15.2 19h1.6" />
          </g>
        )}
        {L.extra === "cap" && <path d="M6 13 Q16 4 26 13 L24 15 Q16 8 8 15Z" fill={L.top} />}
        {L.extra === "headphones" && (
          <>
            <path d="M7 18 A10 10 0 0 1 25 18" fill="none" stroke="#2a2a31" strokeWidth="2" />
            <rect x="4" y="16" width="4" height="7" rx="2" fill="#2a2a31" />
            <rect x="24" y="16" width="4" height="7" rx="2" fill="#2a2a31" />
          </>
        )}
      </svg>
    </span>
  );
}

/** Three beads that breathe: an agent is thinking. */
export function Thinking({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="thinking" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {label && <span>{label}</span>}
    </span>
  );
}
