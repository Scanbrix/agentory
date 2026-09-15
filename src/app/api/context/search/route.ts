import type { NextRequest } from "next/server";
import { serverSupabase } from "@/lib/supabase-server";
import { retrieveDecisions, today } from "@/lib/decisions/retrieval";
import { decisionHealth, type Decision, type DecisionEdge } from "@/lib/decisions/types";

export const runtime = "nodejs";

/**
 * GET /api/context/search?room=<slug>&q=<query>[&as_of=YYYY-MM-DD]
 *
 * Pull-based context for agents outside the room (Cursor, Claude, a script).
 * The `results` objects follow Wecord's /api/context/search contract; this
 * adds `filtered`, so a caller can see what was held back and why.
 *
 * The server runs the same retrieval code as the browser, and the inspector
 * checks that both return identical records.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const slug = params.get("room")?.trim();
  const q = params.get("q")?.trim() ?? "";
  const asOfParam = params.get("as_of")?.trim();

  if (!slug) return Response.json({ error: "Missing query parameter: room" }, { status: 400 });
  if (!q) return Response.json({ error: "Missing query parameter: q" }, { status: 400 });
  if (asOfParam && !/^\d{4}-\d{2}-\d{2}$/.test(asOfParam)) {
    return Response.json({ error: "as_of must be YYYY-MM-DD" }, { status: 400 });
  }

  const sb = serverSupabase();
  if (!sb) return Response.json({ error: "Supabase is not configured on this server." }, { status: 500 });

  const started = Date.now();
  const room = await sb.from("gather_rooms").select("id, name").eq("slug", slug).maybeSingle();
  if (room.error) return Response.json({ error: room.error.message }, { status: 500 });
  if (!room.data) return Response.json({ error: `No room called "${slug}".` }, { status: 404 });

  const [d, e] = await Promise.all([
    sb.from("gather_decisions").select("*").eq("room_id", room.data.id).order("seq"),
    sb.from("gather_decision_edges").select("*").eq("room_id", room.data.id),
  ]);
  if (d.error || e.error) {
    return Response.json({ error: (d.error ?? e.error)!.message }, { status: 500 });
  }

  const decisions = (d.data ?? []) as Decision[];
  const edges = (e.data ?? []) as DecisionEdge[];
  const asOf = asOfParam ?? today();
  const r = retrieveDecisions({ query: q, decisions, edges, asOf });
  const byId = new Map(decisions.map((x) => [x.id, x]));
  const refOf = (id: string) => byId.get(id)?.ref ?? id;
  const includedIds = new Set(r.included.map((i) => i.decision.id));

  return Response.json({
    room: slug,
    query: q,
    as_of: asOf,
    cutoff: r.cutoff,
    considered: r.considered,
    ms: Date.now() - started,
    results: r.included.map(({ decision: x, score, semantic, keyword, reason, insteadOf }) => ({
      id: x.ref,
      title: x.title,
      status: x.status,
      department: x.department,
      decided_at: x.decided_at,
      decision_maker: x.decision_maker,
      problem: x.problem,
      reasoning: x.reasoning,
      options_considered: x.options_considered,
      inferred_fields: x.inferred_fields,
      confidence: x.confidence,
      health: decisionHealth(x),
      relevance: score,
      semantic_score: semantic,
      keyword_score: keyword,
      reason,
      instead_of: insteadOf,
      superseded: edges
        .filter((ed) => ed.confirmed && ed.type === "supersedes" && ed.from_id === x.id)
        .map((ed) => refOf(ed.to_id)),
      superseded_by: edges
        .filter((ed) => ed.confirmed && ed.type === "supersedes" && ed.to_id === x.id)
        .map((ed) => refOf(ed.from_id)),
      relationships: edges
        .filter((ed) => ed.confirmed && (ed.from_id === x.id || ed.to_id === x.id))
        .map((ed) => {
          const other = ed.from_id === x.id ? ed.to_id : ed.from_id;
          return {
            type: ed.type,
            direction: ed.from_id === x.id ? "outgoing" : "incoming",
            decision_id: refOf(other),
            rationale: ed.rationale,
            in_results: includedIds.has(other),
          };
        }),
    })),
    filtered: r.filtered.map((f) => ({
      id: f.decision.ref,
      title: f.decision.title,
      status: f.decision.status,
      relevance: f.score,
      reason: f.reason,
      governed_by: f.governedBy,
    })),
  });
}
