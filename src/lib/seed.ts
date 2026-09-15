// Room content payloads for the atomic Postgres functions
// gather_create_room and gather_reset_demo (supabase/migrations/0003).
// Building the payload here keeps the demo content in TypeScript, next to the
// fixture the tests use, while the database applies it in one transaction.

import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMO_DECISIONS, DEMO_EDGES, DEMO_GROUPS, DEMO_NOTES, DEMO_ROOM_NAME, DEMO_SLUG, DEMO_THREADS } from "./demo";
import type { AgentGroup } from "./types";
import { formatRef } from "./decisions/types";
import type { Room } from "./types";

const STARTER_GROUP = {
  name: "General",
  blurb: "A starting group. Rename it, or place new pods around the room.",
  accent: "violet",
  x: 640,
  y: 250,
  memory: "",
  agents: [
    {
      name: "Assistant",
      role: "Generalist",
      persona: "You are a sharp, concise teammate. You cite recorded decisions when they apply.",
    },
  ],
};

export function roomPayload(slug: string) {
  if (slug !== DEMO_SLUG) return { groups: [STARTER_GROUP], notes: [], decisions: [], edges: [] };

  const seqByKey = new Map(DEMO_DECISIONS.map((d, i) => [d.k, i + 1]));
  return {
    groups: DEMO_GROUPS,
    notes: DEMO_NOTES.map((body) => ({ body, author: "Demo seed" })),
    decisions: DEMO_DECISIONS.map((d, i) => ({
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
      confidence: d.confidence,
      inferred_fields: d.inferred_fields,
      priority: d.priority,
      extraction_note: d.extraction_note,
      source: "seed",
      created_by: "Demo seed",
      confirmed_by: d.status === "candidate" ? null : "Demo seed",
    })),
    edges: DEMO_EDGES.map((e) => ({
      from_seq: seqByKey.get(e.from),
      to_seq: seqByKey.get(e.to),
      type: e.type,
      rationale: e.rationale,
      proposed_by: e.proposed_by,
      confirmed: e.confirmed,
    })),
  };
}

/** Find the room, or create and seed it in a single transaction. */
export async function openOrCreateRoom(sb: SupabaseClient, slug: string, fallbackName: string): Promise<Room> {
  const found = await sb.from("gather_rooms").select("*").eq("slug", slug).maybeSingle();
  if (found.error) throw found.error;
  if (found.data) return found.data as Room;

  const created = await sb.rpc("gather_create_room", {
    p_slug: slug,
    p_name: slug === DEMO_SLUG ? DEMO_ROOM_NAME : fallbackName,
    p: roomPayload(slug),
  });
  if (created.error) throw created.error;
  return created.data as Room;
}

/** Wipe and reseed the demo room in one transaction. The database refuses any other room. */
export async function resetDemoRoom(sb: SupabaseClient, roomId: string) {
  const { error } = await sb.rpc("gather_reset_demo", { p_room: roomId, p: roomPayload(DEMO_SLUG) });
  if (error) throw error;
}

/**
 * Existing demo rooms were seeded without threads. If the room has groups but
 * no messages, plant the sample conversations so visitors can retrieve another
 * table's chat on the first visit — without wiping their review queue.
 */
export async function ensureDemoConversations(sb: SupabaseClient, roomId: string, groups: AgentGroup[]) {
  const { data: existing, error: existingErr } = await sb
    .from("gather_threads")
    .select("title")
    .eq("room_id", roomId);
  if (existingErr) return;
  const have = new Set((existing ?? []).map((t) => t.title as string));
  if (DEMO_THREADS.every((s) => have.has(s.title))) return;

  const { count, error: countErr } = await sb
    .from("gather_messages")
    .select("id", { count: "exact", head: true })
    .eq("room_id", roomId);
  if (countErr) return;
  if ((count ?? 0) > 0 && DEMO_THREADS.some((s) => have.has(s.title))) return;

  const byName = new Map(groups.map((g) => [g.name, g]));
  for (const seed of DEMO_THREADS) {
    if (have.has(seed.title)) continue;
    const group = byName.get(seed.group);
    if (!group) continue;
    const thread = await sb
      .from("gather_threads")
      .insert({
        room_id: roomId,
        group_id: group.id,
        title: seed.title,
        created_by: "Demo seed",
      })
      .select("id")
      .single();
    if (thread.error || !thread.data) continue;
    const rows = seed.messages.map((m, i) => ({
      room_id: roomId,
      thread_id: thread.data.id,
      role: m.role,
      content: m.content,
      author_name: m.who,
      agent_name: m.agent ?? null,
      model: m.role === "assistant" ? "demo-seed" : null,
      created_at: new Date(Date.now() + i * 1000).toISOString(),
    }));
    await sb.from("gather_messages").insert(rows);
  }
}
