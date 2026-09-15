import { describe, expect, it } from "vitest";
import { buildFixture } from "../decisions/fixture";
import { retrieveDecisions } from "../decisions/retrieval";
import { asOfQuery } from "../decisions/temporal";
import { DEMO_PROBE } from "../demo";

const fx = buildFixture();
const ref = (k: string) => fx.byKey.get(k)!.ref;
const run = (query: string, asOf = "2025-09-15") =>
  retrieveDecisions({ query, decisions: fx.decisions, edges: fx.edges, asOf });

describe("retrieval rules", () => {
  it("answers with the decision in force, not the one it replaced", () => {
    const r = run(DEMO_PROBE.query);
    expect(r.included[0]?.decision.ref).toBe(ref(DEMO_PROBE.expectIncluded));
    expect(r.included.map((i) => i.decision.ref)).not.toContain(ref(DEMO_PROBE.expectFiltered));

    const old = r.filtered.find((f) => f.decision.ref === ref(DEMO_PROBE.expectFiltered));
    expect(old?.reason).toBe("superseded");
    expect(old?.governedBy).toBe(ref(DEMO_PROBE.expectIncluded));
  });

  it("uses the older decision when asked about a date before it was replaced", () => {
    const r = run(DEMO_PROBE.query, DEMO_PROBE.pastDate);
    expect(r.included[0]?.decision.ref).toBe(ref(DEMO_PROBE.expectFiltered));
    const newer = r.filtered.find((f) => f.decision.ref === ref(DEMO_PROBE.expectIncluded));
    expect(newer?.reason).toBe("not_yet_decided");
  });

  it("never lets an unreviewed candidate reach the prompt", () => {
    const r = run("cancel for any reason add-on cover");
    expect(r.included.map((i) => i.decision.ref)).not.toContain(ref("cfar"));
    expect(r.filtered.find((f) => f.decision.ref === ref("cfar"))?.reason).toBe("awaiting_review");
  });

  it("swaps a replaced SLA for its successor", () => {
    const r = run("first contact SLA hours for claims");
    const refs = r.included.map((i) => i.decision.ref);
    expect(refs).toContain(ref("sla24"));
    expect(refs).not.toContain(ref("sla48"));
  });

  it("ignores unconfirmed AI-proposed edges when deciding what governs", () => {
    const r = run("corporate trip-day pricing");
    expect(r.included.map((i) => i.decision.ref)).toContain(ref("tripday"));
  });

  it("does not let filler words drag unrelated decisions into the prompt", () => {
    // Regression: stopwords like "a" and "the" used to match every record.
    const r = run("can the model deny a claim");
    expect(r.included.map((i) => i.decision.ref)).toEqual([ref("triage")]);
  });

  it("records which replaced decision the governing one stands in for", () => {
    const top = run(DEMO_PROBE.query).included[0];
    expect(top?.insteadOf).toContain(ref(DEMO_PROBE.expectFiltered));
  });

  it("finds a record by its own vocabulary", () => {
    expect(run("US market expansion").included[0]?.decision.ref).toBe(ref("usmarket"));
  });

  it.fails("known limit: lexical search misses synonyms (launching vs expansion)", () => {
    // Search is TF-IDF plus fuzzy keywords, no embeddings. Documented in the README.
    expect(run("are we launching in the US").included[0]?.decision.ref).toBe(ref("usmarket"));
  });

  it("returns nothing, rather than something loosely related, for an unknown topic", () => {
    expect(run("office dog policy for the Lisbon team").included).toHaveLength(0);
  });
});

describe("as-of view", () => {
  it("lists the rules that governed on a past date", () => {
    const refs = asOfQuery(fx.decisions, fx.edges, "2024-12-01").map((d) => d.ref);
    expect(refs).toEqual(expect.arrayContaining([ref("auto500"), ref("sla48"), ref("min9")]));
    expect(refs).not.toContain(ref("auto250"));
    expect(refs).not.toContain(ref("min14"));
  });

  it("lists only current rules today", () => {
    const refs = asOfQuery(fx.decisions, fx.edges, "2025-09-15").map((d) => d.ref);
    expect(refs).toEqual(expect.arrayContaining([ref("auto250"), ref("sla24"), ref("min14")]));
    expect(refs).not.toContain(ref("auto500"));
    expect(refs).not.toContain(ref("cfar"));
  });
});
