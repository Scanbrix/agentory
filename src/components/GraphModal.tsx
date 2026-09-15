"use client";

import { useMemo, useState } from "react";
import type { Decision, DecisionEdge } from "@/lib/decisions/types";
import { EDGE_LABEL } from "@/lib/decisions/types";
import { Modal } from "./ui";

// SVG presentation attributes cannot read CSS variables, so the graph keeps
// literal colours that mirror the paper theme tokens.
const G = {
  moss: "#4e8458",
  amber: "#b27a22",
  amberFill: "rgba(190,128,36,.2)",
  accent: "#2f4c9a",
  link: "rgba(38,34,28,.32)",
  replaced: "#d9d0bf",
  nodeEdge: "rgba(38,34,28,.28)",
  faint: "#92876f",
  rule: "rgba(38,34,28,.12)",
  stripe: "rgba(38,34,28,.028)",
};

const W = 940;
const LANE_H = 64;
const PAD_L = 104;
const PAD_R = 36;
const PAD_T = 36;

/**
 * The decision graph as an organisational map: time left to right, one lane
 * per department. Supersedes edges are the spine; unconfirmed AI proposals are
 * dashed and ignored by retrieval.
 */
export default function GraphModal({
  decisions,
  edges,
  onClose,
  onOpenDecision,
}: {
  decisions: Decision[];
  edges: DecisionEdge[];
  onClose: () => void;
  onOpenDecision: (ref: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);

  const nodes = decisions.filter((d) => showRejected || d.status !== "rejected");
  const lanes = useMemo(() => [...new Set(nodes.map((d) => d.department))].sort(), [nodes]);
  const H = PAD_T + lanes.length * LANE_H + 34;

  const layout = useMemo(() => {
    const dated = nodes.map((d) => d.decided_at).filter((x): x is string => !!x).sort();
    // With no dated decisions every node sits in the "no date" column, so the
    // range is irrelevant; a constant keeps render pure.
    const min = dated.length ? +new Date(dated[0]!) : 0;
    const max = dated.length ? +new Date(dated[dated.length - 1]!) : 1;
    const span = Math.max(max - min, 1);
    const pos = new Map<string, { x: number; y: number }>();
    const laneCount = new Map<string, number>();
    for (const d of [...nodes].sort((a, b) => (a.decided_at ?? "9").localeCompare(b.decided_at ?? "9"))) {
      const lane = lanes.indexOf(d.department);
      const x = d.decided_at ? PAD_L + ((+new Date(d.decided_at) - min) / span) * (W - PAD_L - PAD_R) : W - PAD_R - 6;
      // Nudge nodes that would overlap in the same lane.
      const key = `${lane}:${Math.round(x / 30)}`;
      const n = laneCount.get(key) ?? 0;
      laneCount.set(key, n + 1);
      pos.set(d.id, { x, y: PAD_T + lane * LANE_H + LANE_H / 2 + (n ? (n % 2 ? -14 : 14) : 0) });
    }
    const years: { x: number; label: string }[] = [];
    if (dated.length) {
      const y0 = new Date(min).getUTCFullYear();
      const y1 = new Date(max).getUTCFullYear();
      for (let y = y0; y <= y1 + 1; y++) {
        const t = +new Date(`${y}-01-01`);
        if (t >= min && t <= max) years.push({ x: PAD_L + ((t - min) / span) * (W - PAD_L - PAD_R), label: String(y) });
      }
    }
    return { pos, years };
  }, [nodes, lanes]);

  const focus = hover ? decisions.find((d) => d.id === hover) : null;
  const touching = (e: DecisionEdge) => hover && (e.from_id === hover || e.to_id === hover);

  return (
    <Modal open onClose={onClose} width={1000} title="Decision graph" subtitle="Time runs left to right. Solid links are confirmed; dashed links are proposals retrieval ignores.">
      <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px]" style={{ color: "var(--text-faint)" }}>
        <Legend color={G.moss} label="in force" />
        <Legend color={G.replaced} label="replaced" />
        <Legend color={G.amber} label="awaiting review" ring />
        <span className="flex items-center gap-1.5">
          <svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke={G.accent} strokeWidth="2" /></svg>supersedes
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke={G.link} strokeWidth="1.4" /></svg>other link
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke={G.amber} strokeWidth="1.4" strokeDasharray="4 3" /></svg>unconfirmed
        </span>
        <label className="ml-auto flex items-center gap-1.5">
          <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} />
          show rejected
        </label>
      </div>

      <div className="scroll overflow-x-auto rounded-xl" style={{ background: "#fbf7ee", border: "1px solid var(--line)" }}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Decision graph">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={G.accent} />
            </marker>
          </defs>

          {lanes.map((l, i) => (
            <g key={l}>
              <rect x={0} y={PAD_T + i * LANE_H} width={W} height={LANE_H} fill={i % 2 ? G.stripe : "transparent"} />
              <text x={14} y={PAD_T + i * LANE_H + LANE_H / 2 + 4} fontSize="10" fontWeight={700} fill={G.faint} style={{ letterSpacing: "0.1em", textTransform: "uppercase", fontFamily: "var(--face-display)" }}>
                {l}
              </text>
            </g>
          ))}

          {layout.years.map((y) => (
            <g key={y.label}>
              <line x1={y.x} y1={PAD_T - 8} x2={y.x} y2={H - 26} stroke={G.rule} strokeDasharray="2 4" />
              <text x={y.x + 4} y={PAD_T - 14} fontSize="10" fill={G.faint} style={{ fontFamily: "var(--face-mono)" }}>
                {y.label}
              </text>
            </g>
          ))}

          {edges.map((e) => {
            const a = layout.pos.get(e.from_id);
            const b = layout.pos.get(e.to_id);
            if (!a || !b) return null;
            const sup = e.type === "supersedes" && e.confirmed;
            const dim = hover && !touching(e);
            // Supersedes arrows point from the newer decision back to the one it replaced.
            const mx = (a.x + b.x) / 2;
            const my = Math.min(a.y, b.y) - (Math.abs(a.y - b.y) < 8 ? 26 : 10);
            return (
              <path
                key={e.id}
                d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`}
                fill="none"
                stroke={!e.confirmed ? G.amber : sup ? G.accent : G.link}
                strokeWidth={sup ? 2 : 1.4}
                strokeDasharray={e.confirmed ? undefined : "5 4"}
                markerEnd={sup ? "url(#arrow)" : undefined}
                opacity={dim ? 0.15 : 0.9}
              >
                <title>{`${EDGE_LABEL[e.type]}${e.confirmed ? "" : " (unconfirmed)"}: ${e.rationale}`}</title>
              </path>
            );
          })}

          {nodes.map((d) => {
            const p = layout.pos.get(d.id);
            if (!p) return null;
            const replaced = edges.some((e) => e.confirmed && e.type === "supersedes" && e.to_id === d.id);
            const candidate = d.status === "candidate";
            const fill = candidate ? G.amberFill : replaced || d.status === "rejected" ? G.replaced : G.moss;
            const dim = hover && hover !== d.id && !edges.some((e) => touching(e) && (e.from_id === d.id || e.to_id === d.id));
            return (
              <g
                key={d.id}
                transform={`translate(${p.x},${p.y})`}
                style={{ cursor: "pointer" }}
                opacity={dim ? 0.3 : 1}
                onMouseEnter={() => setHover(d.id)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onOpenDecision(d.ref)}
              >
                <circle r={hover === d.id ? 11 : 8.5} fill={fill} stroke={candidate ? G.amber : G.nodeEdge} strokeWidth={candidate ? 1.6 : 1} strokeDasharray={candidate ? "3 2" : undefined} />
                <text y={-14} textAnchor="middle" fontSize="9.5" fill={G.faint} style={{ fontFamily: "var(--face-mono)" }}>
                  {d.ref.replace("DEC-", "")}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 min-h-[38px] text-[12px]" style={{ color: "var(--text-dim)" }}>
        {focus ? (
          <>
            <span className="mono mr-2" style={{ color: "var(--text-faint)" }}>
              {focus.ref}
            </span>
            {focus.title}
            <span className="ml-2" style={{ color: "var(--text-faint)" }}>
              {focus.decided_at ?? "no date"} · {focus.status}
            </span>
          </>
        ) : (
          <span style={{ color: "var(--text-faint)" }}>Hover a node to see its links; click to open it.</span>
        )}
      </div>
    </Modal>
  );
}

function Legend({ color, label, ring = false }: { color: string; label: string; ring?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="inline-block h-2.5 w-2.5 rounded-full"
        style={ring ? { border: `1.5px dashed ${color}`, background: G.amberFill } : { background: color }}
      />
      {label}
    </span>
  );
}
