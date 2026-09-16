"use client";

import { useEffect, useMemo, useRef } from "react";
import type { AgentGroup, Message, Peer, Thread } from "@/lib/types";
import type { Bot } from "@/lib/bots/types";
import type { Trace, TraceRetrieval } from "@/lib/traces";
import type { Identity } from "@/lib/identity";
import { tone } from "@/lib/palette";
import { project, unproject, type Box } from "@/lib/hq/iso";
import {
  KIOSK,
  LAMP_Z,
  LIBRARY,
  LOUNGE,
  PLANTER,
  PLANTS,
  PLATFORM,
  RECEPTION,
  ROOM_D,
  ROOM_W,
  SIGN,
  STEPS,
  TABLE_H,
  WALL,
  WALL_H,
  ZONES,
  assignBotSpots,
  assignSlots,
  clampToFloor,
  inCircle,
  inRect,
  seatsFor,
  wallYBounds,
  type ZoneId,
} from "@/lib/hq/layout";
import {
  INK,
  drawAgent,
  drawFloor,
  drawKiosk,
  drawLamp,
  drawLaptop,
  drawLounge,
  drawPerson,
  drawPlanter,
  drawPlant,
  drawPlatform,
  drawPodChair,
  drawReception,
  drawReviewDesk,
  drawRoundTable,
  drawRugCircle,
  drawShelfBay,
  drawSign,
  drawSlip,
  drawWallFeatures,
  drawWalls,
  drawBot,
  setCanvasFonts,
} from "@/lib/hq/draw";

export type NearTarget =
  | { kind: "group"; group: AgentGroup }
  | { kind: "zone"; zone: ZoneId }
  | { kind: "bot"; bot: Bot }
  | null;

export interface HQProps {
  me: Identity;
  peersRef: React.RefObject<Peer[]>;
  peers: Peer[];
  groups: AgentGroup[];
  /** Bots stand on the floor: creating one puts a character in the room. */
  bots: Bot[];
  /** Bot ids with a run in flight, and ones stopped waiting on a person. */
  botsBusy: Set<string>;
  botsWaiting: Set<string>;
  roomName: string;
  tagline: string;
  inForce: number;
  decisionTotal: number;
  reviewCount: number;
  pinnedCount: number;
  /** One spine per reviewed decision, in order: in force or replaced. */
  spines: ("in" | "old")[];
  health: { presence: boolean; db: string };
  traces: Trace[];
  messages: Message[];
  threads: Thread[];
  focusedGroupId: string | null;
  selfThreadTitle: string | null;
  /** Pixels on the right covered by a panel; the room slides left to stay in view. */
  rightInset: number;
  leftInset: number;
  onMove: (x: number, y: number) => void;
  onOpenGroup: (g: AgentGroup) => void;
  onOpenBot: (botId: string) => void;
  onOpenPeer: (p: Peer) => void;
  onOpenZone: (z: ZoneId) => void;
  onNear: (t: NearTarget) => void;
}

interface View {
  scale: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
}

interface Slip {
  ref: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  start: number;
  dur: number;
  spin: number;
}

interface Tag {
  text: string;
  x: number;
  y: number;
  z: number;
  start: number;
  dur: number;
  tone: "moss" | "faint" | "accent";
}

const SPEED = 0.058;
const WORLD = (() => {
  const minX = project(0, ROOM_D).x - 30;
  const maxX = project(ROOM_W, 0).x + 30;
  const minY = project(0, 0, WALL_H).y - 54;
  const maxY = project(ROOM_W, ROOM_D, 0).y + 24;
  return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
})();
const TOP_PAD = 66;
const BOTTOM_PAD = 36;
/** Slips leave the library platform, just in front of the shelves. */
const SLIP_ORIGIN = { x: PLATFORM.x + 2.4, y: PLATFORM.y + 2.2 };

const TIP: Record<string, string> = {
  library: "Decision library — confirmed records every agent retrieves from. Click to open.",
  review: "Review desk — candidates wait here. Agents cannot see them until a person confirms.",
  inspector: "Status kiosk — health checks and traces. Evidence that the memory layer works.",
  pinned: "Pinboard — freeform notes injected into every agent's prompt.",
  board: "In-force board — how many confirmed decisions currently govern.",
  reception: "Reception — add a new agent group to the room.",
  lounge: "How it works — the connect, extract, BYOK, shared-memory story.",
  sign: "Entrance sign — click to rename the company. Everyone in the room sees the new name.",
};

function fit(w: number, h: number, left: number, right: number): View {
  const availW = Math.max(320, w - left - right - 24);
  const availH = Math.max(240, h - TOP_PAD - BOTTOM_PAD);
  const scale = Math.min(availW / WORLD.w, availH / WORLD.h, 1.6);
  return {
    scale,
    ox: left + (availW - WORLD.w * scale) / 2 + 12 - WORLD.minX * scale,
    oy: TOP_PAD + (availH - WORLD.h * scale) / 2 - WORLD.minY * scale,
    w,
    h,
  };
}

function boxBounds(b: Box) {
  const z = b.z ?? 0;
  const pts = [
    project(b.x, b.y, z),
    project(b.x + b.w, b.y, z),
    project(b.x, b.y + b.d, z),
    project(b.x + b.w, b.y + b.d, z),
    project(b.x, b.y, z + b.h),
    project(b.x + b.w, b.y, z + b.h),
    project(b.x, b.y + b.d, z + b.h),
    project(b.x + b.w, b.y + b.d, z + b.h),
  ];
  return {
    x1: Math.min(...pts.map((p) => p.x)),
    x2: Math.max(...pts.map((p) => p.x)),
    y1: Math.min(...pts.map((p) => p.y)),
    y2: Math.max(...pts.map((p) => p.y)),
  };
}

function tipFor(id: string | null, groups: AgentGroup[]): string | null {
  if (!id) return null;
  if (id.startsWith("group:")) {
    const g = groups.find((x) => x.id === id.slice(6));
    return g ? `${g.name} — agent group. Click to open its thread.` : "Agent group";
  }
  if (id.startsWith("zone:")) return TIP[id.slice(5)] ?? null;
  if (id.startsWith("peer:")) return "Teammate — click to see the thread they are in.";
  if (id.startsWith("bot:")) return "Bot — click to give it a task or read its last run.";
  return null;
}

export default function HQ(props: HQProps) {
  const {
    me,
    peers,
    groups,
    bots,
    botsBusy,
    botsWaiting,
    traces,
    messages: _messages,
    threads,
    focusedGroupId,
    rightInset,
    leftInset,
    onOpenGroup,
    onOpenBot,
    onOpenPeer,
    onOpenZone,
  } = props;

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<View>({ scale: 1, ox: 0, oy: 0, w: 0, h: 0 });
  const targetViewRef = useRef<View>({ scale: 1, ox: 0, oy: 0, w: 0, h: 0 });
  const insetsRef = useRef({ left: leftInset, right: rightInset });
  const self = useRef({ x: 4.2, y: 10.4, tx: null as number | null, ty: null as number | null, moving: false });
  const keys = useRef(new Set<string>());
  const lerped = useRef(new Map<string, { x: number; y: number; moving: boolean }>());
  const hoverRef = useRef<string | null>(null);
  const nearRef = useRef<string | null>(null);
  const slips = useRef<Slip[]>([]);
  const tags = useRef<Tag[]>([]);
  const seenTraces = useRef<Set<string> | null>(null);
  const seenBots = useRef<Set<string> | null>(null);
  /** When each bot appeared, so it can rise into the room rather than blink in. */
  const arrivals = useRef(new Map<string, number>());
  const lastSent = useRef(0);
  const reducedMotion = useRef(false);
  const anchorEls = useRef(new Map<string, HTMLDivElement>());
  const anchors = useRef(new Map<string, { x: number; y: number; z: number; ax: number; ay: number }>());
  const peerEls = useRef(new Map<string, HTMLDivElement>());
  const monoFace = useRef("ui-monospace, monospace");

  // Latest props for the render loop, which must not re-subscribe every render.
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  useEffect(() => {
    insetsRef.current = { left: leftInset, right: rightInset };
    const { w, h } = viewRef.current;
    if (w) targetViewRef.current = fit(w, h, leftInset, rightInset);
  }, [leftInset, rightInset]);

  const placed = useMemo(() => assignSlots(groups), [groups]);
  const placedBots = useMemo(() => assignBotSpots(bots), [bots]);

  /* ── A new bot walks in ─────────────────────────────────────────────── */
  useEffect(() => {
    // First pass is the room loading, not six bots arriving at once.
    if (seenBots.current === null) {
      seenBots.current = new Set(bots.map((b) => b.id));
      return;
    }
    const now = performance.now();
    for (const { bot, spot } of placedBots) {
      if (seenBots.current.has(bot.id)) continue;
      seenBots.current.add(bot.id);
      arrivals.current.set(bot.id, now);
      tags.current.push({ text: `${bot.name} joined`, x: spot.x, y: spot.y, z: 1.6, start: now, dur: 2800, tone: "accent" });
    }
    // A deleted bot should be able to arrive again if it is recreated.
    const alive = new Set(bots.map((b) => b.id));
    for (const id of seenBots.current) if (!alive.has(id)) seenBots.current.delete(id);
  }, [bots, placedBots]);

  /* ── Who is answering, and what they last said ─────────────────────── */
  const answering = useMemo(() => {
    const set = new Set<string>();
    for (const t of traces) if (t.status === "running" && t.kind === "turn" && t.group_id) set.add(`${t.group_id}:${t.agent_name}`);
    return set;
  }, [traces]);

  /* ── Spawn slips when a new trace appears ──────────────────────────── */
  useEffect(() => {
    if (seenTraces.current === null) {
      seenTraces.current = new Set(traces.map((t) => t.id));
      return;
    }
    const now = performance.now();
    for (const t of traces) {
      if (seenTraces.current.has(t.id)) continue;
      seenTraces.current.add(t.id);
      if (t.kind === "probe") continue;
      const r = t.retrieval as TraceRetrieval;
      const slot = placed.find((p) => p.group.id === t.group_id);
      const origin = SLIP_ORIGIN;
      if (!r?.included || !slot) continue;
      const seats = seatsFor(slot.slot, slot.group.agents?.length ?? 1);
      const target = seats.find((s, i) => slot.group.agents?.[i]?.name === t.agent_name) ?? seats[0]!;
      const to = { x: target.laptop.x, y: target.laptop.y };

      if (r.included.length === 0) {
        tags.current.push({ text: "no record matched", x: origin.x, y: origin.y, z: 1.5, start: now, dur: 2600, tone: "faint" });
      }
      r.included.slice(0, 4).forEach((inc, i) => {
        slips.current.push({
          ref: inc.ref,
          from: origin,
          to,
          start: now + i * 170,
          dur: reducedMotion.current ? 1 : 1250,
          spin: (i % 2 ? 1 : -1) * (0.6 + i * 0.3),
        });
      });
      if (r.included.length) {
        tags.current.push({
          text: `+${r.included.length} decision${r.included.length === 1 ? "" : "s"}`,
          x: to.x,
          y: to.y,
          z: 1.9,
          start: now + (reducedMotion.current ? 0 : 1250 + (r.included.length - 1) * 170),
          dur: 2200,
          tone: "moss",
        });
      }
      r.filtered
        .filter((f) => f.reason === "superseded")
        .slice(0, 2)
        .forEach((f, i) => {
          tags.current.push({
            text: `${f.ref} held back · replaced`,
            x: origin.x - 0.4,
            y: origin.y + 0.2,
            z: 1.7 + i * 0.42,
            start: now + 200 + i * 200,
            dur: 2800,
            tone: "faint",
          });
        });
    }
  }, [traces, placed]);

  /* ── Fonts for canvas text, reduced motion ─────────────────────────── */
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const mono = css.getPropertyValue("--font-plex-mono").trim();
    setCanvasFonts({ display: css.getPropertyValue("--font-archivo").trim(), mono });
    if (mono) monoFace.current = `${mono}, ui-monospace, monospace`;
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Arrive on the front walkway, between the sign and reception, so the loft reads as a whole.
    self.current.x = 6.6 + Math.random() * 1.4;
    self.current.y = 11.15 + Math.random() * 0.4;
  }, []);

  /* ── Resize ────────────────────────────────────────────────────────── */
  useEffect(() => {
    const wrap = wrapRef.current;
    const cvs = canvasRef.current;
    if (!wrap || !cvs) return;
    const onResize = () => {
      const { width, height } = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cvs.width = Math.round(width * dpr);
      cvs.height = Math.round(height * dpr);
      cvs.style.width = `${width}px`;
      cvs.style.height = `${height}px`;
      const v = fit(width, height, insetsRef.current.left, insetsRef.current.right);
      targetViewRef.current = v;
      if (!viewRef.current.w) viewRef.current = v;
      else viewRef.current = { ...viewRef.current, w: width, h: height };
    };
    onResize();
    const ro = new ResizeObserver(onResize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  /* ── Keyboard ──────────────────────────────────────────────────────── */
  useEffect(() => {
    const typing = (e: Event) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) || document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        keys.current.add(k);
        self.current.tx = null;
        self.current.ty = null;
        e.preventDefault();
      }
      if (k === "e" && nearRef.current) activate(nearRef.current);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
    // activate reads the latest props through `live`.
  }, []);

  function activate(id: string) {
    const p = live.current;
    if (id.startsWith("group:")) {
      const g = p.groups.find((x) => x.id === id.slice(6));
      if (g) p.onOpenGroup(g);
    } else if (id.startsWith("bot:")) {
      p.onOpenBot(id.slice(4));
    } else if (id.startsWith("zone:")) {
      p.onOpenZone(id.slice(5) as ZoneId);
    } else if (id.startsWith("peer:")) {
      const pr = p.peersRef.current?.find((x) => x.id === id.slice(5));
      if (pr) p.onOpenPeer(pr);
    }
  }

  /* ── Hit testing ───────────────────────────────────────────────────── */
  function worldPoint(clientX: number, clientY: number) {
    const rect = canvasRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - rect.left - v.ox) / v.scale, y: (clientY - rect.top - v.oy) / v.scale };
  }

  function hitTest(sp: { x: number; y: number }): string | null {
    const p = live.current;
    const within = (b: ReturnType<typeof boxBounds>) => sp.x >= b.x1 && sp.x <= b.x2 && sp.y >= b.y1 && sp.y <= b.y2;
    const inWall = (b: ReturnType<typeof wallYBounds>) => sp.x >= b.x1 && sp.x <= b.x2 && sp.y >= b.y1 && sp.y <= b.y2;

    for (const pr of p.peersRef.current ?? []) {
      if (pr.id === p.me.id) continue;
      const l = lerped.current.get(pr.id);
      if (!l) continue;
      if (within(boxBounds({ x: l.x - 0.3, y: l.y - 0.2, w: 0.6, d: 0.4, h: 1.5 }))) return `peer:${pr.id}`;
    }

    if (within(boxBounds({ x: SIGN.x - 0.1, y: SIGN.y - 0.25, z: SIGN.lift, w: SIGN.w + 0.2, d: 0.55, h: SIGN.h }))) return "zone:sign";
    if (within(boxBounds({ x: KIOSK.x - 0.06, y: KIOSK.y, w: 0.92, d: 0.62, h: 1.9 }))) return "zone:inspector";
    for (const { bot, spot } of assignBotSpots(live.current.bots)) {
      if (within(boxBounds({ x: spot.x - 0.3, y: spot.y - 0.2, w: 0.6, d: 0.4, h: 1.35 }))) return `bot:${bot.id}`;
    }
    if (within(boxBounds({ ...RECEPTION, h: 1.2 }))) return "zone:reception";
    const rd = LIBRARY.reviewDesk;
    if (within(boxBounds({ x: rd.x, y: rd.y, z: PLATFORM.h, w: rd.w, d: rd.d, h: 1.15 }))) return "zone:review";
    for (const bay of LIBRARY.bays) {
      if (within(boxBounds({ ...bay, z: PLATFORM.h }))) return "zone:library";
    }
    if (within(boxBounds({ ...PLATFORM })) || within(boxBounds({ ...STEPS }))) return "zone:library";
    if (inWall(wallYBounds(WALL.board.x1, WALL.board.x2, WALL.board.z1, WALL.board.z2))) return "zone:board";
    if (inWall(wallYBounds(WALL.pinboard.x1, WALL.pinboard.x2, WALL.pinboard.z1, WALL.pinboard.z2))) return "zone:pinned";
    if (within(boxBounds({ ...LOUNGE.sofaLong, h: 1.0 })) || within(boxBounds({ ...LOUNGE.sofaShort, h: 1.0 }))) return "zone:lounge";

    for (const { group, slot } of placed) {
      for (const s of seatsFor(slot, group.agents?.length ?? 1)) {
        if (
          within(boxBounds({ x: s.laptop.x - 0.22, y: s.laptop.y - 0.22, z: TABLE_H, w: 0.44, d: 0.44, h: 0.4 })) ||
          within(boxBounds({ x: s.agent.x - 0.3, y: s.agent.y - 0.3, w: 0.6, d: 0.5, h: 1.5 }))
        ) {
          return `group:${group.id}`;
        }
      }
    }
    const floor = unproject(sp.x, sp.y);
    for (const { group, slot } of placed) if (inCircle(floor, slot.rug)) return `group:${group.id}`;
    if (inCircle(floor, LOUNGE.rug)) return "zone:lounge";
    if (inRect(floor, PLATFORM) || inRect(floor, STEPS)) return "zone:library";
    return null;
  }

  function placeTip(clientX: number, clientY: number, id: string | null) {
    const el = tipRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    const text = tipFor(id, live.current.groups);
    if (!text) {
      el.hidden = true;
      return;
    }
    const r = wrap.getBoundingClientRect();
    el.hidden = false;
    el.textContent = text;
    el.style.left = `${clientX - r.left}px`;
    el.style.top = `${clientY - r.top}px`;
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const hit = hitTest(worldPoint(e.clientX, e.clientY));
    hoverRef.current = hit;
    if (canvasRef.current) canvasRef.current.style.cursor = hit ? "pointer" : "default";
    placeTip(e.clientX, e.clientY, hit);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const sp = worldPoint(e.clientX, e.clientY);
    const hit = hitTest(sp);
    if (hit) {
      activate(hit);
      return;
    }
    const floor = unproject(sp.x, sp.y);
    if (floor.x < 0 || floor.y < 0 || floor.x > ROOM_W || floor.y > ROOM_D) return;
    const c = clampToFloor(floor);
    self.current.tx = c.x;
    self.current.ty = c.y;
  };

  /* ── Render loop ───────────────────────────────────────────────────── */
  useEffect(() => {
    const cvs = canvasRef.current;
    const c = cvs?.getContext("2d");
    if (!cvs || !c) return;
    let raf = 0;

    const step = (t: number) => {
      const s = self.current;
      let dx = 0;
      let dy = 0;
      const k = keys.current;
      // Screen-relative controls: W moves up the screen, D to the right.
      if (k.has("w") || k.has("arrowup")) {
        dx -= 1;
        dy -= 1;
      }
      if (k.has("s") || k.has("arrowdown")) {
        dx += 1;
        dy += 1;
      }
      if (k.has("a") || k.has("arrowleft")) {
        dx -= 1;
        dy += 1;
      }
      if (k.has("d") || k.has("arrowright")) {
        dx += 1;
        dy -= 1;
      }
      s.moving = false;
      if (dx || dy) {
        const m = Math.hypot(dx, dy);
        s.x += (dx / m) * SPEED;
        s.y += (dy / m) * SPEED;
        s.moving = true;
      } else if (s.tx !== null && s.ty !== null) {
        const ddx = s.tx - s.x;
        const ddy = s.ty - s.y;
        const d = Math.hypot(ddx, ddy);
        if (d < SPEED * 1.5) {
          s.tx = null;
          s.ty = null;
        } else {
          s.x += (ddx / d) * SPEED;
          s.y += (ddy / d) * SPEED;
          s.moving = true;
        }
      }
      const cl = clampToFloor(s);
      s.x = cl.x;
      s.y = cl.y;

      if (t - lastSent.current > 70) {
        lastSent.current = t;
        live.current.onMove(Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100);
      }

      for (const pr of live.current.peersRef.current ?? []) {
        if (pr.id === live.current.me.id) continue;
        const target = clampToFloor({ x: pr.x, y: pr.y });
        const cur = lerped.current.get(pr.id);
        if (!cur) lerped.current.set(pr.id, { ...target, moving: false });
        else {
          const ddx = target.x - cur.x;
          const ddy = target.y - cur.y;
          cur.x += ddx * 0.2;
          cur.y += ddy * 0.2;
          cur.moving = Math.hypot(ddx, ddy) > 0.02;
        }
      }
      for (const id of lerped.current.keys()) {
        if (!(live.current.peersRef.current ?? []).some((p) => p.id === id)) lerped.current.delete(id);
      }

      // Nearest thing you could use with E.
      let best: { id: string; d: number } | null = null;
      for (const { group, slot } of assignSlots(live.current.groups)) {
        const d = Math.hypot(slot.table.x - s.x, slot.table.y - s.y);
        if (d < slot.rug.r + 0.35 && (!best || d < best.d)) best = { id: `group:${group.id}`, d };
      }
      for (const { bot, spot } of assignBotSpots(live.current.bots)) {
        const d = Math.hypot(spot.x - s.x, spot.y - s.y);
        if (d < 1.5 && (!best || d < best.d)) best = { id: `bot:${bot.id}`, d };
      }
      for (const z of Object.values(ZONES)) {
        const d = Math.hypot(z.spot.x - s.x, z.spot.y - s.y);
        if (d < 2.05 && (!best || d < best.d)) best = { id: `zone:${z.id}`, d };
      }
      const nearId = best?.id ?? null;
      if (nearId !== nearRef.current) {
        nearRef.current = nearId;
        const p = live.current;
        if (!nearId) p.onNear(null);
        else if (nearId.startsWith("group:")) {
          const g = p.groups.find((x) => x.id === nearId.slice(6));
          p.onNear(g ? { kind: "group", group: g } : null);
        } else if (nearId.startsWith("bot:")) {
          const bot = live.current.bots.find((b) => b.id === nearId.slice(4));
          p.onNear(bot ? { kind: "bot", bot } : null);
        } else p.onNear({ kind: "zone", zone: nearId.slice(5) as ZoneId });
      }

      // Ease the camera when a panel opens or closes.
      const v = viewRef.current;
      const tv = targetViewRef.current;
      const e = reducedMotion.current ? 1 : 0.14;
      viewRef.current = {
        scale: v.scale + (tv.scale - v.scale) * e,
        ox: v.ox + (tv.ox - v.ox) * e,
        oy: v.oy + (tv.oy - v.oy) * e,
        w: tv.w,
        h: tv.h,
      };
    };

    const draw = (t: number) => {
      const p = live.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const v = viewRef.current;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = "#e4e0d4";
      c.fillRect(0, 0, cvs.width, cvs.height);
      const glow = c.createRadialGradient(v.ox, v.oy + 260 * v.scale, 40, v.ox, v.oy + 260 * v.scale, 900 * v.scale);
      glow.addColorStop(0, "rgba(232,236,228,0.95)");
      glow.addColorStop(1, "rgba(228,224,212,0)");
      c.fillStyle = glow;
      c.fillRect(0, 0, cvs.width, cvs.height);

      const base = new DOMMatrix([dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.ox, dpr * v.oy]);
      c.setTransform(base);

      const hover = hoverRef.current;
      drawFloor(c);

      for (const { group, slot } of placed) {
        const active = p.focusedGroupId === group.id || hover === `group:${group.id}` || nearRef.current === `group:${group.id}`;
        drawRugCircle(c, slot.rug, tone(group.accent).glow, active ? 1 : 0);
      }

      drawWalls(c);
      drawWallFeatures(
        c,
        base,
        { roomName: p.roomName, tagline: p.tagline, inForce: p.inForce, toReview: p.reviewCount, pinned: p.pinnedCount, now: new Date() },
        hover?.startsWith("zone:") ? hover.slice(5) : null,
      );

      drawPlatform(c, hover === "zone:library" || nearRef.current === "zone:library");

      // Depth-sorted furniture and people.
      const items: { key: number; draw: () => void }[] = [];
      let spineAt = 0;
      LIBRARY.bays.forEach((bay) => {
        const perBay = 18;
        const mine = p.spines.slice(spineAt, spineAt + perBay);
        spineAt += perBay;
        items.push({
          key: bay.x + bay.w / 2 + bay.y,
          draw: () => drawShelfBay(c, bay, mine, hover === "zone:library"),
        });
      });
      items.push({
        key: LIBRARY.reviewDesk.x + LIBRARY.reviewDesk.w / 2 + LIBRARY.reviewDesk.y,
        draw: () => drawReviewDesk(c, p.reviewCount, hover === "zone:review", t),
      });

      const leds = [
        p.health.presence ? INK.moss : INK.amber,
        p.health.db === "SUBSCRIBED" ? INK.moss : p.health.db === "CHANNEL_ERROR" ? "#b2523c" : INK.amber,
        INK.moss,
        p.traces.some((x) => x.status === "running") ? INK.amber : INK.moss,
      ];
      items.push({
        key: KIOSK.x + 0.4 + KIOSK.y + 0.3,
        draw: () => drawKiosk(c, leds, t, hover === "zone:inspector"),
      });
      items.push({
        key: RECEPTION.x + RECEPTION.w / 2 + RECEPTION.y + RECEPTION.d / 2,
        draw: () => drawReception(c, hover === "zone:reception"),
      });
      items.push({ key: LOUNGE.rug.x + LOUNGE.rug.y, draw: () => drawLounge(c) });
      items.push({
        key: SIGN.x + SIGN.w / 2 + SIGN.y,
        draw: () => drawSign(c, base, p.roomName, p.tagline, hover === "zone:sign"),
      });
      items.push({ key: PLANTER.x + PLANTER.y + PLANTER.d / 2, draw: () => drawPlanter(c, t) });

      for (const { group, slot } of placed) {
        const seats = seatsFor(slot, group.agents?.length ?? 1);
        const jacket = tone(group.accent).base;
        const busyAny = (group.agents ?? []).some((a) => answering.has(`${group.id}:${a.name}`));
        const focused = p.focusedGroupId === group.id || hover === `group:${group.id}` || nearRef.current === `group:${group.id}`;
        items.push({ key: slot.table.x + slot.table.y - 0.4, draw: () => drawRoundTable(c, slot.table, TABLE_H) });
        items.push({
          key: slot.table.x + slot.table.y + 0.35,
          draw: () => drawLamp(c, slot.table, LAMP_Z, busyAny, t, focused),
        });
        seats.forEach((seat, i) => {
          const agent = group.agents?.[i];
          const busy = !!agent && answering.has(`${group.id}:${agent.name}`);
          items.push({
            key: seat.chair.x + seat.chair.y,
            draw: () => drawPodChair(c, seat.chair.x, seat.chair.y, seat.chair.x - slot.table.x, seat.chair.y - slot.table.y),
          });
          if (agent) {
            items.push({
              key: seat.agent.x + seat.agent.y,
              draw: () => drawAgent(c, seat.agent.x, seat.agent.y, { name: `${group.id}${agent.name}`, jacket }, t, busy),
            });
          }
          items.push({
            key: seat.laptop.x + seat.laptop.y,
            draw: () => drawLaptop(c, seat.laptop.x, seat.laptop.y, TABLE_H, busy, t),
          });
        });
      }

      for (const { bot, spot } of assignBotSpots(p.bots)) {
        const arrivedAt = arrivals.current.get(bot.id);
        // A newly created bot rises into place over half a second.
        const age = arrivedAt === undefined ? 1 : Math.min(1, (t - arrivedAt) / 520);
        const ease = age < 1 ? 1 - Math.pow(1 - age, 3) : 1;
        if (age >= 1) arrivals.current.delete(bot.id);
        const busy = p.botsBusy.has(bot.id) || p.botsWaiting.has(bot.id);
        const jacket = bot.enabled ? tone(bot.accent).base : "#9a9186";
        items.push({
          key: spot.x + spot.y,
          draw: () => {
            c.save();
            c.globalAlpha = ease;
            drawBot(c, spot.x, spot.y - (1 - ease) * 0.5, { name: bot.id, jacket }, t, busy);
            c.restore();
          },
        });
      }

      for (const pr of p.peersRef.current ?? []) {
        if (pr.id === p.me.id) continue;
        const l = lerped.current.get(pr.id);
        if (!l) continue;
        items.push({ key: l.x + l.y, draw: () => drawPerson(c, l.x, l.y, { name: pr.id, jacket: tone(pr.accent).base }, t, l.moving, false) });
      }
      const s = self.current;
      items.push({ key: s.x + s.y, draw: () => drawPerson(c, s.x, s.y, { name: p.me.id, jacket: tone(p.me.accent).base }, t, s.moving, true) });

      PLANTS.forEach((pl, i) => items.push({ key: pl.x + pl.y, draw: () => drawPlant(c, pl.x, pl.y, pl.s, t, i) }));

      items.sort((a, b) => a.key - b.key);
      for (const it of items) it.draw();

      /* Slips travel above everything. */
      const now = performance.now();
      slips.current = slips.current.filter((sl) => now < sl.start + sl.dur + 120);
      for (const sl of slips.current) {
        if (now < sl.start) continue;
        const k2 = Math.min(1, (now - sl.start) / sl.dur);
        const e2 = k2 < 0.5 ? 2 * k2 * k2 : 1 - Math.pow(-2 * k2 + 2, 2) / 2;
        const x = sl.from.x + (sl.to.x - sl.from.x) * e2;
        const y = sl.from.y + (sl.to.y - sl.from.y) * e2;
        const z = 1.0 + Math.sin(Math.PI * e2) * 2.8;
        const fade = k2 > 0.92 ? Math.max(0, 1 - (k2 - 0.92) / 0.08) : 1;
        drawSlip(c, x, y, z, sl.spin * (1 - e2), fade);
        const sp = project(x, y, z + 0.32);
        c.save();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const lx = v.ox + sp.x * v.scale;
        const ly = v.oy + sp.y * v.scale;
        c.font = `600 10px ${monoFace.current}`;
        const tw = c.measureText(sl.ref).width + 12;
        c.globalAlpha = fade;
        c.beginPath();
        c.roundRect(lx - tw / 2, ly - 16, tw, 16, 4);
        c.fillStyle = INK.accent;
        c.fill();
        c.fillStyle = "#fffdf7";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(sl.ref, lx, ly - 7.5);
        c.restore();
      }

      tags.current = tags.current.filter((tg) => now < tg.start + tg.dur);
      for (const tg of tags.current) {
        if (now < tg.start) continue;
        const k3 = (now - tg.start) / tg.dur;
        const sp = project(tg.x, tg.y, tg.z + k3 * 0.6);
        const a = k3 < 0.12 ? k3 / 0.12 : k3 > 0.75 ? Math.max(0, (1 - k3) / 0.25) : 1;
        c.save();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.globalAlpha = a;
        const lx = v.ox + sp.x * v.scale;
        const ly = v.oy + sp.y * v.scale;
        c.font = `600 10.5px ${monoFace.current}`;
        const tw = c.measureText(tg.text).width + 14;
        c.beginPath();
        c.roundRect(lx - tw / 2, ly - 18, tw, 18, 9);
        c.fillStyle = tg.tone === "moss" ? "#3f7a4b" : tg.tone === "accent" ? INK.accent : "rgba(252,249,242,0.96)";
        c.fill();
        if (tg.tone === "faint") {
          c.strokeStyle = "rgba(38,34,28,0.14)";
          c.lineWidth = 1;
          c.stroke();
        }
        c.fillStyle = tg.tone === "faint" ? "#7a6f5d" : "#fffdf7";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(tg.text, lx, ly - 8.5);
        c.restore();
      }

      /* Pin HTML labels to the room, scaled with it. */
      const labelScale = Math.max(0.68, Math.min(1.05, v.scale / 1.2)).toFixed(3);
      for (const [key, a] of anchors.current) {
        const el = anchorEls.current.get(key);
        if (!el) continue;
        const sp = project(a.x, a.y, a.z);
        el.style.transform = `translate3d(${(v.ox + sp.x * v.scale).toFixed(1)}px, ${(v.oy + sp.y * v.scale).toFixed(1)}px, 0) scale(${labelScale}) translate(${a.ax}%, ${a.ay}%)`;
      }
      for (const pr of p.peersRef.current ?? []) {
        const el = peerEls.current.get(pr.id);
        if (!el) continue;
        const pos = pr.id === p.me.id ? s : lerped.current.get(pr.id);
        if (!pos) continue;
        const sp = project(pos.x, pos.y, 2.1);
        el.style.transform = `translate3d(${(v.ox + sp.x * v.scale).toFixed(1)}px, ${(v.oy + sp.y * v.scale).toFixed(1)}px, 0) scale(${labelScale}) translate(-50%, -100%)`;
      }
    };

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      step(t);
      draw(t);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [placed, answering]);

  /* ── HTML overlays ─────────────────────────────────────────────────── */

  const overlay: { key: string; x: number; y: number; z: number; ax: number; ay: number; node: React.ReactNode }[] = [];

  for (const { group, slot } of placed) {
    const seats = seatsFor(slot, group.agents?.length ?? 1);
    const t = tone(group.accent);
    const threadsIn = threads.filter((th) => th.group_id === group.id).length;
    const busyAny = (group.agents ?? []).some((a) => answering.has(`${group.id}:${a.name}`));
    overlay.push({
      key: `g:${group.id}`,
      x: slot.table.x,
      y: slot.table.y,
      z: 3.45,
      ax: -50,
      ay: -100,
      node: (
        <button
          className="hq-card"
          data-active={focusedGroupId === group.id}
          data-tip={`${group.name} — ${group.blurb || "agent group"}. Click to open the thread.`}
          onClick={() => onOpenGroup(group)}
          style={{ borderTop: `3px solid ${t.base}` }}
        >
          <div className="hq-title sign">{group.name}</div>
          <div className="hq-sub">
            {busyAny ? (
              <span style={{ color: "var(--amber)" }}>answering now</span>
            ) : (
              <>
                {group.agents?.length ?? 0} agents · {threadsIn} thread{threadsIn === 1 ? "" : "s"}
              </>
            )}
          </div>
        </button>
      ),
    });

    seats.forEach((seat, i) => {
      const agent = group.agents?.[i];
      if (!agent) return;
      const busy = answering.has(`${group.id}:${agent.name}`);
      overlay.push({
        key: `a:${group.id}:${i}`,
        x: seat.agent.x + (seat.chair.x - slot.table.x) * 0.55,
        y: seat.agent.y + (seat.chair.y - slot.table.y) * 0.55,
        z: 2.15,
        ax: -50,
        ay: -100,
        node: (
          <button className="hq-chip" onClick={() => onOpenGroup(group)} data-tip={agent.role}>
            <span
              className="dot"
              style={{ background: busy ? "#f0c278" : "#7fbf8a", animation: busy ? "breathe 0.9s ease-in-out infinite" : undefined }}
            />
            {agent.name}
            {busy && <span style={{ opacity: 0.7, letterSpacing: ".06em" }}>· typing</span>}
          </button>
        ),
      });
    });
  }

  for (const { bot, spot } of placedBots) {
    const busy = botsBusy.has(bot.id);
    const waiting = botsWaiting.has(bot.id);
    overlay.push({
      key: `b:${bot.id}`,
      x: spot.x,
      y: spot.y,
      z: 1.62,
      ax: -50,
      ay: -100,
      node: (
        <button
          className="hq-chip"
          onClick={() => onOpenBot(bot.id)}
          data-tip={bot.blurb || `${bot.tools.length} tools · ${bot.autonomy === "ask" ? "asks first" : "unattended"}`}
        >
          <span
            className="dot"
            style={{
              background: waiting ? "#f0c278" : busy ? "#f0c278" : bot.enabled ? "#7fbf8a" : "#9a9186",
              animation: busy || waiting ? "breathe 0.9s ease-in-out infinite" : undefined,
            }}
          />
          <span aria-hidden>{bot.avatar}</span>
          {bot.name}
          {waiting ? (
            <span style={{ opacity: 0.75, letterSpacing: ".06em" }}>· needs you</span>
          ) : busy ? (
            <span style={{ opacity: 0.7, letterSpacing: ".06em" }}>· running</span>
          ) : null}
        </button>
      ),
    });
  }

  const overflow = groups.length - placed.length;
  const botOverflow = bots.length - placedBots.length;
  const z = ZONES;
  overlay.push({
    key: "z:library",
    ...z.library.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-card" onClick={() => onOpenZone("library")} data-tip={TIP.library}>
        <div className="hq-title sign">Decision library</div>
        <div className="hq-sub">
          {props.decisionTotal} records · <span style={{ color: "var(--green)" }}>{props.inForce} in force</span>
        </div>
      </button>
    ),
  });
  overlay.push({
    key: "z:review",
    ...z.review.anchor,
    ax: -50,
    ay: -100,
    node:
      props.reviewCount > 0 ? (
        <button className="hq-callout flex items-center gap-2.5" onClick={() => onOpenZone("review")} data-tip={TIP.review}>
          <span className="sign" style={{ fontSize: 22, lineHeight: 1 }}>
            {props.reviewCount}
          </span>
          <span className="sign text-left" style={{ fontSize: 9.5, letterSpacing: ".14em", lineHeight: 1.25 }}>
            waiting
            <br />
            for review
          </span>
        </button>
      ) : (
        <button className="hq-card" onClick={() => onOpenZone("review")} data-tip={TIP.review}>
          <div className="hq-title sign">Review desk</div>
          <div className="hq-sub">tray is clear</div>
        </button>
      ),
  });
  overlay.push({
    key: "z:inspector",
    ...z.inspector.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-card" onClick={() => onOpenZone("inspector")} data-tip={TIP.inspector}>
        <div className="hq-title sign">Inspector</div>
        <div className="hq-sub">
          <span style={{ color: props.health.presence ? "var(--green)" : "var(--amber)" }}>realtime {props.health.presence ? "✓" : "…"}</span>
          {" · "}
          <span style={{ color: props.health.db === "SUBSCRIBED" ? "var(--green)" : "var(--amber)" }}>
            sync {props.health.db === "SUBSCRIBED" ? "✓" : "…"}
          </span>
        </div>
      </button>
    ),
  });
  overlay.push({
    key: "z:pinned",
    ...z.pinned.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-card" onClick={() => onOpenZone("pinned")} data-tip={TIP.pinned}>
        <div className="hq-title sign">Pinned notes</div>
        <div className="hq-sub">{props.pinnedCount} on the board</div>
      </button>
    ),
  });
  overlay.push({
    key: "z:reception",
    ...z.reception.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-card" onClick={() => onOpenZone("reception")} data-tip={TIP.reception}>
        <div className="hq-title sign">Reception</div>
        <div className="hq-sub">
          {overflow > 0 ? `${overflow} more group${overflow === 1 ? "" : "s"} · ` : ""}
          {botOverflow > 0 ? `${botOverflow} bot${botOverflow === 1 ? "" : "s"} off the floor · ` : ""}
          <span style={{ color: "var(--violet)" }}>add an agent group</span>
        </div>
      </button>
    ),
  });
  overlay.push({
    key: "z:lounge",
    ...z.lounge.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-card" onClick={() => onOpenZone("lounge")} data-tip={TIP.lounge}>
        <div className="hq-title sign">How it works</div>
        <div className="hq-sub">shared memory · evaluate</div>
      </button>
    ),
  });
  overlay.push({
    key: "z:sign",
    ...z.sign.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-chip light" onClick={() => onOpenZone("sign")} data-tip={TIP.sign}>
        Rename company
      </button>
    ),
  });
  useEffect(() => {
    anchors.current = new Map(overlay.map((o) => [o.key, { x: o.x, y: o.y, z: o.z, ax: o.ax, ay: o.ay }]));
  });

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden" style={{ background: "#e4e0d4" }}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerLeave={() => {
          hoverRef.current = null;
          if (tipRef.current) tipRef.current.hidden = true;
        }}
        aria-label="The HQ: a loft office with agent groups at round tables and a decision library on a timber platform"
        role="img"
      />
      <div
        ref={tipRef}
        hidden
        className="tip-float pointer-events-none absolute z-30"
        style={{ transform: "translate(-50%, calc(-100% - 10px))" }}
      />
      <div className="pointer-events-none absolute inset-0">
        {overlay.map((o) => (
          <div
            key={o.key}
            ref={(el) => {
              if (el) anchorEls.current.set(o.key, el);
              else anchorEls.current.delete(o.key);
            }}
            className="absolute left-0 top-0 will-change-transform"
            style={{ transform: "translate3d(-9999px,-9999px,0)", transformOrigin: "0 0" }}
          >
            <div className="pointer-events-auto relative">{o.node}</div>
          </div>
        ))}

        {peers.map((pr) => {
          const isSelf = pr.id === me.id;
          const t = tone(pr.accent);
          return (
            <div
              key={pr.id}
              ref={(el) => {
                if (el) peerEls.current.set(pr.id, el);
                else peerEls.current.delete(pr.id);
              }}
              className="absolute left-0 top-0 flex flex-col items-center gap-1 will-change-transform"
              style={{ transform: "translate3d(-9999px,-9999px,0)", transformOrigin: "0 0" }}
            >
              {pr.activeThreadTitle && (
                <button
                  className="hq-chip pointer-events-auto relative"
                  style={{ maxWidth: 220, textTransform: "none", letterSpacing: 0, fontFamily: "var(--face-body)", fontSize: 11, fontWeight: 500 }}
                  onClick={() => !isSelf && onOpenPeer(pr)}
                  data-tip={pr.activeThreadTitle}
                >
                  <span className="dot" style={{ background: t.hi }} />
                  <span className="truncate">{pr.activeThreadTitle}</span>
                </button>
              )}
              <button
                className="hq-chip light pointer-events-auto relative"
                onClick={() => !isSelf && onOpenPeer(pr)}
                data-tip={isSelf ? "That's you. Click your name in the top bar to rename." : `Open ${pr.name}'s current thread`}
                style={{ cursor: isSelf ? "default" : "pointer" }}
              >
                <span className="dot" style={{ background: t.base }} />
                {isSelf ? `${pr.name} · you` : pr.name}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
