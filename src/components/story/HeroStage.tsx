"use client";

import { useEffect, useRef } from "react";
import { tone } from "@/lib/palette";
import { project } from "@/lib/hq/iso";
import { TABLE_H, seatsFor, type Circle } from "@/lib/hq/layout";
import {
  INK,
  drawAgent,
  drawLaptop,
  drawPerson,
  drawPlant,
  drawPodChair,
  drawRoundTable,
  drawRugCircle,
  drawSlip,
} from "@/lib/hq/draw";

const TABLE: Circle = { x: 0, y: 0, r: 0.8 };
const SLOT = { table: TABLE, rug: { x: 0, y: 0, r: 1.85 } };
const SEATS = seatsFor(SLOT, 2);

const AGENTS = [
  { name: "Triage", jacket: tone("violet").base },
  { name: "Fraud", jacket: tone("teal").base },
];

/**
 * A cropped isometric loop of the same voxel people as the loft:
 * two agents at a table, a teammate walking the ring, a decision slip landing.
 */
export default function HeroStage() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const cvs = canvasRef.current;
    if (!wrap || !cvs) return;
    const c = cvs.getContext("2d");
    if (!c) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let lastNow = 0;
    let w = 0;
    let h = 0;
    let scale = 1;
    let ox = 0;
    let oy = 0;

    const draw = (now: number) => {
      const t = reduced ? 0 : now;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = "#e4e0d4";
      c.fillRect(0, 0, w, h);

      const base = new DOMMatrix([dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy]);
      c.setTransform(base);

      const a = project(-2.4, -2.2, 0);
      const b = project(2.6, -2.2, 0);
      const d = project(2.6, 2.4, 0);
      const e = project(-2.4, 2.4, 0);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(d.x, d.y);
      c.lineTo(e.x, e.y);
      c.closePath();
      c.fillStyle = INK.terrazzo;
      c.fill();

      drawRugCircle(c, SLOT.rug, tone("violet").glow, 0.85);
      drawPlant(c, -1.85, 1.35, 0.85, t, 4);

      const items: { key: number; draw: () => void }[] = [];
      items.push({ key: 0, draw: () => drawRoundTable(c, TABLE, TABLE_H) });

      SEATS.forEach((seat, i) => {
        const agent = AGENTS[i]!;
        const awayX = seat.chair.x - TABLE.x;
        const awayY = seat.chair.y - TABLE.y;
        const busy = i === 0 && !reduced;
        items.push({
          key: seat.chair.x + seat.chair.y,
          draw: () => drawPodChair(c, seat.chair.x, seat.chair.y, awayX, awayY),
        });
        items.push({
          key: seat.laptop.x + seat.laptop.y + 0.01,
          draw: () => drawLaptop(c, seat.laptop.x, seat.laptop.y, TABLE_H, busy, t),
        });
        items.push({
          key: seat.agent.x + seat.agent.y + 0.02,
          draw: () => drawAgent(c, seat.agent.x, seat.agent.y, agent, t, busy),
        });
      });

      const walkT = reduced ? 0.12 : (t / 4200) % 1;
      const ang = walkT * Math.PI * 2;
      const px = Math.cos(ang) * 2.45;
      const py = Math.sin(ang) * 2.2;
      items.push({
        key: px + py + 0.4,
        draw: () =>
          drawPerson(c, px, py, { name: "you", jacket: tone("amber").base }, t, !reduced, true),
      });

      if (!reduced) {
        const cycle = (t / 2800) % 1;
        const from = { x: -1.6, y: -1.5 };
        const to = SEATS[0]!.laptop;
        const x = from.x + (to.x - from.x) * cycle;
        const y = from.y + (to.y - from.y) * cycle;
        const z = 1.6 + Math.sin(cycle * Math.PI) * 0.55;
        items.push({
          key: x + y + 2,
          draw: () => drawSlip(c, x, y, z, cycle * 4.2, cycle < 0.08 || cycle > 0.92 ? 0.2 : 1),
        });
      }

      items.sort((left, right) => left.key - right.key);
      for (const item of items) item.draw();

      const labels = [
        {
          x: SEATS[0]!.agent.x - 0.35,
          y: SEATS[0]!.agent.y - 0.15,
          z: 1.9,
          text: AGENTS[0]!.name,
        },
        {
          x: SEATS[1]!.agent.x + 0.35,
          y: SEATS[1]!.agent.y - 0.15,
          z: 1.9,
          text: AGENTS[1]!.name,
        },
        { x: px, y: py, z: 1.85, text: "you" },
      ];
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.font = "600 11px ui-sans-serif, system-ui, sans-serif";
      for (const lab of labels) {
        const p = project(lab.x, lab.y, lab.z);
        const lx = ox + p.x * scale;
        const ly = oy + p.y * scale;
        const tw = c.measureText(lab.text).width + 14;
        c.fillStyle = "rgba(17,17,17,0.86)";
        c.beginPath();
        c.roundRect(lx - tw / 2, ly - 11, tw, 20, 6);
        c.fill();
        c.fillStyle = "#fafafa";
        c.fillText(lab.text, lx - tw / 2 + 7, ly + 3);
      }
    };

    const layout = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      cvs.width = Math.max(1, Math.round(w * dpr));
      cvs.height = Math.max(1, Math.round(h * dpr));
      cvs.style.width = `${w}px`;
      cvs.style.height = `${h}px`;
      const origin = project(0, 0, 0);
      scale = Math.min(w / 380, h / 300, 1.7) * 1.22;
      ox = w / 2 - origin.x * scale;
      oy = h * 0.56 - origin.y * scale;
      draw(reduced ? 0 : lastNow);
    };

    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(wrap);

    const loop = (now: number) => {
      lastNow = now;
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    if (!reduced) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={wrapRef} className="hero-stage" aria-hidden>
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
