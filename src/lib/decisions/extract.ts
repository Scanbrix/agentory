// Turning pasted text into candidate decisions.
// The rules and the sanitizer are copied from Wecord
// (app/src/lib/wecord/extract.ts). Two adaptations for Agentory:
//   - one paste can contain several decisions, so the model returns an array;
//   - many OpenAI-compatible endpoints reject `json_schema` response formats,
//     so the shape is requested in the prompt and parsed defensively.
// Everything extracted lands as a *candidate* and is invisible to agents
// until a human confirms it.

import { DEPARTMENTS, EDGE_TYPES, type Department, type EdgeType, type ExtractionResult, type InferableField } from "./types";

export const EXTRACTION_SYSTEM_PROMPT = `You extract structured Decision Objects from workplace text (meeting notes, Slack threads, email threads, documents).

Rules — these are absolute:
1. Extract only what is present in the text or strongly implied by it. For every field you fill, decide whether it was STATED or INFERRED, and list every inferred field in "inferred_fields". Never present inference as fact.
2. If the "why" behind a decision cannot be determined from the text, return "reasoning": null. Do NOT invent a rationale. A wrong "why" is worse than a missing one. The same applies to "problem" and "decision_maker".
3. Return "confidence" (0-100) per decision and a one-line "extraction_note" describing what was clear and what was inferred. 85+ only when the decision, its rationale, and who made it are all explicit.
4. Discussion without a concrete decision is not a decision. Leave it out.
5. "title" is one plain present-tense sentence a colleague would recognise, max 120 characters.
6. "decided_at" is ONLY a date stated in the text, ISO format (YYYY-MM-DD). Otherwise null.
7. "options_considered" lists alternatives explicitly discussed, not ones you imagine.
8. "decision_maker": only a person the text shows actually made the call. Group consensus is not one person. Otherwise null.
9. "related" captures explicit links to other decisions — especially "supersedes" when the text says a decision replaces or overturns an earlier one. Use the referenced decision's DEC-#### id or title in "ref". Only include links clearly stated.
10. Match the source's strength of language. Do not escalate "risky" to "critical".

"department" must be one of: ${DEPARTMENTS.join(", ")}.
"related[].type" must be one of: ${EDGE_TYPES.join(", ")}.

Respond with ONLY a JSON object, no prose and no code fences:
{"decisions":[{"title":string,"department":string|null,"decided_at":string|null,"decision_maker":string|null,"stakeholders":string[],"problem":string|null,"reasoning":string|null,"options_considered":string[],"review_after":string|null,"confidence":number,"extraction_note":string,"inferred_fields":string[],"related":[{"type":string,"ref":string}]}]}
Return {"decisions":[]} if the text contains no decision.`;

export function extractionUserPrompt(sourceLabel: string, text: string, existing: { ref: string; title: string }[]) {
  const known = existing.length
    ? `Existing decisions you may reference in "related":\n${existing.map((d) => `${d.ref} — ${d.title}`).join("\n")}\n\n`
    : "";
  return `${known}Source: ${sourceLabel}\n--- Text ---\n${text.slice(0, 12000)}`;
}

/** Pull the first JSON object out of a model reply, tolerating code fences and chatter. */
export function parseModelJson(raw: string): unknown {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model did not return JSON.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

const INFERABLE: InferableField[] = [
  "title",
  "decision_maker",
  "stakeholders",
  "problem",
  "reasoning",
  "options_considered",
  "department",
  "decided_at",
  "review_after",
];

/** Clamp and sanitise whatever the model returned into a safe ExtractionResult. Copied from Wecord. */
export function sanitizeExtraction(raw: unknown): ExtractionResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
  const strArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];
  const dept = str(r.department);
  const isoDate = (v: unknown) => {
    const s = str(v);
    return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  };
  return {
    is_decision: r.is_decision !== false && !!str(r.title),
    title: str(r.title)?.slice(0, 140) ?? null,
    department: (DEPARTMENTS as string[]).includes(dept ?? "") ? (dept as Department) : null,
    decided_at: isoDate(r.decided_at),
    decision_maker: str(r.decision_maker),
    stakeholders: strArr(r.stakeholders),
    problem: str(r.problem),
    reasoning: str(r.reasoning),
    options_considered: strArr(r.options_considered),
    review_after: isoDate(r.review_after),
    confidence: Math.max(0, Math.min(100, Math.round(Number(r.confidence) || 0))),
    extraction_note: str(r.extraction_note) ?? "",
    inferred_fields: strArr(r.inferred_fields).filter((f): f is InferableField =>
      (INFERABLE as string[]).includes(f),
    ),
    related: parseRelated(r.related),
  };
}

function parseRelated(v: unknown): { type: EdgeType; ref: string }[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: { type: EdgeType; ref: string }[] = [];
  for (const item of v) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const type = String(o.type ?? "").trim().toLowerCase().replace(/\s+/g, "_");
    const ref = String(o.ref ?? "").trim();
    if ((EDGE_TYPES as string[]).includes(type) && ref) out.push({ type: type as EdgeType, ref });
  }
  return out.length > 0 ? out : undefined;
}

/** Parse a full model reply into sanitised decisions, dropping non-decisions. */
export function parseExtraction(raw: string): ExtractionResult[] {
  const parsed = parseModelJson(raw) as { decisions?: unknown };
  const list = Array.isArray(parsed.decisions) ? parsed.decisions : Array.isArray(parsed) ? parsed : [];
  return list.map(sanitizeExtraction).filter((d) => d.is_decision && d.title);
}
