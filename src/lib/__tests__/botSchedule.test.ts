import { describe, expect, it } from "vitest";
import { advance, describeSchedule, formatSchedule, nextRunAt, parseSchedule } from "../bots/schedule";

describe("routine parsing", () => {
  it("reads the spellings a person actually types", () => {
    expect(parseSchedule("every 30m")).toEqual({ kind: "every", minutes: 30 });
    expect(parseSchedule("every 2 hours")).toEqual({ kind: "every", minutes: 120 });
    expect(parseSchedule("hourly")).toEqual({ kind: "every", minutes: 60 });
    expect(parseSchedule("daily 09:00")).toEqual({ kind: "daily", hour: 9, minute: 0 });
  });

  it("refuses an interval short enough to bleed credit", () => {
    expect(parseSchedule("every 1m")).toBeNull();
    expect(parseSchedule("every 4m")).toBeNull();
    expect(parseSchedule("every 5m")).toEqual({ kind: "every", minutes: 5 });
  });

  it("refuses nonsense rather than guessing at it", () => {
    expect(parseSchedule("whenever")).toBeNull();
    expect(parseSchedule("daily 25:00")).toBeNull();
    expect(parseSchedule("* * * * *")).toBeNull();
    expect(parseSchedule("")).toBeNull();
  });

  it("stores what it fires: parse, format, parse again is stable", () => {
    for (const input of ["every 45m", "every 3 hours", "daily 07:05", "hourly"]) {
      const once = parseSchedule(input)!;
      expect(parseSchedule(formatSchedule(once))).toEqual(once);
    }
  });
});

describe("when the next firing is", () => {
  const from = new Date("2026-03-04T10:20:00Z");

  it("counts forward from now for an interval", () => {
    expect(nextRunAt("every 30m", from)?.toISOString()).toBe("2026-03-04T10:50:00.000Z");
  });

  it("takes today's slot when it is still ahead", () => {
    expect(nextRunAt("daily 14:00", from)?.toISOString()).toBe("2026-03-04T14:00:00.000Z");
  });

  it("rolls to tomorrow once today's slot has passed", () => {
    expect(nextRunAt("daily 09:00", from)?.toISOString()).toBe("2026-03-05T09:00:00.000Z");
  });

  it("never lands in the past, so a missed window cannot queue a backlog", () => {
    // A daily bot whose slot is this very minute: advancing must move forward.
    const atSlot = new Date("2026-03-04T09:00:00Z");
    expect(advance("daily 09:00", atSlot)!.getTime()).toBeGreaterThan(atSlot.getTime());
    expect(advance("every 15m", atSlot)!.getTime()).toBeGreaterThan(atSlot.getTime());
  });

  it("has no opinion about unscheduled bots", () => {
    expect(nextRunAt(null)).toBeNull();
    expect(advance("nonsense")).toBeNull();
    expect(describeSchedule(null)).toBeNull();
  });
});
