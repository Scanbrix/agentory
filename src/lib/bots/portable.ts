/**
 * Bots are portable: one Markdown file with YAML-ish frontmatter and the
 * instructions as the body. Paste one in to get the bot; copy one out to hand
 * it to a teammate, a repo, or another room.
 *
 * The parser is deliberately small — a flat key/value block plus one list —
 * so an imported file never runs anything it was not asked to.
 */

import { ACCENT_KEYS } from "../palette";
import type { Accent } from "../types";
import { DEFAULT_TOOLS, TOOL_BY_ID } from "./catalog";
import { formatSchedule, parseSchedule } from "./schedule";
import type { Autonomy, BotDraft, ToolId } from "./types";

export function toMarkdown(bot: BotDraft): string {
  const lines = [
    "---",
    `name: ${bot.name}`,
    `avatar: ${bot.avatar}`,
    `accent: ${bot.accent}`,
    `blurb: ${bot.blurb}`,
    `autonomy: ${bot.autonomy}`,
    `max_steps: ${bot.max_steps}`,
    `tools: [${bot.tools.join(", ")}]`,
  ];
  if (bot.model) lines.push(`model: ${bot.model}`);
  if (bot.schedule) lines.push(`schedule: ${bot.schedule}`);
  if (bot.schedule_task) lines.push(`schedule_task: ${bot.schedule_task}`);
  lines.push("---", "", bot.instructions.trim(), "");
  return lines.join("\n");
}

export interface ParseResult {
  bot: BotDraft | null;
  /** Everything the file asked for that this build could not honour. */
  warnings: string[];
  error: string | null;
}

export function parseBotMarkdown(text: string): ParseResult {
  const warnings: string[] = [];
  const src = text.replace(/\r\n/g, "\n").trim();
  if (!src) return { bot: null, warnings, error: "Nothing to import." };

  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src);
  if (!match) {
    return {
      bot: null,
      warnings,
      error: "No frontmatter found. A bot file starts with a --- block holding at least a name.",
    };
  }

  const fields = readFields(match[1]!);
  const name = (fields.get("name") ?? "").trim();
  if (!name) return { bot: null, warnings, error: "The frontmatter has no name." };

  const accentRaw = (fields.get("accent") ?? "teal").trim() as Accent;
  const accent = ACCENT_KEYS.includes(accentRaw) ? accentRaw : "teal";
  if (accent !== accentRaw) warnings.push(`Unknown accent "${accentRaw}" — using teal.`);

  const autonomyRaw = (fields.get("autonomy") ?? "ask").trim();
  const autonomy: Autonomy = autonomyRaw === "auto" ? "auto" : "ask";
  if (autonomyRaw !== autonomy) warnings.push(`Unknown autonomy "${autonomyRaw}" — using ask.`);

  const tools: ToolId[] = [];
  const declared = readList(fields.get("tools"));
  for (const id of declared) {
    if (TOOL_BY_ID.has(id as ToolId)) tools.push(id as ToolId);
    else warnings.push(`This build has no tool called "${id}" — skipped.`);
  }

  const scheduleRaw = (fields.get("schedule") ?? "").trim();
  const parsedSchedule = parseSchedule(scheduleRaw);
  if (scheduleRaw && !parsedSchedule) warnings.push(`Could not read the schedule "${scheduleRaw}" — left unscheduled.`);

  const steps = Number(fields.get("max_steps"));

  return {
    bot: {
      name: name.slice(0, 40),
      avatar: (fields.get("avatar") ?? "🤖").trim().slice(0, 4) || "🤖",
      accent,
      blurb: (fields.get("blurb") ?? "").trim().slice(0, 140),
      instructions: match[2]!.trim(),
      model: (fields.get("model") ?? "").trim() || null,
      tools: tools.length ? tools : DEFAULT_TOOLS,
      autonomy,
      max_steps: Number.isFinite(steps) ? Math.min(16, Math.max(1, Math.round(steps))) : 8,
      group_id: null,
      schedule: parsedSchedule ? formatSchedule(parsedSchedule) : null,
      schedule_task: (fields.get("schedule_task") ?? "").trim() || null,
    },
    warnings,
    error: null,
  };
}

function readFields(block: string): Map<string, string> {
  const out = new Map<string, string>();
  let listKey: string | null = null;
  const listed: string[] = [];

  for (const raw of block.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim() || line.trim().startsWith("#")) continue;

    // A "- item" line continues the list opened by the previous key.
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey) {
      listed.push(item[1]!.trim());
      continue;
    }

    const kv = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    if (listKey) {
      out.set(listKey, listed.join(", "));
      listed.length = 0;
      listKey = null;
    }
    const [, key, value] = kv;
    if (!value!.trim()) {
      listKey = key!.toLowerCase();
      continue;
    }
    out.set(key!.toLowerCase(), unquote(value!.trim()));
  }
  if (listKey) out.set(listKey, listed.join(", "));
  return out;
}

function readList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((s) => unquote(s.trim()))
    .filter(Boolean);
}

function unquote(s: string) {
  const m = /^(['"])([\s\S]*)\1$/.exec(s);
  return m ? m[2]! : s;
}
