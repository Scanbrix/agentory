// Temporal decision graph: validity windows and supersession chains.
// Copied from Wecord (app/src/lib/wecord/temporal.ts). Decisions with no
// stated date sort last and never count as governing at a past date.

import type { Decision, DecisionEdge, DecisionStatus } from "./types";

export interface ValidityWindow {
  from: string | null;
  until: string | null;
}

export interface SupersessionChainEntry {
  id: string;
  ref: string;
  title: string;
  status: DecisionStatus;
  decided_at: string | null;
  /** True when this entry was the governing decision at `asOf`. */
  active_at_as_of: boolean;
}

type TemporalEdge = Pick<DecisionEdge, "from_id" | "to_id" | "type" | "confirmed">;
type TemporalDecision = Pick<Decision, "id" | "ref" | "title" | "status" | "decided_at">;

const FAR_FUTURE = "9999-12-31";
const dateKey = (d: TemporalDecision) => d.decided_at ?? FAR_FUTURE;

function confirmedSupersedes(edges: TemporalEdge[]): TemporalEdge[] {
  return edges.filter((e) => e.confirmed && e.type === "supersedes");
}

/** When a decision stopped governing: the earliest successor's decided_at. */
export function supersededAt(
  decisionId: string,
  edges: TemporalEdge[],
  decisions: TemporalDecision[],
): string | null {
  const byId = new Map(decisions.map((d) => [d.id, d]));
  const successors = confirmedSupersedes(edges)
    .filter((e) => e.to_id === decisionId)
    .map((e) => byId.get(e.from_id))
    .filter((d): d is TemporalDecision => !!d);
  if (successors.length === 0) return null;
  return successors.sort((a, b) => dateKey(a).localeCompare(dateKey(b)))[0]!.decided_at;
}

export function validityWindow(
  decision: TemporalDecision,
  edges: TemporalEdge[],
  decisions: TemporalDecision[],
): ValidityWindow {
  return { from: decision.decided_at, until: supersededAt(decision.id, edges, decisions) };
}

/** Every decision connected to `decisionId` through confirmed supersedes edges. */
export function chainIds(decisionId: string, edges: TemporalEdge[]): Set<string> {
  const sup = confirmedSupersedes(edges);
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const e of sup) {
      if (e.from_id === id) walk(e.to_id);
      if (e.to_id === id) walk(e.from_id);
    }
  };
  walk(decisionId);
  return seen;
}

/** The decision that governed at `date` within a supersession chain. */
export function governingDecisionAt<T extends TemporalDecision>(
  chain: T[],
  edges: TemporalEdge[],
  date: string,
): T | null {
  const eligible = chain
    .filter((d) => d.decided_at !== null && d.decided_at <= date)
    .sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
  for (const d of eligible) {
    const until = supersededAt(d.id, edges, chain);
    if (!until || until > date) return d;
  }
  return null;
}

export function buildSupersessionChain(
  decisionId: string,
  edges: TemporalEdge[],
  decisions: TemporalDecision[],
  asOf?: string,
): SupersessionChainEntry[] {
  const ids = chainIds(decisionId, edges);
  const chain = decisions.filter((d) => ids.has(d.id)).sort((a, b) => dateKey(a).localeCompare(dateKey(b)));
  const activeId = asOf ? governingDecisionAt(chain, edges, asOf)?.id : null;
  return chain.map((d) => ({
    id: d.id,
    ref: d.ref,
    title: d.title,
    status: d.status,
    decided_at: d.decided_at,
    active_at_as_of: activeId === d.id,
  }));
}

/** Decisions that were governing in their chain at a point in time. */
export function asOfQuery(decisions: Decision[], edges: DecisionEdge[], date: string): Decision[] {
  const visited = new Set<string>();
  const active: Decision[] = [];
  for (const d of decisions) {
    if (visited.has(d.id)) continue;
    if (d.status === "rejected" || d.status === "candidate") continue;
    const ids = chainIds(d.id, edges);
    for (const id of ids) visited.add(id);
    const chain = decisions.filter((x) => ids.has(x.id) && x.status !== "rejected" && x.status !== "candidate");
    const gov = governingDecisionAt(chain, edges, date);
    if (gov) active.push(gov);
  }
  return active.sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
}
