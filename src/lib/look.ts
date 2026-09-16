/** How a person looks in the office. Independent of their accent (the tag colour). */

export const SKIN = ["#f7dfc8", "#f3d2b3", "#e2b58d", "#c78f63", "#9b6745", "#7c5139", "#5c3a28"] as const;
export const HAIR = ["#1d1b20", "#2a2522", "#5b3a28", "#7d4b3b", "#b07a42", "#dcaa5e", "#cfc9c2", "#e8a0b4"] as const;
export const TOPS = ["#5e63f0", "#35b89c", "#f2a627", "#fb7a62", "#17171c", "#fbfbf9", "#ecd6aa", "#3d6ea8", "#c45c8a", "#4e8458"] as const;
export const BOTTOMS = ["#34343d", "#2a3340", "#5c4a3a", "#1c3a5c", "#4a3a55", "#c9c6bf", "#6b3940"] as const;

export const HAIR_STYLES = ["short", "side", "bob", "bun", "curls", "bald"] as const;
export const OUTFITS = ["tee", "hoodie", "shirt", "overalls", "dress"] as const;
export const EXTRAS = ["none", "glasses", "cap", "headphones"] as const;
export const BUILDS = ["small", "regular", "tall"] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type Outfit = (typeof OUTFITS)[number];
export type Extra = (typeof EXTRAS)[number];
export type Build = (typeof BUILDS)[number];

export interface Look {
  skin: number;
  hair: number;
  hairStyle: HairStyle;
  outfit: Outfit;
  extra: Extra;
  build: Build;
  top: string;
  bottom: string;
}

export const HAIR_STYLE_LABEL: Record<HairStyle, string> = {
  short: "Short",
  side: "Sweep",
  bob: "Bob",
  bun: "Bun",
  curls: "Curls",
  bald: "Shaved",
};

export const OUTFIT_LABEL: Record<Outfit, string> = {
  tee: "Tee",
  hoodie: "Hoodie",
  shirt: "Shirt",
  overalls: "Overalls",
  dress: "Dress",
};

export const EXTRA_LABEL: Record<Extra, string> = {
  none: "Nothing",
  glasses: "Glasses",
  cap: "Cap",
  headphones: "Headphones",
};

export const BUILD_LABEL: Record<Build, string> = {
  small: "Small",
  regular: "Regular",
  tall: "Tall",
};

export function hashOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

function pick<T>(xs: readonly T[], n: number) {
  return xs[Math.abs(n) % xs.length]!;
}

export function lookFromSeed(seed: number): Look {
  const extraRoll = seed % 9;
  return {
    skin: Math.abs(seed) % SKIN.length,
    hair: Math.abs(seed >> 3) % HAIR.length,
    hairStyle: pick(HAIR_STYLES, seed >> 6),
    outfit: pick(OUTFITS, seed >> 9),
    extra: extraRoll === 0 ? "glasses" : extraRoll === 1 ? "cap" : extraRoll === 2 ? "headphones" : "none",
    build: seed % 11 === 0 ? "small" : seed % 8 === 0 ? "tall" : "regular",
    top: pick(TOPS, seed >> 12),
    bottom: pick(BOTTOMS, seed >> 16),
  };
}

export function randomLook(): Look {
  const extraRoll = Math.floor(Math.random() * 9);
  return {
    skin: Math.floor(Math.random() * SKIN.length),
    hair: Math.floor(Math.random() * HAIR.length),
    hairStyle: pick(HAIR_STYLES, Math.floor(Math.random() * HAIR_STYLES.length)),
    outfit: pick(OUTFITS, Math.floor(Math.random() * OUTFITS.length)),
    extra: extraRoll === 0 ? "glasses" : extraRoll === 1 ? "cap" : extraRoll === 2 ? "headphones" : "none",
    build: pick(BUILDS, Math.floor(Math.random() * BUILDS.length)),
    top: pick(TOPS, Math.floor(Math.random() * TOPS.length)),
    bottom: pick(BOTTOMS, Math.floor(Math.random() * BOTTOMS.length)),
  };
}

export function parseLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const hairStyle = HAIR_STYLES.find((x) => x === o.hairStyle);
  const outfit = OUTFITS.find((x) => x === o.outfit);
  const extra = EXTRAS.find((x) => x === o.extra);
  const build = BUILDS.find((x) => x === o.build);
  if (!hairStyle || !outfit || !extra || !build) return null;
  if (typeof o.top !== "string" || typeof o.bottom !== "string") return null;
  const skin = Number(o.skin);
  const hair = Number(o.hair);
  if (!Number.isFinite(skin) || !Number.isFinite(hair)) return null;
  return {
    skin: Math.abs(Math.floor(skin)) % SKIN.length,
    hair: Math.abs(Math.floor(hair)) % HAIR.length,
    hairStyle,
    outfit,
    extra,
    build,
    top: o.top,
    bottom: o.bottom,
  };
}

export function skinHex(look: Look) {
  return SKIN[look.skin % SKIN.length]!;
}

export function hairHex(look: Look) {
  return HAIR[look.hair % HAIR.length]!;
}
