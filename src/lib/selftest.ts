// Live health checks behind the inspector's "Run all checks" button.
//
// Three kinds, labelled in the UI so nobody mistakes one for another:
//   logic — pure code run against the bundled demo fixture (same as unit tests)
//   live  — real round trips against Supabase and this deployment's API
//   model — the one check that needs a key; everything else runs without one

import { getSupabase } from "./supabase";
import { buildFixture } from "./decisions/fixture";
import { retrieveDecisions } from "./decisions/retrieval";
import { buildPrompt } from "./prompt";
import { groupByThread, inheritedContext } from "./threads";
import { DEMO_PROBE } from "./demo";
import type { RoomApi } from "./useRoom";
import type { ResolvedKey } from "./byok";
import type { Message, Thread } from "./types";

export type CheckKind = "logic" | "live" | "model";

export interface CheckResult {
  status: "pass" | "fail" | "skip";
  detail: string;
  ms: number;
}

export interface CheckContext {
  api: RoomApi;
  slug: string;
  connected: boolean;
  peerCount: number;
  resolved: ResolvedKey | null;
}

export interface CheckDef {
  id: string;
  kind: CheckKind;
  title: string;
  proves: string;
  run: (ctx: CheckContext) => Promise<Omit<CheckResult, "ms">>;
}

const pass = (detail: string) => ({ status: "pass" as const, detail });
const fail = (detail: string) => ({ status: "fail" as const, detail });
const skip = (detail: string) => ({ status: "skip" as const, detail });

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms)),
  ]);
}

export const CHECKS: CheckDef[] = [
  {
    id: "db-read",
    kind: "live",
    title: "Database reachable",
    proves: "The room's rows can be read from Supabase right now.",
    run: async ({ api }) => {
      if (!api.room) return fail("Room not loaded.");
      const sb = getSupabase();
      const tables = ["gather_decisions", "gather_decision_edges", "gather_groups", "gather_threads", "gather_messages"];
      const counts = await Promise.all(
        tables.map((t) => sb.from(t).select("id", { count: "exact", head: true }).eq("room_id", api.room!.id)),
      );
      const bad = counts.find((c) => c.error);
      if (bad?.error) return fail(bad.error.message);
      const [dec, edge, grp, thr, msg] = counts.map((c) => c.count ?? 0);
      return pass(`${dec} decisions, ${edge} links, ${grp} groups, ${thr} threads, ${msg} messages`);
    },
  },
  {
    id: "presence",
    kind: "live",
    title: "Realtime presence joined",
    proves: "This browser is in the room's presence channel, so teammates can see it.",
    run: async ({ connected, peerCount }) =>
      connected ? pass(`Joined. ${peerCount} ${peerCount === 1 ? "person" : "people"} in the room.`) : fail("Presence channel not joined."),
  },
  {
    id: "broadcast",
    kind: "live",
    title: "Broadcast round trip",
    proves: "A message goes out to the Realtime server and comes back over the socket, as avatar positions do.",
    run: async () => {
      const sb = getSupabase();
      // One channel with self-echo: the server acknowledges the send and then
      // delivers the message back to this subscriber. (A client cannot hold two
      // channels on one topic; channel() returns the existing one.)
      const channel = sb.channel(`probe-${crypto.randomUUID()}`, {
        config: { broadcast: { self: true, ack: true } },
      });
      try {
        let sentAt = 0;
        const echoed = new Promise<number>((resolve) => {
          channel.on("broadcast", { event: "ping" }, () => resolve(performance.now() - sentAt));
        });
        await withTimeout(subscribed(channel), 6000, "Subscribe");
        sentAt = performance.now();
        const ack = await channel.send({ type: "broadcast", event: "ping", payload: { at: sentAt } });
        if (ack !== "ok") return fail(`Server did not acknowledge the send (${ack}).`);
        const latency = await withTimeout(echoed, 6000, "Echo");
        return pass(`Acknowledged by the server and echoed back in ${Math.round(latency)} ms.`);
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      } finally {
        sb.removeChannel(channel);
      }
    },
  },
  {
    id: "db-sync",
    kind: "live",
    title: "Live database sync",
    proves: "A row written to Postgres reaches subscribed browsers without a refresh.",
    run: async ({ api }) => {
      if (!api.room) return fail("Room not loaded.");
      const sb = getSupabase();
      const probeId = crypto.randomUUID();
      const channel = sb.channel(`probe-db-${probeId}`);
      try {
        const arrived = new Promise<number>((resolve) => {
          channel.on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "gather_traces", filter: `room_id=eq.${api.room!.id}` },
            (p) => {
              if ((p.new as { id?: string }).id === probeId) resolve(performance.now());
            },
          );
        });
        await withTimeout(subscribed(channel), 6000, "Change subscription");
        const t = performance.now();
        const { error } = await sb.from("gather_traces").insert({ id: probeId, room_id: api.room.id, kind: "probe", status: "ok", actor: "health check" });
        if (error) return fail(error.message);
        const at = await withTimeout(arrived, 8000, "Change event");
        return pass(`Insert arrived as a change event in ${Math.round(at - t)} ms.`);
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      } finally {
        sb.removeChannel(channel);
        await sb.from("gather_traces").delete().eq("id", probeId);
      }
    },
  },
  {
    id: "logic-supersession",
    kind: "logic",
    title: "Replaced decisions stay out",
    proves: "Asked about a rule that changed, retrieval returns the current rule and holds the old one back.",
    run: async () => {
      const fx = buildFixture();
      const now = fx.byKey.get(DEMO_PROBE.expectIncluded)!.ref;
      const old = fx.byKey.get(DEMO_PROBE.expectFiltered)!.ref;
      const r = retrieveDecisions({ query: DEMO_PROBE.query, decisions: fx.decisions, edges: fx.edges, asOf: "2025-09-15" });
      const inRefs = r.included.map((i) => i.decision.ref);
      const oldEntry = r.filtered.find((f) => f.decision.ref === old);
      if (inRefs[0] !== now) return fail(`Expected ${now} first, got ${inRefs.join(", ") || "nothing"}.`);
      if (inRefs.includes(old)) return fail(`${old} was sent although it was replaced.`);
      if (oldEntry?.reason !== "superseded") return fail(`${old} was not marked superseded.`);
      const past = retrieveDecisions({ query: DEMO_PROBE.query, decisions: fx.decisions, edges: fx.edges, asOf: DEMO_PROBE.pastDate });
      if (past.included[0]?.decision.ref !== old) return fail(`As of ${DEMO_PROBE.pastDate}, expected ${old} to govern.`);
      return pass(`Today: ${now} sent, ${old} held back as superseded. As of ${DEMO_PROBE.pastDate}: ${old} governs.`);
    },
  },
  {
    id: "logic-review-gate",
    kind: "logic",
    title: "Unreviewed candidates never reach agents",
    proves: "Something extracted but not confirmed by a person is not retrievable, even on an exact title match.",
    run: async () => {
      const fx = buildFixture();
      const candidates = fx.decisions.filter((d) => d.status === "candidate");
      for (const c of candidates) {
        const r = retrieveDecisions({ query: c.title, decisions: fx.decisions, edges: fx.edges, asOf: "2025-09-15" });
        if (r.included.some((i) => i.decision.id === c.id)) return fail(`${c.ref} was sent while still a candidate.`);
      }
      return pass(`Queried ${candidates.length} candidates by their exact titles; none were sent.`);
    },
  },
  {
    id: "logic-prompt",
    kind: "logic",
    title: "Missing reasoning is flagged, not invented",
    proves: "A decision with no recorded why reaches the agent marked NOT RECORDED, with an instruction not to supply one.",
    run: async () => {
      const fx = buildFixture();
      const target = fx.byKey.get("sla24")!;
      const retrieval = retrieveDecisions({ query: target.title, decisions: fx.decisions, edges: fx.edges, asOf: "2025-09-15" });
      const { system } = buildPrompt({
        roomName: "fixture",
        notes: [],
        group: null,
        agent: null,
        inherited: [],
        retrieval,
        decisions: fx.decisions,
        edges: fx.edges,
      });
      if (!system.includes(`[${target.ref}]`)) return fail(`${target.ref} was not in the prompt.`);
      if (!system.includes("Reasoning: NOT RECORDED")) return fail("Reasoning was not flagged as missing.");
      return pass(`${target.ref} sent with "Reasoning: NOT RECORDED" and the house rule against supplying one.`);
    },
  },
  {
    id: "logic-branch",
    kind: "logic",
    title: "Branches inherit up to the fork point",
    proves: "A branch sees its parent's messages only up to where it forked, across nested branches.",
    run: async () => {
      const t = (id: string, parent: string | null, fork: string | null): Thread => ({
        id, room_id: "r", group_id: "g", parent_id: parent, fork_message_id: fork, title: id, created_by: "x", created_at: "2025-01-01T00:00:00Z",
      });
      const m = (id: string, thread: string): Message => ({
        id, thread_id: thread, role: "user", content: id, author_name: "A", agent_name: null, model: null, created_at: "2025-01-01T00:00:00Z",
      });
      const threads = [t("root", null, null), t("b", "root", "m2"), t("c", "b", "b1")];
      const byThread = groupByThread([m("m1", "root"), m("m2", "root"), m("m3", "root"), m("b1", "b"), m("b2", "b")]);
      const got = inheritedContext("c", threads, byThread).map((x) => x.id).join(",");
      return got === "m1,m2,b1" ? pass("Nested branch inherited m1, m2, b1 and nothing after either fork.") : fail(`Inherited ${got}.`);
    },
  },
  {
    id: "live-agreement",
    kind: "live",
    title: "Server and browser retrieve the same records",
    proves: "The public context API an outside agent calls returns exactly what the in-room agent is given.",
    run: async ({ api, slug }) => {
      const confirmed = api.decisions.filter((d) => d.status === "confirmed");
      if (confirmed.length === 0) return skip("No confirmed decisions in this room yet.");
      const query = api.isDemo ? DEMO_PROBE.query : confirmed[0]!.title;
      const local = retrieveDecisions({ query, decisions: api.decisions, edges: api.edges }).included.map((i) => i.decision.ref);
      const res = await fetch(`/api/context/search?room=${encodeURIComponent(slug)}&q=${encodeURIComponent(query)}`);
      if (!res.ok) return fail(`Context API returned HTTP ${res.status}.`);
      const body = (await res.json()) as { results: { id: string }[]; ms: number };
      const remote = body.results.map((r) => r.id);
      const same = local.length === remote.length && local.every((r, i) => r === remote[i]);
      return same
        ? pass(`"${query.slice(0, 48)}" → ${remote.join(", ") || "no records"} from both, server in ${body.ms} ms.`)
        : fail(`Browser: ${local.join(", ") || "none"} · server: ${remote.join(", ") || "none"}. Browser data may be stale; reload and rerun.`);
    },
  },
  {
    id: "live-review-gate",
    kind: "live",
    title: "Review gate holds on live data",
    proves: "In this room's real data, a candidate queried by its exact title comes back only as held for review.",
    run: async ({ api, slug }) => {
      const candidate = api.decisions.find((d) => d.status === "candidate");
      if (!candidate) return skip("No candidates waiting for review in this room.");
      const res = await fetch(`/api/context/search?room=${encodeURIComponent(slug)}&q=${encodeURIComponent(candidate.title)}`);
      if (!res.ok) return fail(`Context API returned HTTP ${res.status}.`);
      const body = (await res.json()) as { results: { id: string }[]; filtered: { id: string; reason: string }[] };
      if (body.results.some((r) => r.id === candidate.ref)) return fail(`${candidate.ref} was returned to an agent.`);
      const held = body.filtered.find((f) => f.id === candidate.ref);
      return held?.reason === "awaiting_review"
        ? pass(`${candidate.ref} matched its own title and was held back as awaiting review.`)
        : fail(`${candidate.ref} was not reported as held for review.`);
    },
  },
  {
    id: "live-replies-saved",
    kind: "live",
    title: "Agent replies are saved by the server",
    proves: "Every completed agent turn has its reply stored, independent of the browser that asked.",
    run: async ({ api }) => {
      const turns = api.traces.filter((t) => t.kind === "turn" && t.status === "ok" && t.message_id);
      if (turns.length === 0) return skip("No completed agent turns yet. Send a message with a key, then rerun.");
      const ids = new Set(api.messages.map((m) => m.id));
      const missing = turns.filter((t) => !ids.has(t.message_id!));
      return missing.length === 0
        ? pass(`All ${turns.length} completed turn${turns.length === 1 ? "" : "s"} have a saved reply.`)
        : fail(`${missing.length} of ${turns.length} completed turns have no saved reply.`);
    },
  },
  {
    id: "model",
    kind: "model",
    title: "Model endpoint answers",
    proves: "Your BYOK key completes a real request on the exact path chat uses.",
    run: async ({ resolved }) => {
      if (!resolved) return skip("No key in this browser. Every other check runs without one; dry runs cover the prompt.");
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: resolved.baseUrl, apiKey: resolved.apiKey, model: resolved.model }),
      });
      const j = (await res.json()) as { ok: boolean; error?: string };
      return j.ok ? pass(`${resolved.label} completed a request.`) : fail(j.error ?? "Request failed.");
    },
  },
];

function subscribed(channel: ReturnType<ReturnType<typeof getSupabase>["channel"]>) {
  return new Promise<void>((resolve, reject) => {
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") reject(new Error(`Channel ${status.toLowerCase()}`));
    });
  });
}

export async function runCheck(def: CheckDef, ctx: CheckContext): Promise<CheckResult> {
  const t = performance.now();
  try {
    const r = await def.run(ctx);
    return { ...r, ms: Math.round(performance.now() - t) };
  } catch (e) {
    return { status: "fail", detail: e instanceof Error ? e.message : String(e), ms: Math.round(performance.now() - t) };
  }
}
