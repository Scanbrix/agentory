/**
 * Routines, in words rather than cron. A bot's schedule is typed as
 * "every 30m" or "daily 09:00", because the people setting one up here are
 * describing a habit, not programming a daemon.
 *
 * Times are UTC. The sweep in /api/bots/cron is what actually fires; this
 * module only decides when the next firing is due.
 */

export type Schedule =
  | { kind: "every"; minutes: number }
  | { kind: "daily"; hour: number; minute: number };

/** A runaway loop costs real model credit, so intervals have a floor. */
export const MIN_INTERVAL_MINUTES = 5;

const EVERY = /^every\s+(\d{1,4})\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/i;
const DAILY = /^daily\s+(\d{1,2}):(\d{2})$/i;

export function parseSchedule(input: string | null | undefined): Schedule | null {
  const s = (input ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s === "hourly") return { kind: "every", minutes: 60 };
  if (s === "daily") return { kind: "daily", hour: 9, minute: 0 };

  const every = EVERY.exec(s);
  if (every) {
    const n = Number(every[1]);
    const hours = /^h/.test(every[2]!);
    const minutes = hours ? n * 60 : n;
    if (!Number.isFinite(minutes) || minutes < MIN_INTERVAL_MINUTES || minutes > 7 * 24 * 60) return null;
    return { kind: "every", minutes };
  }

  const daily = DAILY.exec(s);
  if (daily) {
    const hour = Number(daily[1]);
    const minute = Number(daily[2]);
    if (hour > 23 || minute > 59) return null;
    return { kind: "daily", hour, minute };
  }
  return null;
}

/** Canonical spelling, so what is stored reads back the way it fires. */
export function formatSchedule(s: Schedule): string {
  if (s.kind === "every") {
    return s.minutes % 60 === 0 ? `every ${s.minutes / 60}h` : `every ${s.minutes}m`;
  }
  return `daily ${pad(s.hour)}:${pad(s.minute)}`;
}

export function describeSchedule(input: string | null | undefined): string | null {
  const s = parseSchedule(input);
  if (!s) return null;
  if (s.kind === "every") {
    if (s.minutes % 60 === 0) {
      const h = s.minutes / 60;
      return h === 1 ? "every hour" : `every ${h} hours`;
    }
    return `every ${s.minutes} minutes`;
  }
  return `every day at ${pad(s.hour)}:${pad(s.minute)} UTC`;
}

/** The first firing strictly after `from`. */
export function nextRunAt(input: string | null | undefined, from: Date = new Date()): Date | null {
  const s = parseSchedule(input);
  if (!s) return null;
  if (s.kind === "every") return new Date(from.getTime() + s.minutes * 60_000);

  const next = new Date(from);
  next.setUTCSeconds(0, 0);
  next.setUTCHours(s.hour, s.minute);
  if (next.getTime() <= from.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/**
 * A missed window (the deployment was asleep, the sweep did not run) must not
 * queue up a backlog of firings, so catching up always lands in the future.
 */
export function advance(input: string | null | undefined, from: Date = new Date()): Date | null {
  const next = nextRunAt(input, from);
  if (!next) return null;
  return next.getTime() <= from.getTime() ? new Date(from.getTime() + 60_000) : next;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}
