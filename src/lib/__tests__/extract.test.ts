import { describe, expect, it } from "vitest";
import { parseExtraction, parseModelJson, sanitizeExtraction } from "../decisions/extract";

describe("extraction parsing", () => {
  it("reads JSON wrapped in code fences and chatter", () => {
    const raw = 'Sure! Here you go:\n```json\n{"decisions":[{"title":"Ship on Friday"}]}\n```';
    expect(parseModelJson(raw)).toEqual({ decisions: [{ title: "Ship on Friday" }] });
  });

  it("throws a readable error when there is no JSON at all", () => {
    expect(() => parseModelJson("I could not find any decisions.")).toThrow(/did not return JSON/);
  });

  it("sanitises invalid fields instead of trusting the model", () => {
    const d = sanitizeExtraction({
      title: "  Move to annual billing  ",
      department: "astrology",
      decided_at: "last Tuesday",
      confidence: 180,
      inferred_fields: ["reasoning", "vibes"],
      related: [{ type: "Supersedes", ref: "DEC-0003" }, { type: "likes", ref: "x" }],
    });
    expect(d.title).toBe("Move to annual billing");
    expect(d.department).toBeNull();
    expect(d.decided_at).toBeNull();
    expect(d.confidence).toBe(100);
    expect(d.inferred_fields).toEqual(["reasoning"]);
    expect(d.related).toEqual([{ type: "supersedes", ref: "DEC-0003" }]);
    expect(d.reasoning).toBeNull();
  });

  it("drops entries that are not decisions", () => {
    const raw = JSON.stringify({ decisions: [{ title: "Real one" }, { title: null }, { is_decision: false, title: "Chatter" }] });
    expect(parseExtraction(raw).map((d) => d.title)).toEqual(["Real one"]);
  });
});
