"use client";

import { useEffect, useMemo, useRef } from "react";
import type { AgentGroup, Message, Peer, Thread } from "@/lib/types";
import type { Bot } from "@/lib/bots/types";
import type { Trace, TraceRetrieval } from "@/lib/traces";
import type { Identity } from "@/lib/identity";
import { PersonFace } from "../Faces";
import { agentKey, type AgentNow } from "@/lib/activity";
import { tone } from "@/lib/palette";
import { project, unproject, type Box } from "@/lib/hq/iso";
import {
  KIOSK,
  LIBRARY,
  LOUNGE,
  PLANTER,
  PLANTS,
  PLATE,
  PLATFORM,
  PLINTH,
  RECEPTION,
  ROOM_D,
  ROOM_W,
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
  drawBot,
  drawFloor,
  drawKiosk,
  drawLamp,
  drawLaptop,
  drawLounge,
  drawPerson,
  drawPlanter,
  drawPlant,
  drawPlatform,
  drawPlinthShadow,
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
  /** What every agent and bot is doing, keyed by `AgentNow.id`. */
  activity: Map<string, AgentNow>;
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
  /** Pixels covered by chrome on each side; the diorama re-centres in what is left. */
  rightInset: number;
  leftInset: number;
  onMove: (x: number, y: number) => void;
  onOpenGroup: (g: AgentGroup) => void;
  onOpenBot: (botId: string) => void;
  onOpenPeer: (p: Peer) => void;
  onOpenZone: (z: ZoneId) => void;
  onNear: (t: NearTarget) => void;
  onEditSelf?: () => void;
}

interface View {
  scale: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
}

interface Slip {
  from: { x: number; y: number };
  to: { x: number; y: number };
  start: number;
  dur: number;
  spin: number;
  high: number;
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
  const { m, depth } = PLINTH;
  const minX = project(-m, ROOM_D + m).x - 24;
  const maxX = project(ROOM_W + m, -m).x + 24;
  const minY = project(-0.3, -0.3, WALL_H).y - 70;
  const maxY = project(ROOM_W + m, ROOM_D + m, -depth).y + 30;
  return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
})();
const TOP_PAD = 70;
const BOTTOM_PAD = 118;
/** Knowledge slips leave the shelves, just in front of the platform. */
const SLIP_ORIGIN = { x: PLATFORM.x + 2.4, y: PLATFORM.y + 2.2 };
const DOOR = { x: RECEPTION.x - 0.6, y: RECEPTION.y + 0.5 };

const TIP: Record<string, string> = {
  library: "Team knowledge: the decisions agents are allowed to use. Click to open.",
  review: "Waiting for a person to check before any agent can use it.",
  inspector: "System check: is everything connected and working?",
  pinned: "Team notes every agent reads before it answers.",
  board: "How many team decisions are in force right now.",
  reception: "Add a new team of agents to the office.",
  lounge: "How Agentory works.",
  sign: "Rename the company. Everyone in the office sees the new name.",
};

function fit(w: number, h: number, left: number, right: number): View {
  const availW = Math.max(320, w - left - right - 32);
  const availH = Math.max(240, h - TOP_PAD - BOTTOM_PAD);
  const scale = Math.min(availW / WORLD.w, availH / WORLD.h, 1.55);
  return {
    scale,
    ox: left + 16 + (availW - WORLD.w * scale) / 2 - WORLD.minX * scale,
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

const PLATE_BOUNDS = (() => {
  const y = ROOM_D + PLINTH.m;
  const pts = [
    project(PLATE.x, y, PLATE.z1),
    project(PLATE.x + PLATE.w, y, PLATE.z1),
    project(PLATE.x, y, PLATE.z2),
    project(PLATE.x + PLATE.w, y, PLATE.z2),
  ];
  return {
    x1: Math.min(...pts.map((p) => p.x)),
    x2: Math.max(...pts.map((p) => p.x)),
    y1: Math.min(...pts.map((p) => p.y)),
    y2: Math.max(...pts.map((p) => p.y)),
  };
})();

function tipFor(id: string | null, groups: AgentGroup[]): string | null {
  if (!id) return null;
  if (id.startsWith("group:")) {
    const g = groups.find((x) => x.id === id.slice(6));
    return g ? `${g.name}: ${g.blurb || "a team of agents"}. Click to talk to them.` : "A team of agents";
  }
  if (id.startsWith("zone:")) return TIP[id.slice(5)] ?? null;
  if (id.startsWith("peer:")) return "A teammate. Click to see what they are working on.";
  if (id.startsWith("bot:")) return "An agent that takes tasks. Click to give it one.";
  return null;
}

export default function HQ(props: HQProps) {
  const {
    me,
    peers,
    groups,
    bots,
    activity,
    traces,
    messages,
    threads,
    focusedGroupId,
    rightInset,
    leftInset,
    onOpenGroup,
    onOpenBot,
    onOpenPeer,
    onOpenZone,
    onEditSelf,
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
  const pings = useRef<{ x: number; y: number; r: number; start: number }[]>([]);
  const seenTraces = useRef<Set<string> | null>(null);
  const seenMessages = useRef<Set<string> | null>(null);
  const seenBots = useRef<Set<string> | null>(null);
  /** When each bot appeared, so it can rise into the room rather than blink in. */
  const arrivals = useRef(new Map<string, number>());
  const lastSent = useRef(0);
  const reducedMotion = useRef(false);
  const anchorEls = useRef(new Map<string, HTMLDivElement>());
  const anchors = useRef(new Map<string, { x: number; y: number; z: number; ax: number; ay: number }>());
  const peerEls = useRef(new Map<string, HTMLDivElement>());
  const bodyFace = useRef("ui-sans-serif, system-ui, sans-serif");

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

  /* ── A team you open gets a ping on its mat ─────────────────────────── */
  useEffect(() => {
    if (!focusedGroupId) return;
    const slot = placed.find((p) => p.group.id === focusedGroupId)?.slot;
    if (slot) pings.current.push({ x: slot.table.x, y: slot.table.y, r: slot.rug.r, start: performance.now() });
  }, [focusedGroupId, placed]);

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
      tags.current.push({ text: `${bot.name} joined`, x: spot.x, y: spot.y, z: 1.9, start: now, dur: 2800, tone: "accent" });
    }
    // A deleted bot should be able to arrive again if it is recreated.
    const alive = new Set(bots.map((b) => b.id));
    for (const id of seenBots.current) if (!alive.has(id)) seenBots.current.delete(id);
  }, [bots, placedBots]);

  /* ── Knowledge slips fly from the shelves when an agent uses them ──── */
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
      if (!r?.included || !slot) continue;
      const seats = seatsFor(slot.slot, slot.group.agents?.length ?? 1);
      const target = seats.find((s, i) => slot.group.agents?.[i]?.name === t.agent_name) ?? seats[0]!;
      const to = { x: target.laptop.x, y: target.laptop.y };
      r.included.slice(0, 4).forEach((_, i) => {
        slips.current.push({
          from: SLIP_ORIGIN,
          to,
          start: now + i * 170,
          dur: reducedMotion.current ? 1 : 1250,
          spin: (i % 2 ? 1 : -1) * (0.6 + i * 0.3),
          high: 2.8,
        });
      });
      if (r.included.length) {
        tags.current.push({
          text: `Used ${r.included.length} team decision${r.included.length === 1 ? "" : "s"}`,
          x: to.x,
          y: to.y,
          z: 2.4,
          start: now + (reducedMotion.current ? 0 : 1250 + (r.included.length - 1) * 170),
          dur: 2400,
          tone: "moss",
        });
      }
    }
  }, [traces, placed]);

  /* ── A question travels from the person who asked it to the agent ──── */
  useEffect(() => {
    if (seenMessages.current === null) {
      seenMessages.current = new Set(messages.map((m) => m.id));
      return;
    }
    const now = performance.now();
    for (const m of messages) {
      if (seenMessages.current.has(m.id)) continue;
      seenMessages.current.add(m.id);
      if (m.role !== "user") continue;
      const th = threads.find((x) => x.id === m.thread_id);
      const slot = placed.find((p) => p.group.id === th?.group_id);
      if (!slot) continue;
      const seat = seatsFor(slot.slot, slot.group.agents?.length ?? 1)[0]!;
      const p = live.current;
      const author =
        m.author_name === p.me.name
          ? self.current
          : (() => {
              const peer = (p.peersRef.current ?? []).find((x) => x.name === m.author_name);
              return peer ? lerped.current.get(peer.id) ?? peer : null;
            })();
      slips.current.push({
        from: author ? { x: author.x, y: author.y } : DOOR,
        to: { x: seat.laptop.x, y: seat.laptop.y },
        start: now,
        dur: reducedMotion.current ? 1 : 1100,
        spin: 1.4,
        high: 2.2,
      });
    }
  }, [messages, threads, placed]);

  /* ── Fonts for canvas text, reduced motion ─────────────────────────── */
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const body = css.getPropertyValue("--font-figtree").trim();
    setCanvasFonts({
      display: css.getPropertyValue("--font-bricolage").trim(),
      body,
      mono: css.getPropertyValue("--font-geist-mono").trim(),
    });
    if (body) bodyFace.current = `${body}, ui-sans-serif, system-ui, sans-serif`;
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Arrive on the front walkway, between the entrance plants and reception.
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
      if (typing(e) || document.querySelector('[role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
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
      if (within(boxBounds({ x: l.x - 0.3, y: l.y - 0.2, w: 0.6, d: 0.4, h: 1.7 }))) return `peer:${pr.id}`;
    }

    if (within(PLATE_BOUNDS)) return "zone:sign";
    if (within(boxBounds({ x: KIOSK.x - 0.06, y: KIOSK.y, w: 0.92, d: 0.62, h: 1.9 }))) return "zone:inspector";
    for (const { bot, spot } of assignBotSpots(live.current.bots)) {
      if (within(boxBounds({ x: spot.x - 0.32, y: spot.y - 0.22, w: 0.64, d: 0.44, h: 1.75 }))) return `bot:${bot.id}`;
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
          within(boxBounds({ x: s.agent.x - 0.3, y: s.agent.y - 0.3, w: 0.6, d: 0.5, h: 1.9 }))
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
      const e = reducedMotion.current ? 1 : 0.12;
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

      // The studio sweep: brighter behind the diorama, falling off to the edges.
      c.fillStyle = "#e6e5e1";
      c.fillRect(0, 0, v.w, v.h);
      const cx = v.ox + ((WORLD.minX + WORLD.maxX) / 2) * v.scale;
      const cy = v.oy + ((WORLD.minY + WORLD.maxY) / 2) * v.scale;
      const sweep = c.createRadialGradient(cx, cy - 40 * v.scale, 30, cx, cy, Math.max(v.w, v.h) * 0.75);
      sweep.addColorStop(0, "#f8f7f4");
      sweep.addColorStop(0.55, "#eeede9");
      sweep.addColorStop(1, "#dedcd6");
      c.fillStyle = sweep;
      c.fillRect(0, 0, v.w, v.h);

      const base = new DOMMatrix([dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.ox, dpr * v.oy]);
      c.setTransform(base);

      const hover = hoverRef.current;
      drawPlinthShadow(c);
      drawFloor(c);
      drawSign(c, base, p.roomName, p.tagline, hover === "zone:sign");

      for (const { group, slot } of placed) {
        const active = p.focusedGroupId === group.id || hover === `group:${group.id}` || nearRef.current === `group:${group.id}`;
        drawRugCircle(c, slot.rug, tone(group.accent).glow, active ? 1 : 0);
      }

      // Pings on a mat you just opened.
      const nowMs = performance.now();
      pings.current = pings.current.filter((pg) => nowMs - pg.start < 900);
      for (const pg of pings.current) {
        const k = (nowMs - pg.start) / 900;
        const e = 1 - Math.pow(1 - k, 3);
        const pp = project(pg.x, pg.y, 0.01);
        c.save();
        c.translate(pp.x, pp.y);
        c.scale(1, 0.5);
        c.beginPath();
        c.arc(0, 0, pg.r * 45 * (0.7 + e * 0.5), 0, Math.PI * 2);
        c.strokeStyle = `rgba(94,99,240,${0.5 * (1 - k)})`;
        c.lineWidth = 3;
        c.stroke();
        c.restore();
      }

      drawWalls(c, base);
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
        p.health.db === "SUBSCRIBED" ? INK.moss : p.health.db === "CHANNEL_ERROR" ? "#de483a" : INK.amber,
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
      items.push({ key: PLANTER.x + PLANTER.y + PLANTER.d / 2, draw: () => drawPlanter(c, t) });

      for (const { group, slot } of placed) {
        const seats = seatsFor(slot, group.agents?.length ?? 1);
        const jacket = tone(group.accent).base;
        const busyAny = (group.agents ?? []).some((a) => p.activity.get(agentKey(group.id, a.name))?.state === "busy");
        const focused = p.focusedGroupId === group.id || hover === `group:${group.id}` || nearRef.current === `group:${group.id}`;
        items.push({ key: slot.table.x + slot.table.y - 0.4, draw: () => drawRoundTable(c, slot.table, TABLE_H, jacket) });
        items.push({
          key: slot.table.x + slot.table.y - 0.39,
          draw: () => drawLamp(c, slot.table, 0, busyAny, t, focused),
        });
        seats.forEach((seat, i) => {
          const agent = group.agents?.[i];
          const busy = !!agent && p.activity.get(agentKey(group.id, agent.name))?.state === "busy";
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
        // A newly created bot drops onto its base over half a second.
        const age = arrivedAt === undefined ? 1 : Math.min(1, (t - arrivedAt) / 620);
        const ease = age < 1 ? 1 - Math.pow(1 - age, 3) : 1;
        if (age >= 1) arrivals.current.delete(bot.id);
        const now = p.activity.get(`b:${bot.id}`);
        const jacket = bot.enabled ? tone(bot.accent).base : "#b9b6ae";
        items.push({
          key: spot.x + spot.y,
          draw: () => {
            c.save();
            c.globalAlpha = ease;
            c.translate(0, -(1 - ease) * 26);
            drawBot(c, spot.x, spot.y, { name: bot.id, jacket }, t, now?.state === "busy", now?.state === "waiting");
            c.restore();
          },
        });
      }

      for (const pr of p.peersRef.current ?? []) {
        if (pr.id === p.me.id) continue;
        const l = lerped.current.get(pr.id);
        if (!l) continue;
        items.push({ key: l.x + l.y, draw: () => drawPerson(c, l.x, l.y, { name: pr.id, jacket: tone(pr.accent).base, look: pr.look ?? undefined }, t, l.moving, false) });
      }
      const s = self.current;
      items.push({ key: s.x + s.y, draw: () => drawPerson(c, s.x, s.y, { name: p.me.id, jacket: tone(p.me.accent).base, look: p.me.look }, t, s.moving, true) });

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
        const z = 1.0 + Math.sin(Math.PI * e2) * sl.high;
        const fade = k2 > 0.9 ? Math.max(0, 1 - (k2 - 0.9) / 0.1) : Math.min(1, k2 / 0.08);
        drawSlip(c, x, y, z, sl.spin * (1 - e2), fade);
      }

      tags.current = tags.current.filter((tg) => now < tg.start + tg.dur);
      for (const tg of tags.current) {
        if (now < tg.start) continue;
        const k3 = (now - tg.start) / tg.dur;
        const sp = project(tg.x, tg.y, tg.z + k3 * 0.5);
        const a = k3 < 0.12 ? k3 / 0.12 : k3 > 0.75 ? Math.max(0, (1 - k3) / 0.25) : 1;
        c.save();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.globalAlpha = a;
        const lx = v.ox + sp.x * v.scale;
        const ly = v.oy + sp.y * v.scale;
        c.font = `650 12px ${bodyFace.current}`;
        const tw = c.measureText(tg.text).width + 22;
        c.shadowColor = "rgba(22,22,40,0.25)";
        c.shadowBlur = 14;
        c.shadowOffsetY = 6;
        c.beginPath();
        c.roundRect(lx - tw / 2, ly - 24, tw, 24, 12);
        c.fillStyle = tg.tone === "moss" ? "#1f8a4f" : tg.tone === "accent" ? INK.accent : "rgba(255,255,255,0.96)";
        c.fill();
        c.shadowColor = "transparent";
        c.fillStyle = tg.tone === "faint" ? "#4e4e57" : "#ffffff";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(tg.text, lx, ly - 11.5);
        c.restore();
      }

      /* Pin HTML labels to the room, scaled with it. */
      const labelScale = Math.max(0.72, Math.min(1.08, v.scale / 1.15)).toFixed(3);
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
        const sp = project(pos.x, pos.y, 2.05);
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
  }, [placed]);

  /* ── HTML overlays ─────────────────────────────────────────────────── */

  const overlay: { key: string; x: number; y: number; z: number; ax: number; ay: number; node: React.ReactNode }[] = [];

  for (const { group, slot } of placed) {
    const seats = seatsFor(slot, group.agents?.length ?? 1);
    const t = tone(group.accent);
    const agents = group.agents ?? [];
    const busyAgents = agents.filter((a) => activity.get(agentKey(group.id, a.name))?.state === "busy");
    const chats = threads.filter((th) => th.group_id === group.id).length;
    // The team's tag hangs at the front of its mat, clear of the figures' heads.
    overlay.push({
      key: `g:${group.id}`,
      x: slot.table.x + slot.rug.r * 0.72,
      y: slot.table.y + slot.rug.r * 0.72,
      z: 0,
      ax: -50,
      ay: -40,
      node: (
        <button className="hq-card" data-active={focusedGroupId === group.id} onClick={() => onOpenGroup(group)} aria-label={`Open ${group.name}`}>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.base, boxShadow: `0 0 0 3px ${t.glow}0.22)` }} />
            <span className="hq-title sign">{group.name}</span>
            {group.acl === "private" && (
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-faint)" }}>
                private
              </span>
            )}
          </div>
          <div className="hq-sub flex items-center gap-1.5 pl-[18px]">
            {busyAgents.length ? (
              <>
                <span className="thinking" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
                <span style={{ color: "var(--violet-hi)" }}>
                  {busyAgents.map((a) => a.name).join(" & ")} {busyAgents.length > 1 ? "are" : "is"} thinking
                </span>
              </>
            ) : (
              <span>
                {agents.map((a) => a.name).join(" · ") || "No agents yet"}
                {chats ? <span style={{ color: "var(--text-faint)" }}> · {chats} chat{chats === 1 ? "" : "s"}</span> : null}
              </span>
            )}
          </div>
        </button>
      ),
    });

    // A speech bubble over each agent that is working.
    seats.forEach((seat, i) => {
      const agent = agents[i];
      if (!agent) return;
      const now = activity.get(agentKey(group.id, agent.name));
      if (now?.state !== "busy") return;
      overlay.push({
        key: `a:${group.id}:${i}`,
        x: seat.agent.x,
        y: seat.agent.y,
        z: 2.35,
        ax: -50,
        ay: -100,
        node: (
          <button className="hq-bubble a-pop" onClick={() => onOpenGroup(group)}>
            <span className="thinking shrink-0" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-bold">{agent.name}</span>
              <span className="line-clamp-1" style={{ color: "var(--text-dim)" }}>
                {now.doing}
              </span>
            </span>
          </button>
        ),
      });
    });
  }

  for (const { bot, spot } of placedBots) {
    const now = activity.get(`b:${bot.id}`);
    const state = now?.state ?? "idle";
    overlay.push({
      key: `b:${bot.id}`,
      x: spot.x,
      y: spot.y,
      z: state === "busy" || state === "waiting" ? 2.25 : 1.95,
      ax: -50,
      ay: -100,
      node:
        state === "busy" || state === "waiting" ? (
          <button className={`hq-bubble a-pop ${state === "waiting" ? "needs" : ""}`} onClick={() => onOpenBot(bot.id)}>
            {state === "waiting" ? (
              <span className="dot shrink-0" style={{ background: "#f2a627", width: 8, height: 8 }} />
            ) : (
              <span className="thinking shrink-0" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="font-bold">
                <span aria-hidden>{bot.avatar}</span> {bot.name}
              </span>
              <span className="line-clamp-1" style={{ color: state === "waiting" ? "var(--amber)" : "var(--text-dim)" }}>
                {now?.doing}
              </span>
            </span>
          </button>
        ) : (
          <button className="hq-chip" onClick={() => onOpenBot(bot.id)} data-tip={bot.blurb || "An agent that takes tasks"}>
            <span aria-hidden className="text-[13px] leading-none">
              {bot.avatar}
            </span>
            {bot.name}
            {state === "off" && <span style={{ color: "var(--text-faint)", fontWeight: 500 }}>off</span>}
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
        <div className="hq-title sign">Team knowledge</div>
        <div className="hq-sub">
          {props.inForce} decision{props.inForce === 1 ? "" : "s"} in use
        </div>
      </button>
    ),
  });
  if (props.reviewCount > 0) {
    overlay.push({
      key: "z:review",
      ...z.review.anchor,
      ax: -50,
      ay: -100,
      node: (
        <button className="hq-callout" onClick={() => onOpenZone("review")} data-tip={TIP.review}>
          <span className="count tnum">{props.reviewCount}</span>
          <span className="text-[12.5px] font-semibold">to check</span>
        </button>
      ),
    });
  }
  overlay.push({
    key: "z:pinned",
    ...z.pinned.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-card" onClick={() => onOpenZone("pinned")} data-tip={TIP.pinned}>
        <div className="hq-title sign">Team notes</div>
        <div className="hq-sub">{props.pinnedCount} pinned</div>
      </button>
    ),
  });
  overlay.push({
    key: "z:reception",
    ...z.reception.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-callout" onClick={() => onOpenZone("reception")} data-tip={TIP.reception}>
        <span className="count" style={{ background: "#fff", color: "var(--ink)" }} aria-hidden>
          +
        </span>
        <span className="text-[12.5px] font-semibold">
          New agent team
          {overflow > 0 || botOverflow > 0 ? (
            <span className="font-medium opacity-60"> · {overflow + botOverflow} not on the floor</span>
          ) : null}
        </span>
      </button>
    ),
  });
  overlay.push({
    key: "z:lounge",
    ...z.lounge.anchor,
    ax: -50,
    ay: -100,
    node: (
      <button className="hq-chip" onClick={() => onOpenZone("lounge")} data-tip={TIP.lounge}>
        How it works
      </button>
    ),
  });
  useEffect(() => {
    anchors.current = new Map(overlay.map((o) => [o.key, { x: o.x, y: o.y, z: o.z, ax: o.ax, ay: o.ay }]));
  });

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden" style={{ background: "#e6e5e1" }}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerLeave={() => {
          hoverRef.current = null;
          if (tipRef.current) tipRef.current.hidden = true;
        }}
        aria-label="The office: a diorama with teams of AI agents at round tables, team knowledge shelves, and the people in the room"
        role="img"
      />
      <div
        ref={tipRef}
        hidden
        className="tip-float pointer-events-none absolute z-30"
        style={{ transform: "translate(-50%, calc(-100% - 14px))" }}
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
              className="absolute left-0 top-0 flex flex-col items-center gap-1.5 will-change-transform"
              style={{ transform: "translate3d(-9999px,-9999px,0)", transformOrigin: "0 0" }}
            >
              {pr.activeThreadTitle && !isSelf && (
                <button
                  className="hq-bubble pointer-events-auto"
                  style={{ boxShadow: "var(--shadow-card)" }}
                  onClick={() => onOpenPeer(pr)}
                  data-tip={`${pr.name} is in ${pr.activeGroupName ?? "a chat"}: ${pr.activeThreadTitle}`}
                >
                  {pr.typing ? (
                    <span className="thinking shrink-0" aria-hidden>
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    <span className="dot shrink-0" style={{ background: t.base }} />
                  )}
                  <span className="line-clamp-1" style={{ color: "var(--text-dim)" }}>
                    {pr.activeGroupName ? <strong style={{ color: "var(--text)" }}>{pr.activeGroupName} · </strong> : null}
                    {pr.activeThreadTitle}
                  </span>
                </button>
              )}
              <button
                className={`hq-chip pointer-events-auto relative ${isSelf ? "dark" : ""}`}
                onClick={() => (isSelf ? onEditSelf?.() : onOpenPeer(pr))}
                data-tip={isSelf ? "That's you. Click to change how you look." : `See what ${pr.name} is working on`}
              >
                <PersonFace name={pr.name} accent={pr.accent} look={isSelf ? me.look : pr.look} size={16} />
                {isSelf ? "You" : pr.name}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
