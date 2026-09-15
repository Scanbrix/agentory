"use client";

import type { Accent } from "./types";

const KEY = "agentory.identity.v1";

export interface Identity {
  id: string;
  name: string;
  accent: Accent;
}

const ACCENTS: Accent[] = ["violet", "amber", "teal", "rose", "green"];

const ADJECTIVES = ["swift", "quiet", "bright", "deep", "warm", "clear", "brave", "keen"];
const NOUNS = ["otter", "ember", "harbor", "willow", "falcon", "meadow", "cobalt", "atlas"];

function randomName() {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const n = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${a} ${n}`.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function loadIdentity(): Identity {
  if (typeof window === "undefined") return { id: "ssr", name: "…", accent: "violet" };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Identity;
  } catch {
    /* corrupted or unavailable storage — fall through to a fresh identity */
  }
  const fresh: Identity = {
    id: crypto.randomUUID(),
    name: randomName(),
    accent: ACCENTS[Math.floor(Math.random() * ACCENTS.length)],
  };
  saveIdentity(fresh);
  return fresh;
}

export function saveIdentity(id: Identity) {
  try {
    localStorage.setItem(KEY, JSON.stringify(id));
  } catch {
    /* private mode — identity just won't persist across reloads */
  }
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
