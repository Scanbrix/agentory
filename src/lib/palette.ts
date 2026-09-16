import type { Accent } from "./types";

export interface AccentTone {
  /** Core colour: jackets, pod rugs, avatar fills. */
  base: string;
  /** Lighter shade: top faces and gradient highlights. */
  hi: string;
  /** Darker shade for text on paper and shadowed faces. */
  ink: string;
  /** `rgba(r,g,b,` prefix for translucent tints. */
  glow: string;
  label: string;
}

// Vinyl team colours: saturated enough to read at figure size on a grey
// studio sweep, soft enough to sit next to each other on one plinth.
export const ACCENTS: Record<Accent, AccentTone> = {
  violet: { base: "#7076ef", hi: "#9ca0f6", ink: "#4046c4", glow: "rgba(112,118,239,", label: "Periwinkle" },
  amber:  { base: "#f0ae35", hi: "#f7cb70", ink: "#8f5d00", glow: "rgba(240,174,53,",  label: "Marigold" },
  teal:   { base: "#35b89c", hi: "#6fd3bd", ink: "#16735f", glow: "rgba(53,184,156,",  label: "Mint" },
  rose:   { base: "#fb7a62", hi: "#fea08e", ink: "#b93b26", glow: "rgba(251,122,98,",  label: "Coral" },
  green:  { base: "#62b85a", hi: "#90d288", ink: "#357a2e", glow: "rgba(98,184,90,",   label: "Leaf" },
};

export const ACCENT_KEYS = Object.keys(ACCENTS) as Accent[];

export function tone(a: Accent | string | undefined): AccentTone {
  return ACCENTS[(a as Accent) in ACCENTS ? (a as Accent) : "violet"];
}

/** `glowAt("teal", .3)` -> `rgba(61,138,130,.3)` */
export function glowAt(a: Accent | string | undefined, alpha: number) {
  return `${tone(a).glow}${alpha})`;
}
