// A trace is one agent turn (or a no-key dry run, or a health-check probe),
// written to the database so anyone in the room can inspect what happened.

import type { FilterReason, IncludeReason, RetrievalResult } from "./decisions/retrieval";
import type { BuiltPrompt } from "./prompt";

export interface TraceRetrievalEntry {
  id: string;
  ref: string;
  title: string;
  status: string;
  score: number;
  keyword?: number;
  semantic?: number;
  reason: IncludeReason | FilterReason;
  insteadOf?: string[];
  governedBy?: string | null;
}

export interface TraceRetrieval {
  query: string;
  asOf: string;
  cutoff: number;
  considered: number;
  included: TraceRetrievalEntry[];
  filtered: TraceRetrievalEntry[];
}

export interface TraceSection {
  key: string;
  label: string;
  origin: string;
  chars: number;
  approxTokens: number;
  body: string;
}

export interface Trace {
  id: string;
  room_id: string;
  thread_id: string | null;
  group_id: string | null;
  message_id: string | null;
  kind: "turn" | "dry_run" | "probe";
  status: "running" | "ok" | "error" | "aborted";
  actor: string;
  agent_name: string | null;
  model: string | null;
  provider_host: string | null;
  query: string | null;
  retrieval: TraceRetrieval | Record<string, never>;
  sections: TraceSection[];
  system_chars: number | null;
  approx_tokens: number | null;
  inherited_count: number;
  ttft_ms: number | null;
  duration_ms: number | null;
  output_chars: number | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export function serializeRetrieval(r: RetrievalResult): TraceRetrieval {
  return {
    query: r.query,
    asOf: r.asOf,
    cutoff: r.cutoff,
    considered: r.considered,
    included: r.included.map((i) => ({
      id: i.decision.id,
      ref: i.decision.ref,
      title: i.decision.title,
      status: i.decision.status,
      score: i.score,
      keyword: i.keyword,
      semantic: i.semantic,
      reason: i.reason,
      insteadOf: i.insteadOf,
    })),
    filtered: r.filtered.map((f) => ({
      id: f.decision.id,
      ref: f.decision.ref,
      title: f.decision.title,
      status: f.decision.status,
      score: f.score,
      reason: f.reason,
      governedBy: f.governedBy,
    })),
  };
}

export function serializeSections(p: BuiltPrompt): TraceSection[] {
  return p.sections.map((s) => ({
    key: s.key,
    label: s.label,
    origin: s.origin,
    chars: s.body.length,
    approxTokens: s.approxTokens,
    body: s.body,
  }));
}

export function hostOfUrl(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}
