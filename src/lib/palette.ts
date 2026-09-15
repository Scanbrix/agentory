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

// Muted, earthy team colours: dyed fabric and painted doors rather than neon.
export const ACCENTS: Record<Accent, AccentTone> = {
  violet: { base: "#6e62a8", hi: "#8f84c2", ink: "#4d4388", glow: "rgba(110,98,168,", label: "Heather" },
  amber:  { base: "#c0862f", hi: "#d7a454", ink: "#8a5d17", glow: "rgba(192,134,47,",  label: "Mustard" },
  teal:   { base: "#3d8a82", hi: "#5eaaa1", ink: "#2a655f", glow: "rgba(61,138,130,",  label: "Teal"    },
  rose:   { base: "#b06278", hi: "#c9849a", ink: "#843f55", glow: "rgba(176,98,120,",  label: "Clay"    },
  green:  { base: "#4e8a59", hi: "#6fa878", ink: "#35663f", glow: "rgba(78,138,89,",   label: "Moss"    },
};

export const ACCENT_KEYS = Object.keys(ACCENTS) as Accent[];

export function tone(a: Accent | string | undefined): AccentTone {
  return ACCENTS[(a as Accent) in ACCENTS ? (a as Accent) : "violet"];
}

/** `glowAt("teal", .3)` -> `rgba(61,138,130,.3)` */
export function glowAt(a: Accent | string | undefined, alpha: number) {
  return `${tone(a).glow}${alpha})`;
}
