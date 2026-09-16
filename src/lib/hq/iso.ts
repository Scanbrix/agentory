// Isometric projection and flat-shaded drawing primitives for the HQ.
//
// World units are floor tiles on x (along the back-right wall) and y (along
// the back-left wall); z is height. The camera looks from the front corner,
// so the +x and +y faces of a box are the ones you can see.

export const TW = 64; // tile width on screen, px
export const TH = 32; // tile height on screen, px (2:1 dimetric)
export const ZU = 36; // px per unit of height

export interface Pt {
  x: number;
  y: number;
}

export function project(x: number, y: number, z = 0): Pt {
  return { x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) - z * ZU };
}

/** Screen point back to the floor plane (z = 0). */
export function unproject(sx: number, sy: number): Pt {
  const a = sx / (TW / 2); // x - y
  const b = sy / (TH / 2); // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/* ── Colour ──────────────────────────────────────────────────────────── */

const cache = new Map<string, [number, number, number]>();

function rgb(hex: string): [number, number, number] {
  const hit = cache.get(hex);
  if (hit) return hit;
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  const out: [number, number, number] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  cache.set(hex, out);
  return out;
}

/** Positive amount lightens towards white, negative darkens towards a warm brown-black. */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = rgb(hex);
  if (amount >= 0) {
    return `rgb(${Math.round(r + (255 - r) * amount)},${Math.round(g + (255 - g) * amount)},${Math.round(b + (255 - b) * amount)})`;
  }
  const k = 1 + amount;
  // Studio light: shadows cool slightly rather than going muddy.
  return `rgb(${Math.round(r * k + 4 * -amount)},${Math.round(g * k + 6 * -amount)},${Math.round(b * k + 18 * -amount)})`;
}

export function alpha(hex: string, a: number) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/* ── Primitives ──────────────────────────────────────────────────────── */

export interface Box {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
}

function poly(c: CanvasRenderingContext2D, pts: Pt[], fill: string) {
  c.beginPath();
  c.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i]!.x, pts[i]!.y);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  // A hairline in the same colour closes anti-aliasing seams between faces.
  c.strokeStyle = fill;
  c.lineWidth = 0.6;
  c.stroke();
}

/**
 * Flat-shaded box. Light comes from the upper left: tops brightest, the
 * +y face (towards the viewer's left) mid, the +x face (right) darkest.
 */
export function drawBox(
  c: CanvasRenderingContext2D,
  b: Box,
  base: string,
  opts: { top?: string; left?: string; right?: string } = {},
) {
  const z = b.z ?? 0;
  const { x, y, w, d, h } = b;
  const P = (px: number, py: number, pz: number) => project(px, py, pz);

  poly(c, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], opts.right ?? shade(base, -0.16));
  poly(c, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], opts.left ?? base);
  poly(c, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], opts.top ?? shade(base, 0.14));
}

/** A flat quad lying on a horizontal plane at height z. */
export function drawFlat(c: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, z: number, fill: string) {
  poly(c, [project(x, y, z), project(x + w, y, z), project(x + w, y + d, z), project(x, y + d, z)], fill);
}

/** Outline of a flat quad (for rug edges and hover rings). */
export function strokeFlat(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  stroke: string,
  width = 1.2,
  dash: number[] = [],
) {
  const pts = [project(x, y, z), project(x + w, y, z), project(x + w, y + d, z), project(x, y + d, z)];
  c.beginPath();
  c.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < 4; i++) c.lineTo(pts[i]!.x, pts[i]!.y);
  c.closePath();
  c.setLineDash(dash);
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.stroke();
  c.setLineDash([]);
}

/** Quad on the back-right wall (the y = 0 plane), spanning x1..x2 and z1..z2. */
export function drawWallY(c: CanvasRenderingContext2D, x1: number, x2: number, z1: number, z2: number, fill: string, y = 0) {
  poly(c, [project(x1, y, z1), project(x2, y, z1), project(x2, y, z2), project(x1, y, z2)], fill);
}

/** Quad on the back-left wall (the x = 0 plane), spanning y1..y2 and z1..z2. */
export function drawWallX(c: CanvasRenderingContext2D, y1: number, y2: number, z1: number, z2: number, fill: string, x = 0) {
  poly(c, [project(x, y1, z1), project(x, y2, z1), project(x, y2, z2), project(x, y1, z2)], fill);
}

/** Soft contact shadow on the floor, flattened to the isometric ellipse. */
export function drawShadow(c: CanvasRenderingContext2D, x: number, y: number, rx: number, a = 0.16) {
  const p = project(x, y, 0);
  c.save();
  c.translate(p.x, p.y);
  c.scale(1, 0.5);
  c.beginPath();
  c.arc(0, 0, rx * (TW / 2) * 1.05, 0, Math.PI * 2);
  c.fillStyle = `rgba(28,28,48,${a})`;
  c.fill();
  c.restore();
}

/**
 * Set the context so text drawn at (0,0) runs along the back-right wall,
 * starting at wall position `x` and height `z`. One local unit = 1/100 tile.
 */
export function wallYTransform(c: CanvasRenderingContext2D, base: DOMMatrix, x: number, z: number) {
  const o = project(x, 0, z);
  const m = new DOMMatrix([TW / 2 / 100, TH / 2 / 100, 0, ZU / 100, o.x, o.y]);
  c.setTransform(base.multiply(m));
}

/** As wallYTransform, on any plane parallel to the back-right wall (y = const). */
export function planeYTransform(c: CanvasRenderingContext2D, base: DOMMatrix, x: number, y: number, z: number) {
  const o = project(x, y, z);
  const m = new DOMMatrix([TW / 2 / 100, TH / 2 / 100, 0, ZU / 100, o.x, o.y]);
  c.setTransform(base.multiply(m));
}

/** As wallYTransform, for the back-left wall; text runs away from the viewer, so it is used for shapes, not words. */
export function wallXTransform(c: CanvasRenderingContext2D, base: DOMMatrix, y: number, z: number) {
  const o = project(0, y, z);
  const m = new DOMMatrix([-TW / 2 / 100, TH / 2 / 100, 0, ZU / 100, o.x, o.y]);
  c.setTransform(base.multiply(m));
}

/**
 * Readable text on the back-left wall: it runs from wall position `y` back
 * towards the corner, rising to the right the way painted signage reads.
 */
export function wallXReadableTransform(c: CanvasRenderingContext2D, base: DOMMatrix, y: number, z: number) {
  const o = project(0, y, z);
  const m = new DOMMatrix([TW / 2 / 100, -TH / 2 / 100, 0, ZU / 100, o.x, o.y]);
  c.setTransform(base.multiply(m));
}
