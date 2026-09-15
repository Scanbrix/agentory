// Decision memory data model.
// Copied from Wecord (app/src/lib/wecord/types.ts) and adapted for Agentory:
// decisions belong to a room instead of a workspace, rows use a uuid `id`,
// and the human-readable DEC-#### identifier lives in `ref`.

export type DecisionStatus =
  | "candidate"
  | "confirmed"
  | "active"
  | "superseded"
  | "archived"
  | "rejected";

export type Department =
  | "leadership"
  | "engineering"
  | "product"
  | "marketing"
  | "sales"
  | "finance"
  | "ops"
  | "hr"
  | "other";

export type EdgeType =
  | "supersedes"
  | "depends_on"
  | "influences"
  | "conflicts_with"
  | "implements"
  | "references";

export type SourceType = "slack" | "gmail" | "outlook" | "gdrive" | "document" | "manual";

export interface Evidence {
  type: SourceType;
  excerpt: string;
  source_url: string | null;
  source_ref: string | null;
}

/** Fields the extraction model may infer rather than find stated verbatim. */
export type InferableField =
  | "title"
  | "decision_maker"
  | "stakeholders"
  | "problem"
  | "reasoning"
  | "options_considered"
  | "department"
  | "decided_at"
  | "review_after";

export type DecisionPriority = "critical" | "priority" | "normal" | "low";

export interface Decision {
  id: string;
  room_id: string;
  /** Immutable human-readable id, e.g. DEC-0042. Never reused. */
  ref: string;
  seq: number;
  title: string;
  status: DecisionStatus;
  department: Department;
  /** ISO date the decision was taken, as stated in the source. */
  decided_at: string | null;
  decision_maker: string | null;
  stakeholders: string[];
  problem: string | null;
  /** Why this option won. Null means it was never recorded; it is never invented. */
  reasoning: string | null;
  options_considered: string[];
  evidence: Evidence[];
  review_after: string | null;
  /** Extraction confidence, 0-100. */
  confidence: number;
  /** Which fields were inferred rather than stated. Inference is never shown as fact. */
  inferred_fields: InferableField[];
  priority: DecisionPriority;
  extraction_note: string | null;
  source: "seed" | "extracted" | "manual";
  created_by: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface DecisionEdge {
  id: string;
  room_id: string;
  from_id: string;
  to_id: string;
  type: EdgeType;
  /** One sentence explaining why the edge exists. */
  rationale: string;
  /** AI-proposed edges stay unconfirmed until a human confirms them. */
  proposed_by: "ai" | "human";
  confirmed: boolean;
  created_at: string;
}

export interface DecisionVersion {
  id: string;
  room_id: string;
  decision_id: string;
  version: number;
  snapshot: Partial<Decision>;
  diff_summary: string | null;
  created_by: string;
  created_at: string;
}

/** Strict JSON shape the extraction model must return. */
export interface ExtractionResult {
  is_decision: boolean;
  title: string | null;
  department: Department | null;
  decided_at: string | null;
  decision_maker: string | null;
  stakeholders: string[];
  problem: string | null;
  reasoning: string | null;
  options_considered: string[];
  review_after: string | null;
  confidence: number;
  extraction_note: string;
  inferred_fields: InferableField[];
  /** Relationships declared in the source; `ref` is a DEC-#### id or a title. */
  related?: { type: EdgeType; ref: string }[];
}

/** Statuses an agent is allowed to read. Candidates have not passed human review. */
export const RETRIEVABLE: DecisionStatus[] = ["confirmed", "active", "superseded"];

/** Decision health: completeness of the "why". 0-100. Copied from Wecord. */
export function decisionHealth(d: Decision): number {
  let score = 40;
  if (d.reasoning) score += 20;
  if (d.problem) score += 12;
  if (d.decision_maker) score += 12;
  if (d.options_considered.length > 0) score += 8;
  if (d.evidence.length > 0) score += 8;
  if (d.inferred_fields.includes("reasoning")) score -= 6;
  if (d.inferred_fields.includes("decision_maker")) score -= 4;
  return Math.max(0, Math.min(100, score));
}

export const DEPARTMENTS: Department[] = [
  "leadership",
  "engineering",
  "product",
  "marketing",
  "sales",
  "finance",
  "ops",
  "hr",
  "other",
];

export const EDGE_TYPES: EdgeType[] = [
  "supersedes",
  "depends_on",
  "influences",
  "conflicts_with",
  "implements",
  "references",
];

export const EDGE_LABEL: Record<EdgeType, string> = {
  supersedes: "supersedes",
  depends_on: "depends on",
  influences: "influenced by",
  conflicts_with: "conflicts with",
  implements: "implements",
  references: "references",
};

export function formatRef(seq: number) {
  return `DEC-${String(seq).padStart(4, "0")}`;
}
