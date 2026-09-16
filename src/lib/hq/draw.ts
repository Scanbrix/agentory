// Painters for the HQ. Flat-shaded boxes, ellipses and quads, lit from the
// upper left. The room is a loft: terrazzo floor, a steel-and-glass curtain
// wall with the city behind it, a sage wall with wainscoting, a timber
// platform carrying the decision library, and round team tables under lamps.
// Characters are original voxel people: agents wear headsets, teammates walk.

import {
  TH,
  TW,
  ZU,
  alpha,
  drawBox,
  drawFlat,
  drawShadow,
  drawWallX,
  drawWallY,
  project,
  shade,
  wallYTransform,
  type Box,
} from "./iso";
import { KIOSK, LIBRARY, LOUNGE, PLANTER, PLATFORM, RECEPTION, ROOM_D, ROOM_W, SIGN, STEPS, WALL, WALL_H, type Circle } from "./layout";

export const INK = {
  terrazzo: "#e8e2d6",
  slabL: "#c9bfae",
  slabR: "#b3a893",
  glass: "#d6e3e1",
  steel: "#3b403d",
  sage: "#9aa88f",
  sageLow: "#86957b",
  rail: "#b9c3ad",
  cap: "#f3efe6",
  oak: "#cfae83",
  walnut: "#8e6f4e",
  deskTop: "#c7a97f",
  deskBody: "#a8875f",
  chair: "#4e463e",
  ink: "#26221c",
  paper: "#fffdf7",
  moss: "#4e8458",
  amber: "#be8024",
  accent: "#2f4c9a",
  slate: "#2f3935",
  lamp: "#f4d894",
  leaf: ["#6e9a60", "#58834d", "#8bb27a"],
};

/** next/font registers generated family names; the HQ reads them from CSS at runtime. */
const FONTS = { display: "ui-sans-serif, sans-serif", mono: "ui-monospace, monospace" };
export function setCanvasFonts(f: { display?: string; mono?: string }) {
  if (f.display) FONTS.display = `${f.display}, ui-sans-serif, sans-serif`;
  if (f.mono) FONTS.mono = `${f.mono}, ui-monospace, monospace`;
}

const SKIN = ["#eac7a3", "#d9a97a", "#b47d55", "#8c5c3d", "#f1d4b6"];
const HAIR = ["#2e2620", "#5b3c2a", "#8d6b40", "#1f1b18", "#b48a5c", "#6b4a3a"];
const BOOK = ["#6e62a8", "#3d8a82", "#c0862f", "#b06278", "#4e8a59", "#2f4c9a", "#9a7a55"];

export function hashOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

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
  c.beginPath();
  c.ellipse(b.x, b.y, rx, ry, 0, 0, Math.PI);
  c.lineTo(t.x - rx, t.y);
  c.ellipse(t.x, t.y, rx, ry, 0, Math.PI, 0, true);
  c.closePath();
  c.fillStyle = side;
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

/* ── Floor and walls ─────────────────────────────────────────────────── */

export function drawFloor(c: CanvasRenderingContext2D) {
  drawBox(c, { x: 0, y: 0, z: -0.34, w: ROOM_W, d: ROOM_D, h: 0.34 }, INK.slabL, { left: INK.slabL, right: INK.slabR, top: INK.terrazzo });

  // Terrazzo chips, placed deterministically so the floor never shimmers.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const chips = ["#cfc6b6", "#b8ab96", "#a4b39c", "#d9b9a0", "#f7f3ec", "#c4b39b"];
  for (let i = 0; i < 900; i++) {
    const p = project(rand() * ROOM_W, rand() * ROOM_D, 0);
    const s = 0.8 + rand() * 1.8;
    c.fillStyle = chips[i % chips.length]!;
    c.fillRect(p.x, p.y, s * 1.6, s);
  }
  // Large poured sections.
  c.strokeStyle = "rgba(120,100,70,0.07)";
  c.lineWidth = 1;
  for (let x = 4; x < ROOM_W; x += 4) {
    const a = project(x, 0);
    const b = project(x, ROOM_D);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  for (let y = 4; y < ROOM_D; y += 4) {
    const a = project(0, y);
    const b = project(ROOM_W, y);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
}

export function drawRugCircle(c: CanvasRenderingContext2D, k: Circle, rgbaPrefix: string, strength: number) {
  ellipse(c, k.x, k.y, 0.004, k.r);
  c.fillStyle = `${rgbaPrefix}${0.1 + strength * 0.08})`;
  c.fill();
  ellipse(c, k.x, k.y, 0.005, k.r - 0.12);
  c.setLineDash([6, 5]);
  c.strokeStyle = `${rgbaPrefix}${0.32 + strength * 0.4})`;
  c.lineWidth = 1.2 + strength;
  c.stroke();
  c.setLineDash([]);
}

export function drawWalls(c: CanvasRenderingContext2D) {
  /* Glass curtain wall along x = 0, with the city behind it. */
  drawBox(c, { x: -0.1, y: -0.22, z: 0, w: 0.1, d: ROOM_D + 0.22, h: WALL_H }, INK.steel, { right: INK.glass, left: INK.steel, top: INK.steel });
  let seed = 3;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0.2; y < ROOM_D - 0.3; ) {
    const w = 0.5 + rand() * 0.9;
    const h = 0.9 + rand() * 1.5;
    drawWallX(c, y, Math.min(ROOM_D, y + w), 0.2, Math.min(2.3, 0.2 + h), rand() > 0.5 ? "#c7d6d3" : "#bfcfcc");
    y += w + 0.08;
  }
  // Light across the glass.
  for (const y0 of [1.4, 5.2, 8.6]) {
    const pts = [project(0, y0, WALL_H), project(0, y0 + 0.7, WALL_H), project(0, y0 + 1.9, 0.2), project(0, y0 + 1.2, 0.2)];
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
    c.fillStyle = "rgba(255,255,255,0.22)";
    c.fill();
  }
  for (let y = 0; y <= ROOM_D + 0.01; y += WALL.mullionEvery) {
    drawWallX(c, Math.max(0, y - 0.035), Math.min(ROOM_D, y + 0.035), 0, WALL_H, INK.steel);
  }
  drawWallX(c, 0, ROOM_D, 2.32, 2.38, INK.steel);
  drawWallX(c, 0, ROOM_D, 0, 0.18, INK.steel);

  /* Sage wall along y = 0, with wainscoting. */
  drawBox(c, { x: -0.22, y: -0.22, z: 0, w: ROOM_W + 0.22, d: 0.22, h: WALL_H }, INK.sage, { left: INK.sage, right: shade(INK.sage, -0.14), top: INK.cap });
  drawWallY(c, 0, ROOM_W, 0, 1.0, INK.sageLow);
  drawWallY(c, 0, ROOM_W, 0.98, 1.05, INK.rail);
  drawWallY(c, 0, ROOM_W, 0, 0.1, shade(INK.sageLow, -0.1));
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
  /* Pinboard: one note per pinned note. */
  const k = WALL.pinboard;
  drawWallY(c, k.x1 - 0.07, k.x2 + 0.07, k.z1 - 0.07, k.z2 + 0.07, hovered === "pinned" ? shade(INK.walnut, 0.14) : INK.walnut);
  drawWallY(c, k.x1, k.x2, k.z1, k.z2, "#caa577");
  const colours = ["#fff1b0", "#dcecf1", "#f5dcd3", "#e4efd6"];
  const notes = Math.min(data.pinned, 8);
  for (let i = 0; i < notes; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x1 = k.x1 + 0.14 + col * 0.54;
    const z2 = k.z2 - 0.12 - row * 0.5;
    drawWallY(c, x1, x1 + 0.42, z2 - 0.38, z2, colours[i % colours.length]!);
    drawWallY(c, x1 + 0.18, x1 + 0.24, z2 - 0.07, z2 - 0.02, "#b2523c");
  }

  /* In-force board above the lounge. */
  const b = WALL.board;
  drawWallY(c, b.x1 - 0.08, b.x2 + 0.08, b.z1 - 0.08, b.z2 + 0.08, hovered === "board" ? shade(INK.walnut, 0.14) : INK.walnut);
  drawWallY(c, b.x1, b.x2, b.z1, b.z2, INK.slate);
  wallYTransform(c, base, b.x1, b.z2);
  c.textBaseline = "alphabetic";
  c.fillStyle = "rgba(233,226,208,0.75)";
  c.font = `700 11px ${FONTS.display}`;
  c.letterSpacing = "2.5px";
  c.fillText("DECISIONS IN FORCE", 16, 24);
  c.fillStyle = "#a9d8b0";
  c.font = `800 58px ${FONTS.display}`;
  c.letterSpacing = "0px";
  c.fillText(String(data.inForce), 14, 86);
  c.font = `500 12px ${FONTS.mono}`;
  c.fillStyle = data.toReview ? "#f0c278" : "rgba(233,226,208,0.55)";
  c.fillText(data.toReview ? `${data.toReview} waiting for review` : "review tray clear", 100, 80);
  c.setTransform(base);

  /* Wall clock with the real time. */
  wallYTransform(c, base, WALL.clock.x, WALL.clock.z);
  c.beginPath();
  c.arc(0, 0, 34, 0, Math.PI * 2);
  c.fillStyle = INK.cap;
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = INK.steel;
  c.stroke();
  const h = data.now.getHours() % 12;
  const m = data.now.getMinutes();
  const hand = (angle: number, len: number, width: number) => {
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.sin(angle) * len, -Math.cos(angle) * len);
    c.lineWidth = width;
    c.lineCap = "round";
    c.strokeStyle = INK.ink;
    c.stroke();
  };
  hand(((h + m / 60) / 12) * Math.PI * 2, 16, 4);
  hand((m / 60) * Math.PI * 2, 25, 2.5);
  c.setTransform(base);
}

/* ── The library platform ────────────────────────────────────────────── */

export function drawPlatform(c: CanvasRenderingContext2D, hovered: boolean) {
  const p = PLATFORM;
  drawBox(c, p, INK.walnut, { top: hovered ? shade(INK.oak, 0.06) : INK.oak, left: INK.walnut, right: shade(INK.walnut, -0.15) });
  c.strokeStyle = "rgba(110,80,45,0.16)";
  c.lineWidth = 1;
  for (let y = p.y + 0.5; y < p.y + p.d; y += 0.5) {
    const a = project(p.x, y, p.h);
    const b = project(p.x + p.w, y, p.h);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  drawBox(c, STEPS, INK.walnut, { top: INK.oak });
}

export function drawShelfBay(c: CanvasRenderingContext2D, s: Box, spines: ("in" | "old")[], hovered: boolean) {
  raised(c, PLATFORM.h, () => {
    drawBox(c, s, hovered ? shade(INK.walnut, 0.1) : INK.walnut);
    const face = s.y + s.d;
    const rows = [0.16, 0.98, 1.8];
    let i = 0;
    for (const z of rows) {
      drawWallY(c, s.x + 0.07, s.x + s.w - 0.07, z - 0.04, z + 0.66, shade(INK.walnut, -0.38), face + 0.001);
      let bx = s.x + 0.1;
      while (bx < s.x + s.w - 0.18 && i < spines.length) {
        const kind = spines[i]!;
        const bw = 0.09 + ((i * 7) % 3) * 0.02;
        const bh = 0.46 + ((i * 5) % 4) * 0.04;
        drawWallY(c, bx, bx + bw, z, z + bh, kind === "in" ? BOOK[i % BOOK.length]! : "#d8cfbd", face + 0.002);
        bx += bw + 0.018;
        i++;
      }
    }
  });
}

export function drawReviewDesk(c: CanvasRenderingContext2D, pending: number, hovered: boolean, t: number) {
  const { x, y, w, d } = LIBRARY.reviewDesk;
  raised(c, PLATFORM.h, () => {
    drawShadow(c, x + w / 2, y + d / 2, 1.0, 0.1);
    drawBox(c, { x: x + 0.06, y: y + 0.06, w: w - 0.12, d: d - 0.12, h: 0.7 }, hovered ? shade(INK.deskBody, 0.08) : INK.deskBody);
    drawBox(c, { x, y, z: 0.7, w, d, h: 0.08 }, INK.deskTop);
    drawBox(c, { x: x + 0.25, y: y + 0.16, z: 0.78, w: 0.8, d: 0.62, h: 0.06 }, "#6b5f50");
    const sheets = Math.min(pending, 10);
    for (let i = 0; i < sheets; i++) {
      drawBox(c, { x: x + 0.31 + (i % 2) * 0.02, y: y + 0.22, z: 0.84 + i * 0.035, w: 0.68, d: 0.5, h: 0.03 }, INK.paper, { right: "#e3dccd", left: "#efe9dc" });
    }
    if (pending > 0) {
      const sway = Math.sin(t / 500) * 0.03;
      drawBox(c, { x: x + 1.4, y: y + 0.5, z: 0.78, w: 0.03, d: 0.03, h: 0.55 }, "#6b5f50");
      drawBox(c, { x: x + 1.43, y: y + 0.5 + sway, z: 1.12, w: 0.26, d: 0.02, h: 0.18 }, INK.amber);
    }
  });
}

/* ── Team pods ───────────────────────────────────────────────────────── */

export function drawRoundTable(c: CanvasRenderingContext2D, k: Circle, h: number) {
  drawShadow(c, k.x, k.y, k.r * 0.9, 0.12);
  cylinder(c, k.x, k.y, 0, 0.1, h - 0.06, "#6b5f50", "#6b5f50");
  cylinder(c, k.x, k.y, h - 0.07, k.r, 0.07, INK.deskBody, INK.deskTop);
}

export function drawLaptop(c: CanvasRenderingContext2D, x: number, y: number, z: number, busy: boolean, t: number) {
  drawFlat(c, x - 0.17, y - 0.12, 0.34, 0.24, z + 0.002, "#dcd6ca");
  const glow = busy ? 0.6 + 0.4 * Math.abs(Math.sin(t / 240)) : 0.25;
  drawBox(c, { x: x - 0.16, y: y - 0.14, z, w: 0.32, d: 0.03, h: 0.22 }, "#34383f", { top: `rgba(160,205,225,${glow})` });
}

export function drawPodChair(c: CanvasRenderingContext2D, cx: number, cy: number, awayX: number, awayY: number) {
  drawBox(c, { x: cx - 0.05, y: cy - 0.05, w: 0.1, d: 0.1, h: 0.4 }, "#3a332c");
  drawBox(c, { x: cx - 0.3, y: cy - 0.26, z: 0.4, w: 0.6, d: 0.52, h: 0.1 }, INK.chair);
  // The backrest sits on the side away from the table.
  if (Math.abs(awayX) > Math.abs(awayY)) {
    const bx = awayX < 0 ? cx - 0.32 : cx + 0.22;
    drawBox(c, { x: bx, y: cy - 0.26, z: 0.48, w: 0.1, d: 0.52, h: 0.6 }, INK.chair);
  } else {
    const by = awayY < 0 ? cy - 0.34 : cy + 0.18;
    drawBox(c, { x: cx - 0.3, y: by, z: 0.48, w: 0.6, d: 0.1, h: 0.6 }, INK.chair);
  }
}

/** Pendant lamp over a table; it warms when the team is answering. */
export function drawLamp(c: CanvasRenderingContext2D, k: Circle, lampZ: number, busy: boolean, t: number, focused: boolean) {
  const top = project(k.x, k.y, 3.9);
  const hang = project(k.x, k.y, lampZ + 0.3);
  c.beginPath();
  c.moveTo(top.x, top.y);
  c.lineTo(hang.x, hang.y);
  c.strokeStyle = "rgba(38,34,28,0.55)";
  c.lineWidth = 1.2;
  c.stroke();

  const warm = busy ? 0.42 + 0.18 * Math.abs(Math.sin(t / 380)) : focused ? 0.34 : 0.22;
  const pool = project(k.x, k.y, 0.77);
  const { rx, ry } = ellipseRadii(k.r * 1.25);
  const g = c.createRadialGradient(pool.x, pool.y, 2, pool.x, pool.y, rx);
  g.addColorStop(0, `rgba(255,214,130,${warm})`);
  g.addColorStop(1, "rgba(255,214,130,0)");
  c.save();
  c.translate(pool.x, pool.y);
  c.scale(1, ry / rx);
  c.translate(-pool.x, -pool.y);
  c.beginPath();
  c.arc(pool.x, pool.y, rx, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();
  c.restore();

  // Shade: a cone between a small top ring and a wide lit rim.
  const b = project(k.x, k.y, lampZ);
  const tp = project(k.x, k.y, lampZ + 0.3);
  const rb = ellipseRadii(0.38);
  const rt = ellipseRadii(0.1);
  c.beginPath();
  c.moveTo(tp.x - rt.rx, tp.y);
  c.lineTo(b.x - rb.rx, b.y);
  c.ellipse(b.x, b.y, rb.rx, rb.ry, 0, Math.PI, 0, true);
  c.lineTo(tp.x + rt.rx, tp.y);
  c.closePath();
  c.fillStyle = INK.ink;
  c.fill();
  c.beginPath();
  c.ellipse(b.x, b.y, rb.rx, rb.ry, 0, 0, Math.PI * 2);
  c.fillStyle = busy ? "#ffe3a3" : INK.lamp;
  c.fill();
}

/* ── Lounge, kiosk, reception, sign, planter ─────────────────────────── */

export function drawLounge(c: CanvasRenderingContext2D) {
  const r = LOUNGE.rug;
  ellipse(c, r.x, r.y, 0.004, r.r);
  c.fillStyle = "#d9c9b3";
  c.fill();
  ellipse(c, r.x, r.y, 0.005, r.r - 0.18);
  c.strokeStyle = "rgba(142,111,78,0.35)";
  c.lineWidth = 2;
  c.stroke();

  const fabric = "#b0766a";
  const L = LOUNGE.sofaLong;
  const S = LOUNGE.sofaShort;
  drawShadow(c, L.x + L.w / 2, L.y + 0.6, 1.5, 0.1);
  drawBox(c, { x: L.x, y: L.y, w: L.w, d: 0.28, h: 0.92 }, shade(fabric, -0.05));
  drawBox(c, { x: S.x + S.w - 0.28, y: S.y, w: 0.28, d: S.d, h: 0.92 }, shade(fabric, -0.08));
  drawBox(c, { x: L.x, y: L.y + 0.28, w: L.w, d: L.d - 0.28, h: 0.42 }, fabric);
  drawBox(c, { x: S.x, y: S.y + L.d, w: S.w - 0.28, d: S.d - L.d, h: 0.42 }, fabric);
  drawBox(c, { x: L.x - 0.02, y: L.y, z: 0, w: 0.24, d: L.d, h: 0.62 }, shade(fabric, 0.05));
  drawBox(c, { x: S.x, y: S.y + S.d - 0.24, z: 0, w: S.w, d: 0.24, h: 0.62 }, shade(fabric, 0.05));

  const t = LOUNGE.table;
  cylinder(c, t.x, t.y, 0, t.r, 0.36, INK.walnut, INK.deskTop);
  drawBox(c, { x: t.x - 0.15, y: t.y - 0.08, z: 0.36, w: 0.11, d: 0.11, h: 0.12 }, "#e9e4da");
  drawBox(c, { x: t.x + 0.1, y: t.y + 0.05, z: 0.36, w: 0.11, d: 0.11, h: 0.12 }, INK.accent);
}

export function drawKiosk(c: CanvasRenderingContext2D, leds: string[], t: number, hovered: boolean) {
  const { x, y } = KIOSK;
  drawShadow(c, x + 0.4, y + 0.3, 0.55, 0.14);
  drawBox(c, { x, y, w: 0.8, d: 0.55, h: 0.1 }, INK.steel);
  drawBox(c, { x: x + 0.34, y: y + 0.2, z: 0.1, w: 0.12, d: 0.12, h: 1.05 }, INK.steel);
  const panel: Box = { x: x - 0.02, y: y + 0.18, z: 1.12, w: 0.84, d: 0.12, h: 0.72 };
  drawBox(c, panel, hovered ? "#4b504c" : INK.steel);
  const face = panel.y + panel.d;
  drawWallY(c, x + 0.05, x + 0.75, 1.18, 1.78, "#1f2422", face + 0.001);
  leds.forEach((col, i) => {
    const on = col === INK.amber ? 0.45 + 0.55 * Math.abs(Math.sin(t / 300 + i)) : 1;
    const z = 1.66 - i * 0.14;
    drawWallY(c, x + 0.12, x + 0.2, z, z + 0.07, alpha(col, 0.4 + 0.6 * on), face + 0.002);
    drawWallY(c, x + 0.26, x + 0.26 + 0.18 + ((i * 13) % 4) * 0.06, z + 0.02, z + 0.05, "rgba(233,226,208,0.35)", face + 0.002);
  });
}

export function drawReception(c: CanvasRenderingContext2D, hovered: boolean) {
  const { x, y, w, d } = RECEPTION;
  drawShadow(c, x + w / 2, y + d / 2, 1.4, 0.12);
  drawBox(c, { x, y, w, d, h: 0.94 }, hovered ? shade("#ddd4c4", 0.05) : "#ddd4c4", { right: "#c9bfae" });
  drawWallY(c, x, x + w, 0.3, 0.42, INK.sage, y + d + 0.001);
  drawBox(c, { x: x - 0.05, y: y - 0.05, z: 0.94, w: w + 0.1, d: d + 0.1, h: 0.08 }, INK.walnut, { top: INK.deskTop });
  drawBox(c, { x: x + 1.7, y: y + 0.25, z: 1.02, w: 0.46, d: 0.32, h: 0.04 }, "#2d3340");
  drawBox(c, { x: x + 0.4, y: y + 0.28, z: 1.02, w: 0.22, d: 0.22, h: 0.2 }, "#a0805d", { top: "#5b4636" });
}

/** Freestanding entrance sign carrying the company name. */
export function drawSign(c: CanvasRenderingContext2D, base: DOMMatrix, name: string, tagline: string, hovered: boolean) {
  const s = SIGN;
  drawShadow(c, s.x + s.w / 2, s.y + 0.1, 1.1, 0.14);
  drawBox(c, { x: s.x + 0.18, y: s.y, w: 0.08, d: s.d, h: s.lift + 0.1 }, INK.steel);
  drawBox(c, { x: s.x + s.w - 0.26, y: s.y, w: 0.08, d: s.d, h: s.lift + 0.1 }, INK.steel);
  const board: Box = { x: s.x, y: s.y, z: s.lift, w: s.w, d: s.d, h: s.h };
  drawBox(c, board, hovered ? "#3a3530" : INK.ink, { top: "#4a443c", right: "#1c1915" });

  const face = s.y + s.d;
  const o = project(s.x + 0.12, face, s.lift + s.h - 0.1);
  c.setTransform(base.multiply(new DOMMatrix([TW / 2 / 100, TH / 2 / 100, 0, ZU / 100, o.x, o.y])));
  const width = (s.w - 0.24) * 100;
  const face2 = (px: number) => `800 ${px}px ${FONTS.display}`;
  const upper = name.toUpperCase();
  c.fillStyle = "#f4ecdc";
  c.letterSpacing = "2px";
  c.textBaseline = "alphabetic";
  const fit = (text: string, max: number) => {
    let size = max;
    c.font = face2(size);
    while (c.measureText(text).width > width && size > 12) {
      size -= 1;
      c.font = face2(size);
    }
    return size;
  };
  const words = upper.split(" ");
  let lines = [upper];
  if (fit(upper, 34) < 24 && words.length > 1) {
    let best = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = i;
      }
    }
    lines = [words.slice(0, best).join(" "), words.slice(best).join(" ")];
  }
  const size = Math.min(34, ...lines.map((l) => fit(l, 34)));
  c.font = face2(size);
  lines.forEach((l, i) => c.fillText(l, 0, size + 6 + i * (size + 4)));
  c.font = `500 11px ${FONTS.mono}`;
  c.letterSpacing = "2px";
  c.fillStyle = "#9fcfa7";
  c.fillText(tagline.toUpperCase(), 1, size + 6 + lines.length * (size + 4) + 12);
  c.letterSpacing = "0px";
  c.setTransform(base);
}

export function drawPlanter(c: CanvasRenderingContext2D, t: number) {
  const p = PLANTER;
  drawBox(c, { ...p, h: 0.5 }, "#b8ae9e", { top: "#5b4636" });
  for (let i = 0; i < 4; i++) drawPlant(c, p.x + p.w / 2, p.y + 0.4 + i * 0.8, 0.85 + (i % 2) * 0.2, t, i + 11, true);
}

export function drawPlant(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, seed: number, potless = false) {
  const potH = potless ? 0.5 : 0.42 * s;
  if (!potless) {
    drawShadow(c, x, y + 0.05, 0.36 * s, 0.14);
    drawBox(c, { x: x - 0.22 * s, y: y - 0.22 * s, w: 0.44 * s, d: 0.44 * s, h: potH }, "#b8ae9e", { top: "#5b4636" });
  }
  const top = project(x, y, potH);
  const sway = Math.sin(t / 1400 + seed) * 0.05;
  const leaves = [
    { a: -0.55, l: 0.95 },
    { a: -0.15, l: 1.2 },
    { a: 0.25, l: 1.05 },
    { a: 0.6, l: 0.85 },
    { a: 0.05, l: 0.8 },
  ];
  leaves.forEach((leaf, i) => {
    const ang = leaf.a + sway * (i % 2 ? 1 : -1);
    const len = leaf.l * 42 * s;
    const tipX = top.x + Math.sin(ang) * len;
    const tipY = top.y - Math.cos(ang) * len;
    const midX = (top.x + tipX) / 2;
    const midY = (top.y + tipY) / 2;
    const nx = Math.cos(ang) * 9 * s;
    const ny = Math.sin(ang) * 9 * s;
    c.beginPath();
    c.moveTo(top.x, top.y);
    c.quadraticCurveTo(midX + nx, midY + ny, tipX, tipY);
    c.quadraticCurveTo(midX - nx, midY - ny, top.x, top.y);
    c.fillStyle = INK.leaf[(i + seed) % INK.leaf.length]!;
    c.fill();
  });
}

/* ── People ──────────────────────────────────────────────────────────── */

export interface Figure {
  name: string;
  jacket: string;
}

function head(c: CanvasRenderingContext2D, x: number, y: number, z: number, seed: number, headset: string | null, lookRight = false) {
  const skin = SKIN[seed % SKIN.length]!;
  const hair = HAIR[(seed >> 3) % HAIR.length]!;
  const hw = 0.46; // head width
  const hd = 0.4; // head depth
  const hh = 0.44; // head height
  // Hair at the back, then the head, then the top.
  drawBox(c, { x: x - hw / 2 - 0.02, y: y - hd / 2 - 0.03, z: z + 0.06, w: hw + 0.04, d: 0.09, h: hh - 0.06 }, hair);
  drawBox(c, { x: x - hw / 2, y: y - hd / 2, z, w: hw, d: hd, h: hh }, skin);
  drawBox(c, { x: x - hw / 2 - 0.025, y: y - hd / 2 - 0.03, z: z + hh - 0.06, w: hw + 0.05, d: hd + 0.05, h: 0.14 }, hair);
  // Fringe, on some heads.
  if ((seed >> 5) % 2) drawBox(c, { x: x - hw / 2 - 0.025, y: y + hd / 2 - 0.06, z: z + hh - 0.14, w: hw * 0.55, d: 0.09, h: 0.1 }, hair);

  // Eyes and a small smile on the face towards the viewer.
  const fy = y + hd / 2 + 0.002;
  const eye = lookRight ? 0.04 : 0;
  drawWallY(c, x - 0.13 + eye, x - 0.07 + eye, z + 0.2, z + 0.28, INK.ink, fy);
  drawWallY(c, x + 0.06 + eye, x + 0.12 + eye, z + 0.2, z + 0.28, INK.ink, fy);
  drawWallY(c, x - 0.05, x + 0.05, z + 0.1, z + 0.125, shade(skin, -0.35), fy);

  if (headset) {
    drawBox(c, { x: x - hw / 2 - 0.04, y: y - 0.05, z: z + hh + 0.06, w: hw + 0.08, d: 0.09, h: 0.05 }, "#2b2926");
    drawBox(c, { x: x + hw / 2 - 0.01, y: y - 0.09, z: z + 0.12, w: 0.08, d: 0.18, h: 0.22 }, "#2b2926");
    drawBox(c, { x: x + hw / 2 + 0.02, y: y + 0.07, z: z + 0.08, w: 0.04, d: 0.2, h: 0.04 }, "#2b2926");
    drawBox(c, { x: x + hw / 2 - 0.02, y: y + 0.25, z: z + 0.06, w: 0.08, d: 0.07, h: 0.07 }, headset);
  }
}

/** An agent at its desk: seated, headset on, typing when it is answering. */
export function drawAgent(c: CanvasRenderingContext2D, x: number, y: number, f: Figure, t: number, busy: boolean) {
  const seed = hashOf(f.name);
  const bob = busy ? Math.abs(Math.sin(t / 160)) * 0.025 : Math.sin(t / 1600 + seed) * 0.008;
  drawBox(c, { x: x - 0.3, y: y - 0.2, z: 0.46, w: 0.6, d: 0.4, h: 0.56 + bob }, f.jacket);
  // Collar.
  drawBox(c, { x: x - 0.1, y: y + 0.19, z: 0.86 + bob, w: 0.2, d: 0.02, h: 0.14 }, shade(f.jacket, 0.4));
  // Forearms reach the keyboard; the right one taps while answering.
  drawBox(c, { x: x - 0.42, y: y - 0.06, z: 0.7, w: 0.12, d: 0.54, h: 0.13 }, shade(f.jacket, -0.08));
  const tap = busy ? Math.sin(t / 90) * 0.03 : 0;
  drawBox(c, { x: x + 0.3, y: y - 0.06, z: 0.7 + tap, w: 0.12, d: 0.54, h: 0.13 }, shade(f.jacket, -0.12));
  head(c, x, y + 0.01, 1.04 + bob, seed, shade(f.jacket, 0.3), busy);
}

/**
 * A bot, standing at its spot on the floor.
 *
 * Deliberately not the same silhouette as a person: a squarer body and an
 * antenna, so at a glance you can tell who in the room is a colleague and who
 * is something you switched on.
 */
export function drawBot(c: CanvasRenderingContext2D, x: number, y: number, f: Figure, t: number, busy: boolean) {
  const seed = hashOf(f.name);
  const idle = Math.sin(t / 1100 + seed) * 0.012;
  const hum = busy ? Math.abs(Math.sin(t / 240)) * 0.03 : 0;
  const lift = idle + hum;

  drawShadow(c, x, y + 0.02, 0.34, 0.18);
  // A plinth, so it reads as equipment standing on the floor rather than a person.
  drawBox(c, { x: x - 0.26, y: y - 0.16, z: 0, w: 0.52, d: 0.32, h: 0.1 }, shade(f.jacket, -0.35));
  drawBox(c, { x: x - 0.22, y: y - 0.14, z: 0.1 + lift, w: 0.44, d: 0.28, h: 0.62 }, f.jacket);
  // Arms held close: it is waiting, not gesturing.
  drawBox(c, { x: x - 0.3, y: y - 0.1, z: 0.26 + lift, w: 0.08, d: 0.2, h: 0.34 }, shade(f.jacket, -0.12));
  drawBox(c, { x: x + 0.22, y: y - 0.1, z: 0.26 + lift, w: 0.08, d: 0.2, h: 0.34 }, shade(f.jacket, -0.12));
  // Head: a squared-off casing with a visor.
  drawBox(c, { x: x - 0.17, y: y - 0.13, z: 0.72 + lift, w: 0.34, d: 0.26, h: 0.3 }, shade(f.jacket, 0.22));
  drawBox(c, { x: x - 0.13, y: y + 0.12, z: 0.8 + lift, w: 0.26, d: 0.03, h: 0.12 }, busy ? "#f0c278" : "#2b2926");
  // Antenna, with a lamp that breathes while it is working.
  drawBox(c, { x: x - 0.015, y: y - 0.02, z: 1.02 + lift, w: 0.03, d: 0.03, h: 0.16 }, "#2b2926");
  const blink = busy ? 0.55 + 0.45 * Math.abs(Math.sin(t / 300)) : 0.5;
  drawBox(
    c,
    { x: x - 0.045, y: y - 0.05, z: 1.18 + lift, w: 0.09, d: 0.09, h: 0.09 },
    busy ? shade("#f0c278", blink - 0.5) : shade(f.jacket, 0.35),
  );
}

/** A teammate standing or walking. */
export function drawPerson(c: CanvasRenderingContext2D, x: number, y: number, f: Figure, t: number, moving: boolean, isSelf: boolean) {
  const seed = hashOf(f.name);
  const step = moving ? Math.sin(t / 110) : 0;
  const lift = moving ? Math.abs(Math.sin(t / 110)) * 0.04 : 0;

  if (isSelf) {
    const p = project(x, y, 0);
    const pulse = 0.5 + 0.5 * Math.sin(t / 700);
    c.save();
    c.translate(p.x, p.y);
    c.scale(1, 0.5);
    c.beginPath();
    c.arc(0, 0, 30 + pulse * 3, 0, Math.PI * 2);
    c.strokeStyle = `rgba(47,76,154,${0.35 + pulse * 0.25})`;
    c.lineWidth = 2.6;
    c.stroke();
    c.restore();
  }
  drawShadow(c, x, y + 0.02, 0.4, 0.2);

  const trousers = "#46404a";
  drawBox(c, { x: x - 0.23, y: y - 0.1 + step * 0.07, z: 0, w: 0.2, d: 0.22, h: 0.5 }, trousers);
  drawBox(c, { x: x + 0.03, y: y - 0.1 - step * 0.07, z: 0, w: 0.2, d: 0.22, h: 0.5 }, trousers);
  const z0 = 0.5 + lift;
  drawBox(c, { x: x - 0.41, y: y - 0.1 - step * 0.06, z: z0 + 0.12, w: 0.11, d: 0.22, h: 0.48 }, shade(f.jacket, -0.1));
  drawBox(c, { x: x - 0.3, y: y - 0.19, z: z0, w: 0.6, d: 0.38, h: 0.62 }, f.jacket);
  drawBox(c, { x: x + 0.3, y: y - 0.1 + step * 0.06, z: z0 + 0.12, w: 0.11, d: 0.22, h: 0.48 }, shade(f.jacket, -0.16));
  // Lanyard badge: teammates wear one, agents do not.
  drawWallY(c, x - 0.03, x + 0.13, z0 + 0.2, z0 + 0.38, INK.paper, y + 0.192);
  drawWallY(c, x + 0.0, x + 0.1, z0 + 0.33, z0 + 0.35, INK.accent, y + 0.193);
  head(c, x, y, z0 + 0.64, seed, null);
}

/* ── Retrieval slips (the signature moment) ─────────────────────────── */

export function drawSlip(c: CanvasRenderingContext2D, x: number, y: number, z: number, spin: number, fade: number) {
  const w = 0.34;
  const d = 0.24;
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
  drawShadow(c, x, y, 0.16, 0.12 * fade);
  c.beginPath();
  corners.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
  c.fillStyle = `rgba(255,253,247,${fade})`;
  c.fill();
  c.strokeStyle = `rgba(47,76,154,${0.55 * fade})`;
  c.lineWidth = 1.2;
  c.stroke();
  // Ruled lines on the slip.
  const a = corners[0]!;
  const b = corners[1]!;
  const dd = corners[3]!;
  for (let i = 1; i <= 2; i++) {
    const k = i / 3.2;
    c.beginPath();
    c.moveTo(a.x + (dd.x - a.x) * k + (b.x - a.x) * 0.15, a.y + (dd.y - a.y) * k + (b.y - a.y) * 0.15);
    c.lineTo(a.x + (dd.x - a.x) * k + (b.x - a.x) * 0.8, a.y + (dd.y - a.y) * k + (b.y - a.y) * 0.8);
    c.strokeStyle = `rgba(47,76,154,${0.4 * fade})`;
    c.lineWidth = 1;
    c.stroke();
  }
}

