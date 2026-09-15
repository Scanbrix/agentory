import { describe, expect, it } from "vitest";
import { extractDecisionsLocally } from "../decisions/localExtract";

const SAMPLE = `Claims weekly — 8 Sept 2025
Attendees: Ines (Head of Claims), Tomasz, Jonas

Ines: fraud on the €250 band has stayed flat since February, so we keep the €250 auto-approval limit. No change.

Tomasz: the routing model is now handling 81% of claims. Agreed we'll add a second queue for claims in Spanish from 1 October, because response times for Spanish-speaking customers were twice the average.

Jonas floated sponsoring a travel podcast. Nobody decided anything, we'll revisit next month.`;

describe("on-device extraction", () => {
  it("pulls explicit decisions and skips discussion that never landed", () => {
    const ds = extractDecisionsLocally(SAMPLE);
    expect(ds.map((d) => d.title).join(" | ")).toMatch(/250/i);
    expect(ds.some((d) => /spanish/i.test(d.title ?? ""))).toBe(true);
    expect(ds.some((d) => /podcast/i.test(d.title ?? ""))).toBe(false);
    expect(ds.every((d) => d.extraction_note.includes("on this device"))).toBe(true);
  });

  it("returns nothing when the text is only a suggestion", () => {
    expect(
      extractDecisionsLocally("someone should really look at 24/7 chat, customers abroad are in different time zones"),
    ).toHaveLength(0);
  });
});
