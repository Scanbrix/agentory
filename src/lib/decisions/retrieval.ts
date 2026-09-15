// What actually reaches an agent. Search finds candidates; this layer applies
// the rules that make memory trustworthy and records why every record was
// included or left out, so the inspector can show the reasoning, not just the
// result.
//
//   1. Only human-confirmed decisions are retrievable (the review gate).
//   2. A match that was replaced is swapped for the decision that replaced
//      it, evaluated at `asOf` (today by default).
//   3. Rejected or archived records never reach the prompt.

import { hybridSearchDecisions } from "./search";
import { chainIds, governingDecisionAt } from "./temporal";
import type { Decision, DecisionEdge } from "./types";

export type IncludeReason = "matched" | "governs_instead";
export type FilterReason =
  | "below_cutoff"
  | "superseded"
  | "awaiting_review"
  | "rejected"
  | "archived"
  | "not_yet_decided";

export interface IncludedDecision {
  decision: Decision;
  score: number;
  keyword: number;
  semantic: number;
  reason: IncludeReason;
  /** Refs of matched records this one stands in for (reason "governs_instead"). */
  insteadOf: string[];
}

export interface FilteredDecision {
  decision: Decision;
  score: number;
  reason: FilterReason;
  /** For "superseded": the ref that governs instead. */
  governedBy: string | null;
}

export interface RetrievalResult {
  query: string;
  asOf: string;
  included: IncludedDecision[];
  filtered: FilteredDecision[];
  /** Total searchable records considered. */
  considered: number;
  /** Minimum fused score a match needed to reach the prompt. */
  cutoff: number;
}

/**
 * Search (Wecord's hybrid scorer) keeps anything above 12, which suits a
 * search box. A prompt pays for every record, so injection needs a stronger
 * match: an absolute floor, and a fraction of the best match's score.
 */
export const PROMPT_FLOOR = 18;
export const PROMPT_RELATIVE = 0.55;

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function retrieveDecisions(opts: {
  query: string;
  decisions: Decision[];
  edges: DecisionEdge[];
  asOf?: string;
  limit?: number;
}): RetrievalResult {
  const { query, decisions, edges } = opts;
  const asOf = opts.asOf ?? today();
  const limit = opts.limit ?? 5;

  const matches = hybridSearchDecisions(query, decisions, 12);
  const top = matches[0]?.score ?? 0;
  const cutoff = Math.max(PROMPT_FLOOR, Math.round(top * PROMPT_RELATIVE));
  const included = new Map<string, IncludedDecision>();
  const filtered = new Map<string, FilteredDecision>();

  for (const m of matches) {
    const d = m.decision;
    const strongEnough = m.score >= cutoff;

    if (d.status === "candidate") {
      filtered.set(d.id, { decision: d, score: m.score, reason: "awaiting_review", governedBy: null });
      continue;
    }
    if (d.status === "rejected" || d.status === "archived") {
      filtered.set(d.id, { decision: d, score: m.score, reason: d.status, governedBy: null });
      continue;
    }

    const governing = governingFor(d, decisions, edges, asOf);
    if (!governing) {
      filtered.set(d.id, { decision: d, score: m.score, reason: "not_yet_decided", governedBy: null });
      continue;
    }

    if (governing.id === d.id) {
      if (!strongEnough) {
        filtered.set(d.id, { decision: d, score: m.score, reason: "below_cutoff", governedBy: null });
        continue;
      }
      const prior = included.get(d.id);
      if (!prior || prior.score < m.score) {
        included.set(d.id, { ...m, reason: "matched", insteadOf: prior?.insteadOf ?? [] });
      }
      continue;
    }

    // Another record in the chain governs at `asOf`. Either the match was
    // replaced, or (for a past date) the match had not been decided yet.
    const notYet = d.decided_at !== null && d.decided_at > asOf;
    filtered.set(d.id, {
      decision: d,
      score: m.score,
      reason: notYet ? "not_yet_decided" : "superseded",
      governedBy: governing.ref,
    });
    const existing = included.get(governing.id);
    if (existing) {
      if (!existing.insteadOf.includes(d.ref)) existing.insteadOf.push(d.ref);
    } else if (strongEnough) {
      // Only a strong match may pull its successor into the prompt.
      included.set(governing.id, {
        decision: governing,
        score: m.score,
        keyword: 0,
        semantic: 0,
        reason: "governs_instead",
        insteadOf: [d.ref],
      });
    }
  }

  // A record can be both matched and a governing successor; matched wins.
  for (const id of included.keys()) filtered.delete(id);

  return {
    query,
    asOf,
    included: [...included.values()].sort((a, b) => b.score - a.score).slice(0, limit),
    filtered: [...filtered.values()].sort((a, b) => b.score - a.score),
    considered: decisions.filter((d) => d.status !== "rejected").length,
    cutoff,
  };
}

/** The confirmed decision governing `d`'s supersession chain at `asOf`. */
export function governingFor(
  d: Decision,
  decisions: Decision[],
  edges: DecisionEdge[],
  asOf: string,
): Decision | null {
  const ids = chainIds(d.id, edges);
  const chain = decisions.filter(
    (x) => ids.has(x.id) && x.status !== "candidate" && x.status !== "rejected" && x.status !== "archived",
  );
  if (chain.length <= 1) {
    // Standalone record: it governs unless it is dated after `asOf`.
    return d.decided_at && d.decided_at > asOf ? null : d;
  }
  return governingDecisionAt(chain, edges, asOf);
}

export const FILTER_LABEL: Record<FilterReason, string> = {
  below_cutoff: "below relevance cutoff",
  superseded: "superseded",
  awaiting_review: "awaiting human review",
  rejected: "rejected",
  archived: "archived",
  not_yet_decided: "not yet decided at this date",
};
