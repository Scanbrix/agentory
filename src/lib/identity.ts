"use client";

import type { Accent } from "./types";
import { hashOf, lookFromSeed, parseLook, randomLook, type Look } from "./look";

const KEY = "agentory.identity.v1";

export interface Identity {
  id: string;
  name: string;
  accent: Accent;
  look: Look;
}

const ACCENTS: Accent[] = ["violet", "amber", "teal", "rose", "green"];

const ADJECTIVES = ["swift", "quiet", "bright", "deep", "warm", "clear", "brave", "keen"];
const NOUNS = ["otter", "ember", "harbor", "willow", "falcon", "meadow", "cobalt", "atlas"];

function randomName() {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const n = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${a} ${n}`.replace(/\b\w/g, (c) => c.toUpperCase());
}

function asIdentity(raw: unknown): Identity | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.name !== "string") return null;
  const accent = ACCENTS.includes(o.accent as Accent) ? (o.accent as Accent) : "violet";
  return {
    id: o.id,
    name: o.name,
    accent,
    look: parseLook(o.look) ?? lookFromSeed(hashOf(o.id)),
  };
}

export function identityExists(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return true;
  }
}

export function loadIdentity(): Identity {
  if (typeof window === "undefined") {
    return { id: "ssr", name: "…", accent: "violet", look: lookFromSeed(1) };
  }
  try {
    const stored = asIdentity(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    if (stored) {
      saveIdentity(stored);
      return stored;
    }
  } catch {
    /* corrupted or unavailable storage — fall through to a fresh identity */
  }
  const id = crypto.randomUUID();
  const fresh: Identity = {
    id,
    name: randomName(),
    accent: ACCENTS[Math.floor(Math.random() * ACCENTS.length)]!,
    look: randomLook(),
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
