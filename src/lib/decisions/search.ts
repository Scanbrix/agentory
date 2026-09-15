// Hybrid retrieval: fuzzy keyword match fused with local TF-IDF scoring.
// Copied from Wecord (app/src/lib/wecord/search.ts + semantic-search.ts) and
// adapted so the human-readable id is `ref` rather than `id`. Runs entirely
// in-process, identically in the browser and in the /api/context route, so
// the inspector can prove both sides pick the same records.

import type { Decision } from "./types";

const STOP = new Set(
  "a an the and or but in on at to for of is was are were be been being have has had do does did will would could should may might must not no yes we our they their this that these those it its from with as by about into over after before what why how who when which".split(
    " ",
  ),
);

export function scoreMatch(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 0;
  if (t === q) return 100;
  if (t.includes(q)) return 80 + Math.min(15, Math.round((q.length / t.length) * 15));

  // Token overlap: meaningful query tokens found in the text.
  // Adapted from Wecord: stopwords are dropped first. Checking every raw token
  // as a substring meant "a" and "the" matched almost any record, which
  // inflated keyword scores for every decision in the corpus.
  const qTokens = tokenize(q);
  if (qTokens.length === 0) return 0;
  const hit = qTokens.filter((tok) => tokenInText(tok, t)).length;
  if (hit > 0) return Math.round((hit / qTokens.length) * 60);

  // Subsequence fallback (typo-lite): characters appear in order.
  let i = 0;
  for (const ch of t) {
    if (ch === q[i]) i++;
    if (i === q.length) break;
  }
  return i === q.length ? 25 : 0;
}

/** Levenshtein distance for short strings (search tokens). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + cost);
      prev = tmp;
    }
  }
  return row[b.length]!;
}

function tokenInText(token: string, text: string): boolean {
  if (token.length < 4) {
    // Short tokens must match a whole word, or "car" would match "discard".
    return new RegExp(`(^|[^a-z0-9])${escapeRe(token)}([^a-z0-9]|$)`).test(text);
  }
  if (text.includes(token)) return true;
  const docTokens = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const maxDist = token.length >= 7 ? 2 : 1;
  return docTokens.some((docToken) => levenshtein(token, docToken) <= maxDist);
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

function tokensMatch(queryToken: string, docToken: string): boolean {
  if (queryToken === docToken) return true;
  if (queryToken.length < 4 || docToken.length < 4) return false;
  const maxDist = queryToken.length >= 7 ? 2 : 1;
  return levenshtein(queryToken, docToken) <= maxDist;
}

/**
 * Text blob used for semantic retrieval over a decision. Evidence excerpts
 * are included (capped) so a phrase that only appears in the source can still
 * find the record that quotes it.
 */
export function decisionCorpus(d: Decision): string {
  return [
    d.ref,
    d.title,
    d.reasoning ?? "",
    d.problem ?? "",
    d.decision_maker ?? "",
    d.department,
    d.options_considered.join(" "),
    d.stakeholders.join(" "),
    d.evidence.map((e) => e.excerpt.slice(0, 400)).join(" "),
  ].join(" ");
}

/** TF-IDF cosine similarity, 0-1. */
function semanticScore(query: string, docText: string, idf: Map<string, number>, nDocs: number): number {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return 0;

  const docTokens = tokenize(docText);
  const tf = new Map<string, number>();
  for (const t of docTokens) tf.set(t, (tf.get(t) ?? 0) + 1);

  const qTf = new Map<string, number>();
  for (const t of qTokens) qTf.set(t, (qTf.get(t) ?? 0) + 1);

  const fallbackIdf = Math.log((nDocs + 1) / 1);
  let dot = 0;
  let qNorm = 0;
  let dNorm = 0;

  for (const term of new Set([...qTf.keys(), ...tf.keys()])) {
    const qv = (qTf.get(term) ?? 0) * (idf.get(term) ?? fallbackIdf);
    let dv = 0;
    if (tf.has(term)) {
      dv = ((tf.get(term) ?? 0) / Math.max(docTokens.length, 1)) * (idf.get(term) ?? fallbackIdf);
    } else {
      // Fuzzy: credit doc tokens within edit distance of unmatched query terms.
      for (const [docTerm, count] of tf) {
        if (tokensMatch(term, docTerm)) {
          dv = Math.max(
            dv,
            (count / Math.max(docTokens.length, 1)) * (idf.get(docTerm) ?? fallbackIdf) * 0.85,
          );
        }
      }
    }
    dot += qv * dv;
    qNorm += qv * qv;
    dNorm += dv * dv;
  }
  if (qNorm === 0 || dNorm === 0) return 0;
  return dot / (Math.sqrt(qNorm) * Math.sqrt(dNorm));
}

function buildIdf(decisions: Decision[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const d of decisions) {
    for (const t of new Set(tokenize(decisionCorpus(d)))) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const idf = new Map<string, number>();
  for (const [term, count] of df) idf.set(term, Math.log((decisions.length + 1) / (count + 1)) + 1);
  return idf;
}

export interface HybridMatch {
  decision: Decision;
  score: number;
  keyword: number;
  semantic: number;
}

/** Fuse keyword fuzzy score (0-100) with semantic cosine (0-1). */
export function hybridSearchDecisions(query: string, decisions: Decision[], limit = 10): HybridMatch[] {
  if (!query.trim()) return [];
  const idf = buildIdf(decisions);
  const n = Math.max(decisions.length, 1);
  const results: HybridMatch[] = [];

  for (const d of decisions) {
    const keyword = Math.max(
      scoreMatch(query, d.title),
      scoreMatch(query, d.ref) * 0.9,
      scoreMatch(query, d.reasoning ?? "") * 0.7,
      scoreMatch(query, d.problem ?? "") * 0.65,
    );
    const semantic = semanticScore(query, decisionCorpus(d), idf, n);
    const fused = keyword * 0.55 + semantic * 100 * 0.45;
    if (fused > 12) {
      results.push({
        decision: d,
        score: Math.round(Math.min(100, fused)),
        keyword: Math.round(keyword),
        semantic: Math.round(semantic * 100),
      });
    }
  }

  return results.sort((a, b) => b.score - a.score || a.decision.seq - b.decision.seq).slice(0, limit);
}
