import { sanitizeExtraction } from "./extract";
import type { Department, ExtractionResult } from "./types";

const MONTHS: Record<string, string> = {
  jan: "01", january: "01",
  feb: "02", february: "02",
  mar: "03", march: "03",
  apr: "04", april: "04",
  may: "05",
  jun: "06", june: "06",
  jul: "07", july: "07",
  aug: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", october: "10",
  nov: "11", november: "11",
  dec: "12", december: "12",
};

const DECISION =
  /\b(agreed|agree(?:d)? we(?:'ll| will)|decided|we(?:'ll| will) (?:keep|add|use|drop|pause|stop|raise|lower)|keep the|no change|effective|replaces?|going with|signed off|settled on|moving forward|from \d|auto-approv)\b/i;

const NOT_A_DECISION =
  /\b(nobody decided|no one decided|we(?:'ll| will) revisit|floated|should we|thoughts on|could not reach|has not converged|not a settled)\b/i;

const DEPT: [RegExp, Department][] = [
  [/\b(claim|fraud|ops|sla|queue|adjuster)\b/i, "ops"],
  [/\b(pric(?:e|ing)|premium|finance|budget|cfo)\b/i, "finance"],
  [/\b(engineer|postgres|architecture|model routes)\b/i, "engineering"],
  [/\b(marketing|search|campaign|growth)\b/i, "marketing"],
  [/\b(sales|corporate travel|buyer)\b/i, "sales"],
  [/\b(product|roadmap|add-on|cfar)\b/i, "product"],
  [/\b(legal|leadership|ceo|us market)\b/i, "leadership"],
];

/**
 * On-device extraction. No model, no tokens. Finds explicit decisions in
 * notes and drops discussion that never landed.
 */
export function extractDecisionsLocally(
  text: string,
  existing: { ref: string; title: string }[] = [],
): ExtractionResult[] {
  const source = text.trim();
  if (source.length < 40) return [];
  const yearHint = source.match(/\b(20\d{2})\b/)?.[1] ?? null;
  const out: ExtractionResult[] = [];
  const seen = new Set<string>();

  for (const unit of splitUnits(source)) {
    if (NOT_A_DECISION.test(unit) && !DECISION.test(unit)) continue;
    if (!DECISION.test(unit) || NOT_A_DECISION.test(unit.split(/[.!?]/).pop() ?? "")) {
      if (NOT_A_DECISION.test(unit) && !/\b(agreed|decided|keep the|we'll add|we will add)\b/i.test(unit)) continue;
    }
    if (!DECISION.test(unit)) continue;

    const title = titleFrom(unit);
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const maker = speakerOf(unit);
    const because = reasonFrom(unit);
    const date = dateFrom(unit, yearHint);
    const inferred: ExtractionResult["inferred_fields"] = ["title"];
    if (!maker) inferred.push("decision_maker");
    if (!because) inferred.push("reasoning");
    if (!date) inferred.push("decided_at");
    inferred.push("department");

    const related = relatedFrom(unit, existing);
    const raw = {
      title,
      department: departmentOf(unit),
      decided_at: date,
      decision_maker: maker,
      stakeholders: maker ? [maker] : [],
      problem: problemFrom(unit),
      reasoning: because,
      options_considered: optionsFrom(unit),
      confidence: maker && because ? 74 : maker ? 66 : 58,
      extraction_note: "Extracted on this device from the wording. No model was called.",
      inferred_fields: inferred,
      related,
    };
    const d = sanitizeExtraction(raw);
    if (d.is_decision && d.title) out.push(d);
  }

  return out;
}

function splitUnits(text: string): string[] {
  const speakers = text.split(/(?=^[A-Za-z][\w .'-]{0,48}:)/m).map((s) => s.trim()).filter((s) => s.length > 24);
  if (speakers.length >= 2) return speakers;
  return text
    .split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40);
}

function speakerOf(unit: string): string | null {
  const m = unit.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\s*:/);
  if (m?.[1] && !/^(Claims|Attendees|Agenda)$/i.test(m[1])) return m[1];
  const named = unit.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:agreed|decided|signed off)\b/);
  return named?.[1] ?? null;
}

function titleFrom(unit: string): string | null {
  const sentences = unit.replace(/^[A-Za-z][\w .'-]{0,48}:\s*/, "").split(/(?<=[.!?])\s+/);
  const hit = sentences.find((s) => DECISION.test(s) && !NOT_A_DECISION.test(s)) ?? sentences[0];
  if (!hit) return null;
  let t = hit
    .replace(/^(?:agreed(?: that)?|decided(?: that)?|we(?:'ll| will)|so we)\s+/i, "")
    .replace(/\bNo change\.?$/i, "")
    .trim();
  t = t.replace(/^[a-z]/, (c) => c.toUpperCase());
  if (t.length < 12) return null;
  if (t.length > 120) t = `${t.slice(0, 117).replace(/\s+\S*$/, "")}…`;
  return t.replace(/[.]+$/, "");
}

function reasonFrom(unit: string): string | null {
  const m = unit.match(/\b(?:because|so we|so that)\s+([^.]{12,220})/i);
  return m?.[1]?.trim() ?? null;
}

function problemFrom(unit: string): string | null {
  const m = unit.match(/\b(?:because|response times|fraud|backlog|loss ratio)[^.!]{8,180}/i);
  return m?.[0]?.trim() ?? null;
}

function optionsFrom(unit: string): string[] {
  const or = unit.match(/\b(?:rather than|instead of)\s+([^.]{8,80})/i);
  return or?.[1] ? [or[1].trim()] : [];
}

function departmentOf(unit: string): Department | null {
  for (const [re, d] of DEPT) if (re.test(unit)) return d;
  return "ops";
}

function dateFrom(unit: string, yearHint: string | null): string | null {
  const iso = unit.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const named = unit.match(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+(\d{4}))?\b/i);
  if (named) {
    const day = named[1]!.padStart(2, "0");
    const month = MONTHS[named[2]!.toLowerCase()];
    const year = named[3] ?? yearHint;
    if (month && year) return `${year}-${month}-${day}`;
  }
  return null;
}

function relatedFrom(unit: string, existing: { ref: string; title: string }[]) {
  const refs = [...unit.matchAll(/\b(DEC-\d{3,})\b/gi)].map((m) => m[1]!.toUpperCase());
  const related: { type: "supersedes"; ref: string }[] = [];
  if (/\b(replaces?|supersedes?|overturns?)\b/i.test(unit)) {
    for (const ref of refs) related.push({ type: "supersedes", ref });
    for (const e of existing) {
      if (unit.toLowerCase().includes(e.title.slice(0, 28).toLowerCase())) {
        related.push({ type: "supersedes", ref: e.ref });
      }
    }
  } else {
    for (const ref of refs) related.push({ type: "supersedes", ref });
  }
  const uniq = [...new Map(related.map((r) => [r.ref, r])).values()];
  return uniq.length ? uniq : undefined;
}
