// The HQ floor plan, in floor tiles. A loft: a steel-and-glass curtain wall on
// the left, a sage wall on the right. The decision library is a built-in shelf
// wall on a raised timber platform; teams work at round tables under pendant
// lamps; the lounge and reception sit on the bright side of the room.

import type { AgentGroup } from "../types";
import { project } from "./iso";

export const ROOM_W = 16; // along the sage wall (x)
export const ROOM_D = 12; // along the glass wall (y)
export const WALL_H = 3.2;

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** A team pod: a round table with seats around its back arc, under a lamp. */
export interface TeamSlot {
  table: Circle;
  rug: Circle;
}

export const TEAM_SLOTS: TeamSlot[] = [
  { table: { x: 3.4, y: 6.15, r: 0.8 }, rug: { x: 3.4, y: 6.15, r: 1.85 } },
  { table: { x: 8.35, y: 5.95, r: 0.8 }, rug: { x: 8.35, y: 5.95, r: 1.85 } },
  { table: { x: 6.55, y: 9.15, r: 0.8 }, rug: { x: 6.55, y: 9.15, r: 1.7 } },
  { table: { x: 10.25, y: 8.7, r: 0.8 }, rug: { x: 10.25, y: 8.7, r: 1.7 } },
];

/**
 * Where bots stand: two short ranks on the open floor in front of reception.
 *
 * Bots are not seated at a team table — they do not belong to one, and a bot
 * bound to a group would otherwise have to displace one of its agents. Standing
 * apart also reads correctly: they are here, they are not in the meeting.
 */
export const BOT_SPOTS: { x: number; y: number }[] = [
  // Front rank first, so one bot on its own still lands centre-stage rather
  // than at the far end of a row nobody is looking at.
  { x: 10.4, y: 11.5 },
  { x: 11.6, y: 11.5 },
  { x: 12.8, y: 11.5 },
  { x: 9.9, y: 10.6 },
  { x: 11.1, y: 10.6 },
  { x: 12.3, y: 10.6 },
];

/** Bots keep their spot: assigned in creation order, like team tables. */
export function assignBotSpots<T extends { id: string; created_at: string }>(bots: T[]) {
  return [...bots]
    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
    .slice(0, BOT_SPOTS.length)
    .map((bot, index) => ({ bot, spot: BOT_SPOTS[index]!, index }));
}

export const TABLE_H = 0.76;
export const MAX_SEATS = 3;
export const LAMP_Z = 2.45;
export const TAG_Z = 3.02;

/** The plinth the diorama stands on: a margin around the floor and a depth below it. */
export const PLINTH = { m: 0.5, depth: 1.0 };

/** The name plate on the plinth's front-left face, in tiles along x and height below the floor. */
export const PLATE = { x: 0.7, w: 5.6, z1: -0.2, z2: -0.8 };

export const PLATFORM = { x: 0.2, y: 0.2, w: 7.7, d: 3.5, h: 0.32 };
export const STEPS = { x: 3.3, y: 3.7, w: 1.4, d: 0.42, h: 0.16 };

export type ZoneId = "library" | "review" | "inspector" | "pinned" | "board" | "reception" | "lounge" | "sign";

export interface Zone {
  id: ZoneId;
  /** Where its tag floats. */
  anchor: { x: number; y: number; z: number };
  /** Where you stand to use it with E. */
  spot: { x: number; y: number };
}

export const ZONES: Record<ZoneId, Zone> = {
  library: { id: "library", anchor: { x: 2.3, y: 0.5, z: 3.32 }, spot: { x: 2.0, y: 4.4 } },
  review: { id: "review", anchor: { x: 5.9, y: 1.95, z: 1.95 }, spot: { x: 5.6, y: 4.3 } },
  inspector: { id: "inspector", anchor: { x: 14.95, y: 6.9, z: 2.25 }, spot: { x: 14.5, y: 8.0 } },
  pinned: { id: "pinned", anchor: { x: 9.25, y: 0, z: 2.75 }, spot: { x: 9.25, y: 1.5 } },
  board: { id: "board", anchor: { x: 13.6, y: 0, z: 2.95 }, spot: { x: 13.4, y: 4.3 } },
  reception: { id: "reception", anchor: { x: 14.1, y: 10.7, z: 1.65 }, spot: { x: 13.9, y: 11.5 } },
  lounge: { id: "lounge", anchor: { x: 13.4, y: 2.6, z: 1.2 }, spot: { x: 13.4, y: 3.6 } },
  sign: { id: "sign", anchor: { x: 3.4, y: 12.4, z: -0.2 }, spot: { x: 3.4, y: 11.4 } },
};

export const LIBRARY = {
  /** Built-in shelving along the sage wall, standing on the platform. */
  bays: [0.5, 1.95, 3.4, 4.85].map((x) => ({ x, y: 0.1, w: 1.4, d: 0.55, h: 2.55 })),
  reviewDesk: { x: 4.95, y: 1.75, w: 2.05, d: 0.95 },
};

export const WALL = {
  /** Curtain wall mullions on the glass side, in tiles along y. */
  mullionEvery: 1.5,
  pinboard: { x1: 8.1, x2: 10.4, z1: 1.15, z2: 2.3 },
  board: { x1: 12.25, x2: 14.95, z1: 1.3, z2: 2.55 },
  clock: { x: 11.2, z: 2.55 },
};

export const LOUNGE = {
  rug: { x: 13.2, y: 2.55, r: 1.55 },
  sofaLong: { x: 11.5, y: 0.45, w: 3.1, d: 0.95 },
  sofaShort: { x: 14.6, y: 0.45, w: 0.95, d: 2.5 },
  table: { x: 13.0, y: 2.55, r: 0.42 },
};

export const KIOSK = { x: 14.6, y: 6.55 };
export const RECEPTION = { x: 12.7, y: 10.25, w: 2.9, d: 0.85 };
export const SIGN = { x: 0.35, y: 11.25, w: 2.3, d: 0.1, h: 1.45, lift: 0.35 };
export const PLANTER = { x: 0.22, y: 4.3, w: 0.75, d: 3.2 };

export const PLANTS: { x: number; y: number; s: number }[] = [
  { x: 0.9, y: 11.1, s: 1.15 },
  { x: 1.9, y: 11.45, s: 0.8 },
  { x: 15.55, y: 4.1, s: 1.05 },
  { x: 11.2, y: 7.9, s: 0.95 },
  { x: 6.3, y: 11.5, s: 0.9 },
  { x: 15.35, y: 10.8, s: 1.1 },
];

/** Groups keep their table: slots are assigned in creation order. */
export function assignSlots(groups: AgentGroup[]): { group: AgentGroup; slot: TeamSlot; index: number }[] {
  return [...groups]
    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
    .slice(0, TEAM_SLOTS.length)
    .map((group, index) => ({ group, slot: TEAM_SLOTS[index]!, index }));
}

export interface Seat {
  /** Where the agent sits, on the floor. */
  agent: { x: number; y: number };
  chair: { x: number; y: number };
  /** The laptop in front of the agent, on the table top. */
  laptop: { x: number; y: number };
}

/**
 * Seats run around the back arc of the table, so every agent faces the room.
 * Angles are measured in the floor plane; 225 degrees points straight at the
 * back corner of the room.
 */
export function seatsFor(slot: TeamSlot, count: number): Seat[] {
  const n = Math.max(1, Math.min(MAX_SEATS, count));
  const angles = n === 1 ? [225] : n === 2 ? [196, 254] : [178, 225, 272];
  const { x, y, r } = slot.table;
  return angles.map((deg) => {
    const a = (deg * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    return {
      agent: { x: x + cos * (r + 0.42), y: y + sin * (r + 0.42) },
      chair: { x: x + cos * (r + 0.78), y: y + sin * (r + 0.78) },
      laptop: { x: x + cos * (r - 0.3), y: y + sin * (r - 0.3) },
    };
  });
}

export function inCircle(p: { x: number; y: number }, c: Circle) {
  return Math.hypot(p.x - c.x, p.y - c.y) <= c.r;
}

export function inRect(p: { x: number; y: number }, r: Rect) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.d;
}

export function clampToFloor(p: { x: number; y: number }) {
  return {
    x: Math.max(0.45, Math.min(ROOM_W - 0.45, p.x)),
    y: Math.max(0.45, Math.min(ROOM_D - 0.45, p.y)),
  };
}

/** Screen-space AABB of a wall painting on the sage wall (y = 0). */
export function wallYBounds(x1: number, x2: number, z1: number, z2: number) {
  const pts = [project(x1, 0, z2), project(x2, 0, z2), project(x1, 0, z1), project(x2, 0, z1)];
  return {
    x1: Math.min(...pts.map((p) => p.x)),
    x2: Math.max(...pts.map((p) => p.x)),
    y1: Math.min(...pts.map((p) => p.y)),
    y2: Math.max(...pts.map((p) => p.y)),
  };
}
