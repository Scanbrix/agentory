import { describe, expect, it } from "vitest";
import { buildFixture } from "../decisions/fixture";
import { retrieveDecisions } from "../decisions/retrieval";
import { buildPrompt } from "../prompt";
import type { MemoryNote } from "../types";

const fx = buildFixture();
const note: MemoryNote = { id: "n1", room_id: "r", body: "Pinned fact", author_name: "A", created_at: "2025-01-01T00:00:00Z" };

const build = (query: string) =>
  buildPrompt({
    roomName: "Test room",
    notes: [note],
    group: null,
    agent: null,
    inherited: [],
    retrieval: retrieveDecisions({ query, decisions: fx.decisions, edges: fx.edges, asOf: "2025-09-15" }),
    decisions: fx.decisions,
    edges: fx.edges,
  });

describe("prompt assembly", () => {
  it("injects the governing decision with its ID and replacement history", () => {
    const { system } = build("What is our auto-approval limit for claims?");
    const now = fx.byKey.get("auto250")!;
    const old = fx.byKey.get("auto500")!;
    expect(system).toContain(`[${now.ref}]`);
    expect(system).toContain(`Replaces ${old.ref} (no longer in force)`);
    expect(system).not.toContain(`[${old.ref}]`);
  });

  it("marks missing reasoning instead of leaving room to invent one", () => {
    const { system } = build("medical claims first contact within 24 hours");
    expect(system).toContain("Reasoning: NOT RECORDED");
  });

  it("injects matching conversations from other tables", () => {
    const { system, sections } = buildPrompt({
      roomName: "Test room",
      notes: [note],
      group: null,
      agent: null,
      inherited: [],
      retrieval: retrieveDecisions({ query: "minimum premium", decisions: fx.decisions, edges: fx.edges, asOf: "2025-09-15" }),
      decisions: fx.decisions,
      edges: fx.edges,
      roomTalk: [
        {
          threadId: "t1",
          threadTitle: "Floor",
          groupId: "g1",
          groupName: "Pricing",
          score: 40,
          lastAt: "2025-01-01T00:00:00Z",
          lines: [{ who: "Lena", content: "Keep the €14 floor." }],
        },
      ],
    });
    expect(system).toContain("Pricing");
    expect(system).toContain("€14 floor");
    expect(sections.find((s) => s.key === "room-talk")?.origin).toBe("talk");
  });

  it("tells the agent to admit when the records have no answer", () => {
    const { system, sections } = build("office dog policy for the Lisbon team");
    expect(system).toContain("No confirmed decision matched");
    expect(sections.find((s) => s.key === "pinned")?.body).toContain("Pinned fact");
  });
});
