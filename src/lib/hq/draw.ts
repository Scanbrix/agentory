// Painters for the office diorama. The room is a matte vinyl collectible
// standing on a plinth in a photo studio: soft walls with windows, a maple
// platform for the knowledge shelves, white tables banded in each team's
// colour, blobby toy plants, and round-headed figures. People have hair;
// agents wear a white helmet with a visor, an antenna, and team-coloured ears.

import {
  TH,
  TW,
  ZU,
  alpha,
  drawBox,
  drawFlat,
  drawShadow,
  drawWallY,
  planeYTransform,
  project,
  shade,
  wallXTransform,
  wallYTransform,
  type Box,
  type Pt,
} from "./iso";
import {
  KIOSK,
  LIBRARY,
  LOUNGE,
  PLANTER,
  PLATE,
  PLATFORM,
  PLINTH,
  RECEPTION,
  ROOM_D,
  ROOM_W,
  STEPS,
  WALL,
  WALL_H,
  type Circle,
} from "./layout";
import { hashOf, hairHex, lookFromSeed, skinHex, type Look } from "../look";

export const INK = {
  floor: "#ebe8e1",
  plinthTop: "#fbfaf7",
  plinthL: "#ecebe6",
  plinthLo: "#dddad2",
  plinthR: "#d9d6ce",
  plinthRLo: "#c9c5bb",
  wallX: "#efede7",
  wallY: "#e3e7ee",
  wallEndX: "#dcd9d1",
  wallEndY: "#ccd2db",
  cap: "#ffffff",
  maple: "#ecd6aa",
  mapleSide: "#d8ba86",
  mapleDark: "#c3a06a",
  white: "#fbfbf9",
  whiteSide: "#ebe9e3",
  whiteShade: "#d9d6ce",
  cavity: "#dedad2",
  charcoal: "#393942",
  ink: "#17171c",
  paper: "#ffffff",
  moss: "#2e9a5e",
  amber: "#f2a627",
  accent: "#5e63f0",
  sky: "#cfe1ee",
  skyLo: "#eaf2f6",
  leaf: ["#5eac60", "#4b9956", "#7cc27a"],
  // Kept for callers that still name the old loft materials.
  terrazzo: "#ebe8e1",
};

/** next/font registers generated family names; the diorama reads them from CSS at runtime. */
const FONTS = {
  display: "ui-sans-serif, sans-serif",
  body: "ui-sans-serif, system-ui, sans-serif",
  mono: "ui-monospace, monospace",
};
export function setCanvasFonts(f: { display?: string; body?: string; mono?: string }) {
  if (f.display) FONTS.display = `${f.display}, ui-sans-serif, sans-serif`;
  if (f.body) FONTS.body = `${f.body}, ui-sans-serif, system-ui, sans-serif`;
  if (f.mono) FONTS.mono = `${f.mono}, ui-monospace, monospace`;
}

const BOOK = ["#7076ef", "#35b89c", "#f0ae35", "#fb7a62", "#62b85a", "#9ca0f6", "#f7cb70"];
const BOT_LEGS = "#34343d";

/** Radii of a floor circle of radius r once projected. */
function ellipseRadii(r: number) {
  return { rx: r * (TW / 2) * Math.SQRT2, ry: r * (TH / 2) * Math.SQRT2 };
}

function ellipse(c: CanvasRenderingContext2D, x: number, y: number, z: number, r: number) {
  const p = project(x, y, z);
  const { rx, ry } = ellipseRadii(r);
  c.beginPath();
  c.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
}

/** A vertical cylinder: body band, then the lit top. */
function cylinder(c: CanvasRenderingContext2D, x: number, y: number, z: number, r: number, h: number, side: string, top: string) {
  const b = project(x, y, z);
  const t = project(x, y, z + h);
  const { rx, ry } = ellipseRadii(r);
  const g = c.createLinearGradient(b.x - rx, 0, b.x + rx, 0);
  g.addColorStop(0, shade(side, 0.12));
  g.addColorStop(0.45, side);
  g.addColorStop(1, shade(side, -0.14));
  c.beginPath();
  c.ellipse(b.x, b.y, rx, ry, 0, 0, Math.PI);
  c.lineTo(t.x - rx, t.y);
  c.ellipse(t.x, t.y, rx, ry, 0, Math.PI, 0, true);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.beginPath();
  c.ellipse(t.x, t.y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = top;
  c.fill();
}

/** Lift everything drawn inside `fn` by `z` units (linear projection makes this exact). */
function raised(c: CanvasRenderingContext2D, z: number, fn: () => void) {
  c.save();
  c.translate(0, -z * ZU);
  fn();
  c.restore();
}

function path(c: CanvasRenderingContext2D, pts: Pt[]) {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
}

/** Vertical gradient between two heights on screen, for moulded faces. */
function vgrad(c: CanvasRenderingContext2D, y1: number, y2: number, hi: string, lo: string) {
  const g = c.createLinearGradient(0, y1, 0, y2);
  g.addColorStop(0, hi);
  g.addColorStop(1, lo);
  return g;
}

/* ── Studio, plinth and floor ────────────────────────────────────────── */

/** The soft contact shadow the plinth throws on the studio sweep. */
export function drawPlinthShadow(c: CanvasRenderingContext2D) {
  const { m, depth } = PLINTH;
  const front = project(ROOM_W + m, ROOM_D + m, -depth);
  const left = project(-m, ROOM_D + m, -depth);
  const right = project(ROOM_W + m, -m, -depth);
  const cx = (left.x + right.x) / 2;
  const cy = front.y - 6;
  const rx = (right.x - left.x) / 2 + 30;
  c.save();
  c.translate(cx, cy);
  c.scale(1, 0.13);
  const g = c.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  g.addColorStop(0, "rgba(28,28,48,0.2)");
  g.addColorStop(0.6, "rgba(28,28,48,0.08)");
  g.addColorStop(1, "rgba(28,28,48,0)");
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, rx, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

export function drawFloor(c: CanvasRenderingContext2D) {
  const { m, depth } = PLINTH;
  const x0 = -m;
  const y0 = -m;
  const x1 = ROOM_W + m;
  const y1 = ROOM_D + m;
  const P = project;

  // Front-right face, in shade.
  const r = [P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, -depth), P(x1, y0, -depth)];
  path(c, r);
  c.fillStyle = vgrad(c, r[0]!.y, r[2]!.y, INK.plinthR, INK.plinthRLo);
  c.fill();
  // Front-left face, lit.
  const l = [P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, -depth), P(x0, y1, -depth)];
  path(c, l);
  c.fillStyle = vgrad(c, l[0]!.y, l[2]!.y, INK.plinthL, INK.plinthLo);
  c.fill();
  // Top rim.
  path(c, [P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)]);
  c.fillStyle = INK.plinthTop;
  c.fill();

  // A rounded moulded edge: a bright line on the lip, a soft one under it.
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(l[0]!.x, l[0]!.y);
  c.lineTo(l[1]!.x, l[1]!.y);
  c.lineTo(r[0]!.x, r[0]!.y);
  c.strokeStyle = "rgba(255,255,255,1)";
  c.lineWidth = 2;
  c.stroke();
  const d = 0.05;
  c.beginPath();
  c.moveTo(P(x0, y1, -d).x, P(x0, y1, -d).y);
  c.lineTo(P(x1, y1, -d).x, P(x1, y1, -d).y);
  c.lineTo(P(x1, y0, -d).x, P(x1, y0, -d).y);
  c.strokeStyle = "rgba(255,255,255,0.45)";
  c.lineWidth = 1.5;
  c.stroke();
  // The corner where the two faces meet catches a highlight.
  c.beginPath();
  c.moveTo(l[1]!.x, l[1]!.y);
  c.lineTo(l[2]!.x, l[2]!.y);
  c.strokeStyle = "rgba(255,255,255,0.55)";
  c.lineWidth = 1.2;
  c.stroke();

  // The floor, set a hair into the plinth.
  drawFlat(c, 0, 0, ROOM_W, ROOM_D, 0.002, INK.floor);
  c.beginPath();
  c.moveTo(P(0, ROOM_D).x, P(0, ROOM_D).y);
  c.lineTo(P(ROOM_W, ROOM_D).x, P(ROOM_W, ROOM_D).y);
  c.lineTo(P(ROOM_W, 0).x, P(ROOM_W, 0).y);
  c.strokeStyle = "rgba(23,23,28,0.07)";
  c.lineWidth = 1;
  c.stroke();

  // Large vinyl tiles.
  c.strokeStyle = "rgba(23,23,28,0.045)";
  c.lineWidth = 1;
  for (let x = 2; x < ROOM_W; x += 2) {
    const a = P(x, 0);
    const b = P(x, ROOM_D);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  for (let y = 2; y < ROOM_D; y += 2) {
    const a = P(0, y);
    const b = P(ROOM_W, y);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }

  // Daylight from the windows falls across the floor.
  for (const w of WINDOWS) {
    path(c, [P(0.05, w.y + 0.25), P(0.05, w.y + w.w - 0.1), P(2.6, w.y + w.w + 1.3), P(2.6, w.y + 1.6)]);
    const a = P(0.05, w.y + w.w / 2);
    const b = P(2.6, w.y + w.w / 2 + 1.4);
    const g = c.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fill();
  }
}

/** A team's vinyl mat. `strength` 0..1 brightens it when the team is in focus. */
export function drawRugCircle(c: CanvasRenderingContext2D, k: Circle, rgbaPrefix: string, strength: number) {
  ellipse(c, k.x, k.y, 0.004, k.r);
  c.fillStyle = `${rgbaPrefix}${0.14 + strength * 0.1})`;
  c.fill();
  ellipse(c, k.x, k.y, 0.005, k.r - 0.05);
  c.strokeStyle = `${rgbaPrefix}${0.36 + strength * 0.34})`;
  c.lineWidth = 2;
  c.stroke();
  if (strength > 0) {
    ellipse(c, k.x, k.y, 0.006, k.r - 0.22);
    c.strokeStyle = `rgba(255,255,255,${0.75 * strength})`;
    c.lineWidth = 1.5;
    c.stroke();
  }
}

/* ── Walls ───────────────────────────────────────────────────────────── */

const WALL_T = 0.24;
const WINDOWS = [
  { y: 0.7, w: 2.7 },
  { y: 4.6, w: 2.7 },
  { y: 8.5, w: 2.7 },
];

export function drawWalls(c: CanvasRenderingContext2D, base?: DOMMatrix) {
  /* Left wall along x = 0, with three big windows. */
  drawBox(c, { x: -WALL_T, y: -WALL_T, z: 0, w: WALL_T, d: ROOM_D + WALL_T, h: WALL_H }, INK.wallX, {
    right: INK.wallX,
    left: INK.wallEndX,
    top: INK.cap,
  });
  if (base) {
    for (const w of WINDOWS) {
      const zt = 2.6;
      const zb = 0.8;
      wallXTransform(c, base, w.y, zt);
      const W = w.w * 100;
      const H = (zt - zb) * 100;
      c.beginPath();
      c.roundRect(0, 0, W, H, 34);
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, INK.sky);
      g.addColorStop(1, INK.skyLo);
      c.fillStyle = g;
      c.fill();
      // A couple of soft clouds.
      c.fillStyle = "rgba(255,255,255,0.8)";
      const cx = W * (0.3 + ((w.y * 7) % 3) * 0.12);
      for (const [dx, dy, rr] of [
        [0, 0, 16],
        [18, 4, 12],
        [-16, 5, 11],
      ] as const) {
        c.beginPath();
        c.arc(cx + dx, H * 0.34 + dy, rr, 0, Math.PI * 2);
        c.fill();
      }
      // Frame, mullion and transom in white vinyl.
      c.beginPath();
      c.roundRect(0, 0, W, H, 34);
      c.lineWidth = 10;
      c.strokeStyle = "#ffffff";
      c.stroke();
      c.fillStyle = "#ffffff";
      c.fillRect(W / 2 - 4, 0, 8, H);
      c.fillRect(0, H * 0.46 - 4, W, 8);
      // Sill.
      c.beginPath();
      c.roundRect(-10, H - 2, W + 20, 14, 5);
      c.fill();
      c.fillStyle = "rgba(23,23,28,0.06)";
      c.fillRect(-6, H + 12, W + 12, 3);
      c.setTransform(base);
    }
  }
  // Skirting.
  const skirtX = [project(0, 0, 0.12), project(0, ROOM_D, 0.12), project(0, ROOM_D, 0), project(0, 0, 0)];
  path(c, skirtX);
  c.fillStyle = "#ffffff";
  c.fill();

  /* Back wall along y = 0, painted a cool grey-blue. */
  drawBox(c, { x: -WALL_T, y: -WALL_T, z: 0, w: ROOM_W + WALL_T, d: WALL_T, h: WALL_H }, INK.wallY, {
    left: INK.wallY,
    right: INK.wallEndY,
    top: INK.cap,
  });
  drawWallY(c, 0, ROOM_W, 0, 0.12, "#ffffff");
  // The corner seam where the two walls meet.
  const a = project(0, 0, 0);
  const b = project(0, 0, WALL_H);
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.strokeStyle = "rgba(23,23,28,0.08)";
  c.lineWidth = 1.2;
  c.stroke();
}

export interface WallData {
  roomName: string;
  tagline: string;
  inForce: number;
  toReview: number;
  pinned: number;
  now: Date;
}

export function drawWallFeatures(c: CanvasRenderingContext2D, base: DOMMatrix, data: WallData, hovered: string | null) {
  /* Notes board: one sticky note per pinned note. */
  const k = WALL.pinboard;
  wallYTransform(c, base, k.x1, k.z2);
  {
    const W = (k.x2 - k.x1) * 100;
    const H = (k.z2 - k.z1) * 100;
    c.fillStyle = "rgba(23,23,28,0.07)";
    c.beginPath();
    c.roundRect(3, 7, W, H, 16);
    c.fill();
    c.beginPath();
    c.roundRect(0, 0, W, H, 16);
    c.fillStyle = hovered === "pinned" ? "#ffffff" : "#fbfbf9";
    c.fill();
    const colours = ["#ffe38a", "#cfe7ff", "#ffd1c7", "#d6f1d2"];
    const notes = Math.min(data.pinned, 8);
    for (let i = 0; i < notes; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const nx = 16 + col * 52;
      const ny = 14 + row * 50;
      c.save();
      c.translate(nx + 20, ny + 20);
      c.rotate(((i * 37) % 7) * 0.02 - 0.06);
      c.beginPath();
      c.roundRect(-20, -20, 40, 40, 5);
      c.fillStyle = colours[i % colours.length]!;
      c.fill();
      c.fillStyle = "rgba(23,23,28,0.12)";
      c.fillRect(-12, -4, 22, 3);
      c.fillRect(-12, 4, 15, 3);
      c.beginPath();
      c.arc(0, -15, 3.2, 0, Math.PI * 2);
      c.fillStyle = "#5e63f0";
      c.fill();
      c.restore();
    }
  }
  c.setTransform(base);

  /* A small screen showing what the team has settled. */
  const b = WALL.board;
  wallYTransform(c, base, b.x1, b.z2);
  {
    const W = (b.x2 - b.x1) * 100;
    const H = (b.z2 - b.z1) * 100;
    c.fillStyle = "rgba(23,23,28,0.1)";
    c.beginPath();
    c.roundRect(3, 8, W, H, 18);
    c.fill();
    c.beginPath();
    c.roundRect(0, 0, W, H, 18);
    c.fillStyle = hovered === "board" ? "#2b2b33" : "#212128";
    c.fill();
    c.beginPath();
    c.roundRect(6, 6, W - 12, H - 12, 13);
    c.strokeStyle = "rgba(255,255,255,0.06)";
    c.lineWidth = 2;
    c.stroke();
    c.textBaseline = "alphabetic";
    c.fillStyle = "rgba(255,255,255,0.62)";
    c.font = `600 13px ${FONTS.body}`;
    c.fillText("Team decisions", 20, 30);
    c.fillStyle = "#ffffff";
    c.font = `700 60px ${FONTS.display}`;
    c.fillText(String(data.inForce), 18, 96);
    const numW = c.measureText(String(data.inForce)).width;
    c.font = `600 13px ${FONTS.body}`;
    c.fillStyle = data.toReview ? "#ffc466" : "rgba(255,255,255,0.45)";
    c.fillText(data.toReview ? `${data.toReview} to check` : "all checked", 18 + numW + 14, 92);
  }
  c.setTransform(base);

  /* Wall clock with the real time. */
  wallYTransform(c, base, WALL.clock.x, WALL.clock.z);
  c.fillStyle = "rgba(23,23,28,0.08)";
  c.beginPath();
  c.arc(3, 7, 34, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(0, 0, 34, 0, Math.PI * 2);
  c.fillStyle = "#ffffff";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "#dcd9d2";
  c.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    c.beginPath();
    c.arc(Math.sin(a) * 25, -Math.cos(a) * 25, i % 3 ? 1.4 : 2.4, 0, Math.PI * 2);
    c.fillStyle = "#b9b6ae";
    c.fill();
  }
  const h = data.now.getHours() % 12;
  const mnt = data.now.getMinutes();
  const hand = (angle: number, len: number, width: number, col: string) => {
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.sin(angle) * len, -Math.cos(angle) * len);
    c.lineWidth = width;
    c.lineCap = "round";
    c.strokeStyle = col;
    c.stroke();
  };
  hand(((h + mnt / 60) / 12) * Math.PI * 2, 15, 5, INK.ink);
  hand((mnt / 60) * Math.PI * 2, 23, 3, INK.ink);
  c.beginPath();
  c.arc(0, 0, 3.5, 0, Math.PI * 2);
  c.fillStyle = INK.accent;
  c.fill();
  c.setTransform(base);
}

/* ── The knowledge platform ──────────────────────────────────────────── */

export function drawPlatform(c: CanvasRenderingContext2D, hovered: boolean) {
  const p = PLATFORM;
  drawBox(c, p, INK.mapleSide, { top: hovered ? shade(INK.maple, 0.1) : INK.maple, left: INK.mapleSide, right: INK.mapleDark });
  c.strokeStyle = "rgba(150,110,50,0.14)";
  c.lineWidth = 1;
  for (let y = p.y + 0.6; y < p.y + p.d; y += 0.6) {
    const a = project(p.x, y, p.h);
    const b = project(p.x + p.w, y, p.h);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  // Rounded lip.
  const e1 = project(p.x, p.y + p.d, p.h);
  const e2 = project(p.x + p.w, p.y + p.d, p.h);
  const e3 = project(p.x + p.w, p.y, p.h);
  c.beginPath();
  c.moveTo(e1.x, e1.y);
  c.lineTo(e2.x, e2.y);
  c.lineTo(e3.x, e3.y);
  c.strokeStyle = "rgba(255,248,230,0.8)";
  c.lineWidth = 1.5;
  c.stroke();
  drawBox(c, STEPS, INK.mapleSide, { top: INK.maple, right: INK.mapleDark });
}

export function drawShelfBay(c: CanvasRenderingContext2D, s: Box, spines: ("in" | "old")[], hovered: boolean) {
  raised(c, PLATFORM.h, () => {
    drawBox(c, s, INK.whiteSide, { top: INK.white, left: hovered ? "#ffffff" : INK.whiteSide, right: INK.whiteShade });
    const face = s.y + s.d;
    const rows = [0.18, 1.0, 1.82];
    let i = 0;
    for (const z of rows) {
      drawWallY(c, s.x + 0.08, s.x + s.w - 0.08, z - 0.04, z + 0.64, INK.cavity, face + 0.001);
      let bx = s.x + 0.12;
      while (bx < s.x + s.w - 0.2 && i < spines.length) {
        const kind = spines[i]!;
        const bw = 0.1 + ((i * 7) % 3) * 0.02;
        const bh = 0.44 + ((i * 5) % 4) * 0.05;
        drawWallY(c, bx, bx + bw, z, z + bh, kind === "in" ? BOOK[i % BOOK.length]! : "#e4e1da", face + 0.002);
        bx += bw + 0.02;
        i++;
      }
    }
  });
}

export function drawReviewDesk(c: CanvasRenderingContext2D, pending: number, hovered: boolean, t: number) {
  const { x, y, w, d } = LIBRARY.reviewDesk;
  raised(c, PLATFORM.h, () => {
    drawShadow(c, x + w / 2, y + d / 2, 1.0, 0.1);
    drawBox(c, { x: x + 0.08, y: y + 0.08, w: w - 0.16, d: d - 0.16, h: 0.7 }, hovered ? "#ffffff" : INK.whiteSide, {
      top: INK.white,
      right: INK.whiteShade,
    });
    drawBox(c, { x, y, z: 0.7, w, d, h: 0.09 }, INK.mapleSide, { top: INK.maple, right: INK.mapleDark });
    drawBox(c, { x: x + 0.25, y: y + 0.16, z: 0.79, w: 0.8, d: 0.62, h: 0.05 }, "#cfcbc3", { top: "#dedad2" });
    const sheets = Math.min(pending, 10);
    for (let i = 0; i < sheets; i++) {
      drawBox(c, { x: x + 0.31 + (i % 2) * 0.02, y: y + 0.22, z: 0.84 + i * 0.035, w: 0.68, d: 0.5, h: 0.03 }, INK.paper, {
        right: "#e6e3dc",
        left: "#f2f0eb",
      });
    }
    if (pending > 0) {
      const sway = Math.sin(t / 500) * 0.03;
      drawBox(c, { x: x + 1.4, y: y + 0.5, z: 0.79, w: 0.03, d: 0.03, h: 0.55 }, "#bdb9b0");
      drawBox(c, { x: x + 1.43, y: y + 0.5 + sway, z: 1.12, w: 0.28, d: 0.02, h: 0.2 }, INK.amber, { left: INK.amber });
    }
  });
}

/* ── Team pods ───────────────────────────────────────────────────────── */

export function drawRoundTable(c: CanvasRenderingContext2D, k: Circle, h: number, band?: string) {
  drawShadow(c, k.x, k.y, k.r * 0.95, 0.12);
  cylinder(c, k.x, k.y, 0, 0.12, h - 0.08, "#dcd9d2", "#dcd9d2");
  cylinder(c, k.x, k.y, 0, 0.32, 0.04, "#d6d3cb", "#e4e1da");
  cylinder(c, k.x, k.y, h - 0.1, k.r, 0.1, band ?? "#e4e1da", "#fdfdfb");
  // Soft highlight on the table top.
  const p = project(k.x - 0.25, k.y - 0.25, h);
  const { rx, ry } = ellipseRadii(k.r * 0.45);
  c.beginPath();
  c.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = "rgba(255,255,255,0.7)";
  c.fill();
}

export function drawLaptop(c: CanvasRenderingContext2D, x: number, y: number, z: number, busy: boolean, t: number) {
  drawFlat(c, x - 0.17, y - 0.12, 0.34, 0.24, z + 0.002, "#dad7d0");
  const glow = busy ? 0.55 + 0.45 * Math.abs(Math.sin(t / 260)) : 0;
  drawBox(c, { x: x - 0.16, y: y - 0.14, z, w: 0.32, d: 0.03, h: 0.22 }, "#c9c6bf", {
    top: busy ? `rgba(150,156,255,${0.5 + glow * 0.5})` : "#b8b5ad",
    right: "#b3b0a8",
  });
}

export function drawPodChair(c: CanvasRenderingContext2D, cx: number, cy: number, awayX: number, awayY: number) {
  drawBox(c, { x: cx - 0.05, y: cy - 0.05, w: 0.1, d: 0.1, h: 0.4 }, "#c3bfb6");
  drawBox(c, { x: cx - 0.29, y: cy - 0.25, z: 0.4, w: 0.58, d: 0.5, h: 0.1 }, "#e2dfd8", { top: "#efece6", right: "#cdc9c0" });
  // The backrest sits on the side away from the table.
  if (Math.abs(awayX) > Math.abs(awayY)) {
    const bx = awayX < 0 ? cx - 0.31 : cx + 0.21;
    drawBox(c, { x: bx, y: cy - 0.25, z: 0.48, w: 0.1, d: 0.5, h: 0.58 }, "#e2dfd8", { top: "#f3f1ec", right: "#cdc9c0" });
  } else {
    const by = awayY < 0 ? cy - 0.33 : cy + 0.17;
    drawBox(c, { x: cx - 0.29, y: by, w: 0.58, d: 0.1, h: 0.58, z: 0.48 }, "#e2dfd8", { top: "#f3f1ec", right: "#cdc9c0" });
  }
}

/** A periwinkle pool of light on the table while the team is thinking. */
export function drawLamp(c: CanvasRenderingContext2D, k: Circle, _lampZ: number, busy: boolean, t: number, focused: boolean) {
  if (!busy && !focused) return;
  const warm = busy ? 0.26 + 0.12 * Math.abs(Math.sin(t / 420)) : 0.1;
  const pool = project(k.x, k.y, 0.78);
  const { rx, ry } = ellipseRadii(k.r * 1.35);
  const g = c.createRadialGradient(pool.x, pool.y, 2, pool.x, pool.y, rx);
  const col = busy ? "124,130,255" : "255,255,255";
  g.addColorStop(0, `rgba(${col},${warm})`);
  g.addColorStop(1, `rgba(${col},0)`);
  c.save();
  c.translate(pool.x, pool.y);
  c.scale(1, ry / rx);
  c.translate(-pool.x, -pool.y);
  c.beginPath();
  c.arc(pool.x, pool.y, rx, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();
  c.restore();
}

/* ── Lounge, kiosk, reception, plate, planter ────────────────────────── */

export function drawLounge(c: CanvasRenderingContext2D) {
  const r = LOUNGE.rug;
  ellipse(c, r.x, r.y, 0.004, r.r);
  c.fillStyle = "#f4e6c2";
  c.fill();
  ellipse(c, r.x, r.y, 0.005, r.r - 0.16);
  c.strokeStyle = "rgba(210,165,80,0.35)";
  c.lineWidth = 2;
  c.stroke();

  const fabric = "#f38c77";
  const L = LOUNGE.sofaLong;
  const S = LOUNGE.sofaShort;
  drawShadow(c, L.x + L.w / 2, L.y + 0.6, 1.5, 0.1);
  drawBox(c, { x: L.x, y: L.y, w: L.w, d: 0.3, h: 0.92 }, shade(fabric, -0.04), { top: shade(fabric, 0.14) });
  drawBox(c, { x: S.x + S.w - 0.3, y: S.y, w: 0.3, d: S.d, h: 0.92 }, shade(fabric, -0.08), { top: shade(fabric, 0.12) });
  drawBox(c, { x: L.x, y: L.y + 0.3, w: L.w, d: L.d - 0.3, h: 0.44 }, fabric, { top: shade(fabric, 0.18) });
  drawBox(c, { x: S.x, y: S.y + L.d, w: S.w - 0.3, d: S.d - L.d, h: 0.44 }, fabric, { top: shade(fabric, 0.18) });
  drawBox(c, { x: L.x - 0.02, y: L.y, z: 0, w: 0.26, d: L.d, h: 0.64 }, shade(fabric, 0.04), { top: shade(fabric, 0.2) });
  drawBox(c, { x: S.x, y: S.y + S.d - 0.26, z: 0, w: S.w, d: 0.26, h: 0.64 }, shade(fabric, 0.04), { top: shade(fabric, 0.2) });
  // Cushions.
  drawBox(c, { x: L.x + 0.45, y: L.y + 0.32, z: 0.44, w: 0.5, d: 0.16, h: 0.36 }, "#fff1d6", { top: "#fff8ea" });
  drawBox(c, { x: L.x + 1.6, y: L.y + 0.32, z: 0.44, w: 0.5, d: 0.16, h: 0.36 }, "#9ca0f6", { top: "#b8bbf9" });

  const t = LOUNGE.table;
  cylinder(c, t.x, t.y, 0, t.r, 0.38, "#e7e4dd", INK.white);
  drawBox(c, { x: t.x - 0.15, y: t.y - 0.08, z: 0.38, w: 0.11, d: 0.11, h: 0.12 }, "#ffffff", { right: "#e4e1da" });
  drawBox(c, { x: t.x + 0.08, y: t.y + 0.03, z: 0.38, w: 0.2, d: 0.14, h: 0.05 }, INK.accent);
}

export function drawKiosk(c: CanvasRenderingContext2D, leds: string[], t: number, hovered: boolean) {
  const { x, y } = KIOSK;
  drawShadow(c, x + 0.4, y + 0.3, 0.55, 0.12);
  cylinder(c, x + 0.4, y + 0.28, 0, 0.36, 0.08, "#e2dfd8", INK.white);
  drawBox(c, { x: x + 0.34, y: y + 0.2, z: 0.08, w: 0.12, d: 0.12, h: 1.05 }, "#dcd9d2");
  const panel: Box = { x: x - 0.02, y: y + 0.18, z: 1.12, w: 0.84, d: 0.12, h: 0.72 };
  drawBox(c, panel, hovered ? "#ffffff" : INK.whiteSide, { top: INK.white, right: INK.whiteShade });
  const face = panel.y + panel.d;
  drawWallY(c, x + 0.06, x + 0.74, 1.19, 1.77, "#26262e", face + 0.001);
  leds.forEach((col, i) => {
    const on = col === INK.amber ? 0.45 + 0.55 * Math.abs(Math.sin(t / 300 + i)) : 1;
    const z = 1.64 - i * 0.13;
    drawWallY(c, x + 0.13, x + 0.2, z, z + 0.07, alpha(col, 0.4 + 0.6 * on), face + 0.002);
    drawWallY(c, x + 0.26, x + 0.26 + 0.18 + ((i * 13) % 4) * 0.06, z + 0.02, z + 0.05, "rgba(255,255,255,0.3)", face + 0.002);
  });
}

export function drawReception(c: CanvasRenderingContext2D, hovered: boolean) {
  const { x, y, w, d } = RECEPTION;
  drawShadow(c, x + w / 2, y + d / 2, 1.4, 0.12);
  drawBox(c, { x, y, w, d, h: 0.94 }, hovered ? "#ffffff" : INK.whiteSide, { top: INK.white, right: INK.whiteShade });
  drawWallY(c, x, x + w, 0.34, 0.5, INK.accent, y + d + 0.001);
  drawBox(c, { x: x - 0.05, y: y - 0.05, z: 0.94, w: w + 0.1, d: d + 0.1, h: 0.09 }, INK.mapleSide, { top: INK.maple, right: INK.mapleDark });
  drawBox(c, { x: x + 1.7, y: y + 0.25, z: 1.03, w: 0.46, d: 0.32, h: 0.04 }, "#34343c");
  // A little service bell.
  const bell = project(x + 0.55, y + 0.4, 1.03);
  c.beginPath();
  c.ellipse(bell.x, bell.y, 9, 3.5, 0, 0, Math.PI * 2);
  c.fillStyle = "#d9d6ce";
  c.fill();
  c.beginPath();
  c.arc(bell.x, bell.y - 1, 7, Math.PI, 0);
  c.fillStyle = "#f2c14e";
  c.fill();
  c.beginPath();
  c.arc(bell.x, bell.y - 9, 1.6, 0, Math.PI * 2);
  c.fill();
}

/** The name plate moulded into the front of the plinth, carrying the company name. */
export function drawSign(c: CanvasRenderingContext2D, base: DOMMatrix, name: string, tagline: string, hovered: boolean) {
  const yF = ROOM_D + PLINTH.m;
  planeYTransform(c, base, PLATE.x, yF + 0.001, PLATE.z1);
  const W = PLATE.w * 100;
  const H = (PLATE.z1 - PLATE.z2) * 100;
  c.beginPath();
  c.roundRect(0, 0, W, H, 16);
  c.fillStyle = hovered ? "#ffffff" : "#f7f6f2";
  c.fill();
  c.strokeStyle = hovered ? "rgba(94,99,240,0.55)" : "rgba(23,23,28,0.07)";
  c.lineWidth = hovered ? 2.5 : 1.5;
  c.stroke();

  c.textBaseline = "alphabetic";
  const max = W - 44;
  let size = 30;
  c.font = `700 ${size}px ${FONTS.display}`;
  while (c.measureText(name).width > max && size > 14) {
    size -= 1;
    c.font = `700 ${size}px ${FONTS.display}`;
  }
  c.fillStyle = INK.ink;
  c.fillText(name, 22, H * 0.52);
  c.font = `600 14px ${FONTS.body}`;
  c.fillStyle = "#77777f";
  c.fillText(tagline, 23, H * 0.52 + 20);
  c.setTransform(base);
}

export function drawPlanter(c: CanvasRenderingContext2D, t: number) {
  const p = PLANTER;
  drawBox(c, { ...p, h: 0.46 }, INK.whiteSide, { top: "#8e6c4c", right: INK.whiteShade });
  for (let i = 0; i < 4; i++) drawShrub(c, p.x + p.w / 2, p.y + 0.4 + i * 0.8, 0.46, 0.8 + (i % 2) * 0.22, t, i + 11);
}

/** A blobby vinyl shrub sitting at height z. */
function drawShrub(c: CanvasRenderingContext2D, x: number, y: number, z: number, s: number, t: number, seed: number) {
  const top = project(x, y, z);
  const sway = Math.sin(t / 1500 + seed) * 1.2;
  const blobs = [
    { dx: -9, dy: -10, r: 11 },
    { dx: 9, dy: -12, r: 10 },
    { dx: 0, dy: -22, r: 12 },
    { dx: -4, dy: -34, r: 9 },
  ];
  blobs.forEach((b, i) => {
    const bx = top.x + (b.dx + sway * (i / 2)) * s;
    const by = top.y + b.dy * s;
    const rr = b.r * s;
    const g = c.createRadialGradient(bx - rr * 0.4, by - rr * 0.45, rr * 0.1, bx, by, rr * 1.05);
    const leaf = INK.leaf[(i + seed) % INK.leaf.length]!;
    g.addColorStop(0, shade(leaf, 0.25));
    g.addColorStop(0.55, leaf);
    g.addColorStop(1, shade(leaf, -0.14));
    c.beginPath();
    c.arc(bx, by, rr, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
  });
}

export function drawPlant(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, seed: number, potless = false) {
  const potH = potless ? 0.46 : 0.42 * s;
  if (!potless) {
    drawShadow(c, x, y + 0.05, 0.36 * s, 0.14);
    cylinder(c, x, y, 0, 0.22 * s, potH, seed % 2 ? "#e98d6c" : "#f2efe8", seed % 2 ? "#7a5a40" : "#8e6c4c");
  }
  drawShrub(c, x, y, potH, 0.95 * s, t, seed);
}

/* ── Figures ─────────────────────────────────────────────────────────── */

export interface Figure {
  name: string;
  jacket: string;
  look?: Look;
}

/** Fill the current path with a moulded left-to-right vinyl gradient. */
function vinyl(c: CanvasRenderingContext2D, x: number, w: number, color: string) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(color, 0.2));
  g.addColorStop(0.42, color);
  g.addColorStop(1, shade(color, -0.16));
  c.fillStyle = g;
  c.fill();
}

function blob(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function humanHead(c: CanvasRenderingContext2D, hx: number, hy: number, r: number, look: Look) {
  const skin = skinHex(look);
  const hair = hairHex(look);
  const style = look.hairStyle;

  if (style === "bob" || style === "curls") {
    blob(c, hx - r - 1.8, hy - r * 0.25, 2 * r + 3.6, r * 1.35, [r, r, 6, 6]);
    c.fillStyle = shade(hair, -0.08);
    c.fill();
  }

  const g = c.createRadialGradient(hx - r * 0.38, hy - r * 0.35, r * 0.1, hx, hy, r * 1.15);
  g.addColorStop(0, shade(skin, 0.24));
  g.addColorStop(0.6, skin);
  g.addColorStop(1, shade(skin, -0.12));
  c.beginPath();
  c.arc(hx, hy, r, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();

  if (style !== "bald") {
    c.beginPath();
    c.arc(hx, hy, r + 0.9, Math.PI * 1.03, Math.PI * 1.97);
    if (style === "side") {
      c.lineTo(hx + r * 0.95, hy - r * 0.02);
      c.quadraticCurveTo(hx + r * 0.2, hy - r * 0.55, hx - r * 0.35, hy - r * 0.22);
      c.quadraticCurveTo(hx - r * 0.8, hy - r * 0.05, hx - r - 0.9, hy + r * 0.15);
    } else if (style === "curls") {
      c.lineTo(hx + r + 1.2, hy + r * 0.1);
      c.quadraticCurveTo(hx + r * 0.2, hy - r * 0.72, hx - r - 1.2, hy + r * 0.08);
    } else {
      c.lineTo(hx + r + 0.4, hy - r * 0.05);
      c.quadraticCurveTo(hx + r * 0.1, hy - r * 0.62, hx - r - 0.4, hy - r * 0.08);
    }
    c.closePath();
    const hg = c.createLinearGradient(hx - r, hy - r, hx + r, hy);
    hg.addColorStop(0, shade(hair, 0.22));
    hg.addColorStop(1, shade(hair, -0.05));
    c.fillStyle = hg;
    c.fill();
  } else {
    c.beginPath();
    c.ellipse(hx - r * 0.35, hy - r * 0.42, r * 0.18, r * 0.1, -0.4, 0, Math.PI * 2);
    c.fillStyle = "rgba(255,255,255,0.35)";
    c.fill();
  }
  if (style === "bun") {
    c.beginPath();
    c.arc(hx + r * 0.2, hy - r - 2.6, r * 0.46, 0, Math.PI * 2);
    c.fillStyle = shade(hair, 0.1);
    c.fill();
  }
  if (style === "curls") {
    for (const [dx, dy, rr] of [
      [-r - 1.2, 1, 3.4],
      [r + 1.2, 1.4, 3.2],
      [-r * 0.2, -r - 1.6, 3],
    ] as const) {
      c.beginPath();
      c.arc(hx + dx, hy + dy, rr, 0, Math.PI * 2);
      c.fillStyle = shade(hair, dx < 0 ? 0.12 : -0.08);
      c.fill();
    }
  }

  c.fillStyle = "#1b1b20";
  c.beginPath();
  c.arc(hx - r * 0.36, hy + r * 0.16, 1.6, 0, Math.PI * 2);
  c.arc(hx + r * 0.36, hy + r * 0.16, 1.6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "rgba(255,120,110,0.25)";
  c.beginPath();
  c.arc(hx - r * 0.64, hy + r * 0.44, 2.3, 0, Math.PI * 2);
  c.arc(hx + r * 0.64, hy + r * 0.44, 2.3, 0, Math.PI * 2);
  c.fill();
}

function personExtras(c: CanvasRenderingContext2D, hx: number, hy: number, r: number, look: Look) {
  if (look.extra === "glasses") {
    c.strokeStyle = "#1b1b20";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(hx - r * 0.38, hy + r * 0.14, 3.4, 0, Math.PI * 2);
    c.arc(hx + r * 0.38, hy + r * 0.14, 3.4, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(hx - r * 0.38 + 3.4, hy + r * 0.14);
    c.lineTo(hx + r * 0.38 - 3.4, hy + r * 0.14);
    c.stroke();
  }
  if (look.extra === "cap") {
    const brim = look.top;
    c.beginPath();
    c.ellipse(hx, hy - r * 0.35, r + 2.2, r * 0.42, 0, Math.PI, 0);
    c.fillStyle = brim;
    c.fill();
    blob(c, hx - r - 1, hy - r - 4.2, 2 * r + 2, r * 0.7, [8, 8, 3, 3]);
    vinyl(c, hx - r - 1, 2 * r + 2, shade(brim, -0.08));
  }
  if (look.extra === "headphones") {
    c.strokeStyle = "#2a2a31";
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(hx, hy - 1, r + 2.2, Math.PI * 1.12, Math.PI * 1.88);
    c.stroke();
    for (const side of [-1, 1]) {
      c.beginPath();
      c.ellipse(hx + side * (r + 0.4), hy + 1, 3.2, 4.2, 0, 0, Math.PI * 2);
      c.fillStyle = side < 0 ? "#3a3a44" : "#22222a";
      c.fill();
    }
  }
}

function agentHead(
  c: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  r: number,
  accent: string,
  state: "idle" | "busy" | "waiting" | "off",
  t: number,
  seed: number,
) {
  // Antenna and its bulb: the lamp that says what the agent is doing.
  const bulbY = hy - r - 7.5;
  c.beginPath();
  c.moveTo(hx, hy - r + 1);
  c.lineTo(hx, bulbY + 2);
  c.strokeStyle = "#bdbab2";
  c.lineWidth = 1.7;
  c.lineCap = "round";
  c.stroke();
  const bulb =
    state === "waiting" ? INK.amber : state === "busy" ? "#8b90ff" : state === "off" ? "#c9c6be" : shade(accent, 0.15);
  if (state === "busy" || state === "waiting") {
    const pulse = 0.5 + 0.5 * Math.sin(t / (state === "waiting" ? 260 : 340));
    const halo = c.createRadialGradient(hx, bulbY, 1, hx, bulbY, 10);
    halo.addColorStop(0, state === "waiting" ? `rgba(242,166,39,${0.35 + pulse * 0.35})` : `rgba(120,126,255,${0.3 + pulse * 0.35})`);
    halo.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = halo;
    c.beginPath();
    c.arc(hx, bulbY, 10, 0, Math.PI * 2);
    c.fill();
  }
  c.beginPath();
  c.arc(hx, bulbY, 3, 0, Math.PI * 2);
  c.fillStyle = bulb;
  c.fill();

  // Team-coloured ear pods.
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc(hx + side * (r - 0.5), hy + 1.5, 3.4, 0, Math.PI * 2);
    c.fillStyle = shade(accent, side < 0 ? 0.1 : -0.1);
    c.fill();
  }

  // White helmet.
  const g = c.createRadialGradient(hx - r * 0.4, hy - r * 0.45, r * 0.1, hx, hy, r * 1.1);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.55, "#f3f2ee");
  g.addColorStop(1, "#d8d6cf");
  c.beginPath();
  c.arc(hx, hy, r, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();

  // Visor.
  const vw = r * 1.56;
  const vh = r * 0.74;
  blob(c, hx - vw / 2, hy - r * 0.16, vw, vh, vh / 2);
  c.fillStyle = "#22222a";
  c.fill();
  blob(c, hx - vw / 2 + 2.5, hy - r * 0.16 + 1.5, vw * 0.38, 2, 1);
  c.fillStyle = "rgba(255,255,255,0.18)";
  c.fill();

  // Eyes: dim at rest, bright and scanning while thinking, amber when it needs you.
  const blink = (t + seed * 17) % 3600 < 120 ? 0.25 : 1;
  const scan = state === "busy" ? Math.sin(t / 280) * r * 0.16 : 0;
  const eye = state === "waiting" ? "#ffcf7a" : state === "busy" ? "#e7e8ff" : state === "off" ? "#5a5a66" : "#9ea3ff";
  const eh = 4 * blink;
  c.fillStyle = eye;
  for (const side of [-1, 1]) {
    blob(c, hx + side * r * 0.34 - 1.7 + scan, hy + r * 0.2 - eh / 2, 3.4, eh, 1.7);
    c.fill();
  }
}

/** Beads orbiting a thinking agent's head. Call twice: behind the head, then in front. */
function orbit(c: CanvasRenderingContext2D, hx: number, hy: number, t: number, front: boolean) {
  for (let i = 0; i < 3; i++) {
    const a = t / 460 - i * 0.42;
    const inFront = Math.sin(a) >= 0;
    if (inFront !== front) continue;
    const ox = Math.cos(a) * 19;
    const oy = Math.sin(a) * 6.5;
    c.beginPath();
    c.arc(hx + ox, hy - 3 + oy, 2.6 - i * 0.6, 0, Math.PI * 2);
    c.fillStyle = `rgba(94,99,240,${(front ? 1 : 0.55) * (1 - i * 0.3)})`;
    c.fill();
  }
}

/** An agent at its desk: seated, lifted and thinking while it answers. */
export function drawAgent(c: CanvasRenderingContext2D, x: number, y: number, f: Figure, t: number, busy: boolean) {
  const seed = hashOf(f.name);
  const p = project(x, y, 0);
  const lift = busy ? 3.5 + Math.abs(Math.sin(t / 190)) * 1.6 : Math.sin(t / 1700 + seed) * 0.5;
  const seat = p.y - 0.46 * ZU;
  const bw = 22;
  const bh = 24;
  const bx = p.x - bw / 2;
  const by = seat - bh - lift;

  // Arms reaching for the laptop; one taps while thinking.
  const tap = busy ? Math.sin(t / 95) * 1.4 : 0;
  blob(c, bx - 4, by + 7, 7, 15, 3.5);
  c.fillStyle = shade(f.jacket, -0.06);
  c.fill();
  blob(c, bx + bw - 3, by + 7 + tap, 7, 15, 3.5);
  c.fillStyle = shade(f.jacket, -0.16);
  c.fill();

  blob(c, bx, by, bw, bh, [11, 11, 6, 6]);
  vinyl(c, bx, bw, f.jacket);
  // A small chest light, lit while working.
  c.beginPath();
  c.arc(p.x + 4.5, by + 9, 2, 0, Math.PI * 2);
  c.fillStyle = busy ? "#c9ccff" : "rgba(255,255,255,0.55)";
  c.fill();

  const hx = p.x;
  const hy = by - 9.5;
  if (busy) orbit(c, hx, hy, t, false);
  agentHead(c, hx, hy, 12.5, f.jacket, busy ? "busy" : "idle", t, seed);
  if (busy) orbit(c, hx, hy, t, true);
}

/**
 * A bot, standing on a collectible base on the floor.
 *
 * Same helmet as a seated agent, so it reads as an AI colleague, but it stands
 * apart on its own base: it takes tasks rather than sitting in a meeting.
 */
export function drawBot(c: CanvasRenderingContext2D, x: number, y: number, f: Figure, t: number, busy: boolean, waiting = false) {
  const seed = hashOf(f.name);
  const p = project(x, y, 0);
  drawShadow(c, x, y + 0.02, 0.36, 0.16);
  cylinder(c, x, y, 0, 0.34, 0.1, shade(f.jacket, -0.02), "#fbfbf9");

  const idle = Math.sin(t / 1100 + seed) * 0.7;
  const hum = busy ? 2.5 + Math.abs(Math.sin(t / 220)) * 1.6 : 0;
  const lift = idle + hum;
  const ground = p.y - 0.1 * ZU;

  blob(c, p.x - 7.5, ground - 10, 6.5, 10, 3);
  c.fillStyle = BOT_LEGS;
  c.fill();
  blob(c, p.x + 1, ground - 10, 6.5, 10, 3);
  c.fill();

  const bw = 22;
  const bh = 23;
  const bx = p.x - bw / 2;
  const by = ground - 9 - bh - lift;

  blob(c, bx - 4.5, by + 5, 7, 14, 3.5);
  c.fillStyle = shade(f.jacket, -0.06);
  c.fill();
  if (waiting) {
    // Hand up: it has stopped and needs a person.
    const wave = Math.sin(t / 180) * 1.2;
    c.save();
    c.translate(bx + bw + 1, by + 6);
    c.rotate(-2.6 + wave * 0.08);
    blob(c, -3.5, 0, 7, 17, 3.5);
    c.fillStyle = shade(f.jacket, -0.1);
    c.fill();
    c.restore();
  } else {
    blob(c, bx + bw - 2.5, by + 5, 7, 14, 3.5);
    c.fillStyle = shade(f.jacket, -0.16);
    c.fill();
  }

  blob(c, bx, by, bw, bh, [11, 11, 6, 6]);
  vinyl(c, bx, bw, f.jacket);
  c.beginPath();
  c.arc(p.x + 4.5, by + 9, 2, 0, Math.PI * 2);
  c.fillStyle = waiting ? "#ffcf7a" : busy ? "#c9ccff" : "rgba(255,255,255,0.55)";
  c.fill();

  const hx = p.x;
  const hy = by - 9.5;
  const state = waiting ? "waiting" : busy ? "busy" : "idle";
  if (busy && !waiting) orbit(c, hx, hy, t, false);
  agentHead(c, hx, hy, 12.5, f.jacket, state, t, seed);
  if (busy && !waiting) orbit(c, hx, hy, t, true);
}

/** A teammate standing or walking. Drawn in screen pixels from the feet. */
export function paintPerson(
  c: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  look: Look,
  t: number,
  moving: boolean,
  isSelf: boolean,
) {
  const seed = hashOf(`${look.top}${look.hairStyle}${look.skin}`);
  const phase = t / 115;
  const step = moving ? Math.sin(phase) : 0;
  const lift = moving ? Math.abs(Math.sin(phase)) * 1.8 : Math.sin(t / 1300 + seed) * 0.4;
  const k = look.build === "small" ? 0.84 : look.build === "tall" ? 1.12 : 1;
  const dress = look.outfit === "dress";

  if (isSelf) {
    const pulse = 0.5 + 0.5 * Math.sin(t / 700);
    c.save();
    c.translate(ox, oy);
    c.scale(1, 0.5);
    c.beginPath();
    c.arc(0, 0, 25 * k + pulse * 3, 0, Math.PI * 2);
    c.fillStyle = `rgba(94,99,240,${0.08 + pulse * 0.05})`;
    c.fill();
    c.lineWidth = 2.6;
    c.strokeStyle = `rgba(94,99,240,${0.5 + pulse * 0.3})`;
    c.stroke();
    c.restore();
  }

  const bw = 22 * k * (look.build === "tall" ? 0.92 : 1);
  const bh = (dress ? 28 : 22) * k;
  const bx = ox - bw / 2;
  const by = oy - (dress ? 6 : 10) * k - bh - lift;
  const hx = ox;
  const hy = by - 9.5 * k;
  const hr = 12 * k;

  if (!dress) {
    c.fillStyle = look.bottom;
    blob(c, ox - 8 * k, oy - 12 * k - Math.max(0, step) * 2.2, 7 * k, 12 * k, 3.5 * k);
    c.fill();
    blob(c, ox + 1 * k, oy - 12 * k - Math.max(0, -step) * 2.2, 7 * k, 12 * k, 3.5 * k);
    c.fill();
  } else {
    c.fillStyle = shade(look.top, -0.2);
    blob(c, ox - 5 * k, oy - 7 * k, 4.5 * k, 7 * k, 2 * k);
    c.fill();
    blob(c, ox + 1 * k, oy - 7 * k, 4.5 * k, 7 * k, 2 * k);
    c.fill();
  }

  if (look.outfit === "hoodie") {
    blob(c, hx - hr - 3, hy - hr * 0.1, 2 * hr + 6, hr * 1.45, [hr * 0.9, hr * 0.9, 8, 8]);
    c.fillStyle = shade(look.top, -0.18);
    c.fill();
  }

  const armH = 15 * k;
  blob(c, bx - 4.5 * k, by + 4 * k + step * 2.4, 7 * k, armH, 3.5 * k);
  c.fillStyle = shade(look.top, -0.06);
  c.fill();
  blob(c, bx + bw - 2.5 * k, by + 4 * k - step * 2.4, 7 * k, armH, 3.5 * k);
  c.fillStyle = shade(look.top, -0.16);
  c.fill();

  blob(c, bx, by, bw, bh, [11 * k, 11 * k, 6 * k, 6 * k]);
  vinyl(c, bx, bw, look.top);

  if (look.outfit === "hoodie") {
    blob(c, ox - 5 * k, by + bh * 0.42, 10 * k, 7 * k, 3);
    c.fillStyle = shade(look.top, -0.12);
    c.fill();
  }
  if (look.outfit === "shirt") {
    c.beginPath();
    c.moveTo(ox, by + 3 * k);
    c.lineTo(ox - 5 * k, by + 11 * k);
    c.lineTo(ox + 5 * k, by + 11 * k);
    c.closePath();
    c.fillStyle = "#fbfbf9";
    c.fill();
  }
  if (look.outfit === "overalls") {
    blob(c, ox - 5 * k, by + 2 * k, 10 * k, bh * 0.55, 3);
    c.fillStyle = look.bottom;
    c.fill();
    c.fillRect(ox - 6.5 * k, by + 2 * k, 3 * k, 11 * k);
    c.fillRect(ox + 3.5 * k, by + 2 * k, 3 * k, 11 * k);
  }
  if (dress) {
    c.beginPath();
    c.moveTo(bx + 3, by + bh * 0.45);
    c.lineTo(bx - 3, by + bh + 4);
    c.lineTo(bx + bw + 3, by + bh + 4);
    c.lineTo(bx + bw - 3, by + bh * 0.45);
    c.closePath();
    c.fillStyle = shade(look.top, -0.08);
    c.fill();
  }

  if (look.outfit === "tee" || look.outfit === "shirt") {
    blob(c, ox - 1, by + 9 * k, 7 * k, 8 * k, 1.8);
    c.fillStyle = "#ffffff";
    c.fill();
  }

  c.fillStyle = shade(look.bottom, -0.38);
  blob(c, ox - 8.2 * k, oy - 3.4 * k - Math.max(0, step) * 2.2, 8.2 * k, 3.6 * k, 1.6 * k);
  c.fill();
  blob(c, ox + 0.2 * k, oy - 3.4 * k - Math.max(0, -step) * 2.2, 8.2 * k, 3.6 * k, 1.6 * k);
  c.fill();

  humanHead(c, hx, hy, hr, look);
  personExtras(c, hx, hy, hr, look);
}

export function drawPerson(c: CanvasRenderingContext2D, x: number, y: number, f: Figure, t: number, moving: boolean, isSelf: boolean) {
  const look = f.look ?? lookFromSeed(hashOf(f.name));
  const p = project(x, y, 0);
  drawShadow(c, x, y + 0.02, 0.36, 0.2);
  paintPerson(c, p.x, p.y, look, t, moving, isSelf);
}

/* ── Travelling slips (the signature moment) ────────────────────────── */

export function drawSlip(c: CanvasRenderingContext2D, x: number, y: number, z: number, spin: number, fade: number) {
  const w = 0.36;
  const d = 0.26;
  const corners = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ].map(([u, v]) => {
    const cu = u! * Math.cos(spin) - v! * Math.sin(spin);
    const cv = u! * Math.sin(spin) + v! * Math.cos(spin);
    return project(x + cu, y + cv, z);
  });
  drawShadow(c, x, y, 0.16, 0.1 * fade);
  c.beginPath();
  corners.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
  c.fillStyle = `rgba(255,255,255,${fade})`;
  c.fill();
  c.lineJoin = "round";
  c.strokeStyle = `rgba(94,99,240,${0.7 * fade})`;
  c.lineWidth = 1.6;
  c.stroke();
  const a = corners[0]!;
  const b = corners[1]!;
  const dd = corners[3]!;
  for (let i = 1; i <= 2; i++) {
    const k = i / 3.2;
    c.beginPath();
    c.moveTo(a.x + (dd.x - a.x) * k + (b.x - a.x) * 0.18, a.y + (dd.y - a.y) * k + (b.y - a.y) * 0.18);
    c.lineTo(a.x + (dd.x - a.x) * k + (b.x - a.x) * 0.78, a.y + (dd.y - a.y) * k + (b.y - a.y) * 0.78);
    c.strokeStyle = `rgba(94,99,240,${0.45 * fade})`;
    c.lineWidth = 1.2;
    c.stroke();
  }
}
