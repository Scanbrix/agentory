// In-memory Decision/Edge objects built from the demo seed. Used by the unit
// tests and by the inspector's logic checks, so both verify the exact records
// the demo room is seeded with.

import { DEMO_DECISIONS, DEMO_EDGES } from "../demo";
import { formatRef, type Decision, type DecisionEdge } from "./types";

export interface Fixture {
  decisions: Decision[];
  edges: DecisionEdge[];
  byKey: Map<string, Decision>;
}

export function buildFixture(roomId = "fixture-room"): Fixture {
  const stamp = "2025-09-10T00:00:00.000Z";
  const byKey = new Map<string, Decision>();
  const decisions = DEMO_DECISIONS.map((d, i): Decision => {
    const row: Decision = {
      id: `dec-${d.k}`,
      room_id: roomId,
      ref: formatRef(i + 1),
      seq: i + 1,
      title: d.title,
      status: d.status,
      department: d.department,
      decided_at: d.decided_at,
      decision_maker: d.decision_maker,
      stakeholders: d.stakeholders,
      problem: d.problem,
      reasoning: d.reasoning,
      options_considered: d.options_considered,
      evidence: [{ type: "document", excerpt: d.excerpt, source_url: null, source_ref: null }],
      review_after: null,
      confidence: d.confidence,
      inferred_fields: d.inferred_fields,
      priority: d.priority,
      extraction_note: d.extraction_note,
      source: "seed",
      created_by: "seed",
      confirmed_by: d.status === "candidate" ? null : "seed",
      confirmed_at: d.status === "candidate" ? null : stamp,
      version: 1,
      created_at: stamp,
      updated_at: stamp,
    };
    byKey.set(d.k, row);
    return row;
  });
  const edges = DEMO_EDGES.map(
    (e, i): DecisionEdge => ({
      id: `edge-${i}`,
      room_id: roomId,
      from_id: byKey.get(e.from)!.id,
      to_id: byKey.get(e.to)!.id,
      type: e.type,
      rationale: e.rationale,
      proposed_by: e.proposed_by,
      confirmed: e.confirmed,
      created_at: stamp,
    }),
  );
  return { decisions, edges, byKey };
}
