"use client";

import { useState } from "react";
import type { AgentGroup } from "@/lib/types";
import { ACCENTS, ACCENT_KEYS, glowAt } from "@/lib/palette";
import { TOOLS, DEFAULT_TOOLS, SANDBOX_TOOLS } from "@/lib/bots/catalog";
import { describeSchedule, formatSchedule, parseSchedule } from "@/lib/bots/schedule";
import { parseBotMarkdown, toMarkdown } from "@/lib/bots/portable";
import type { Bot, BotDraft, ToolId } from "@/lib/bots/types";
import { Field, Icon, Modal } from "./ui";

const BLANK: BotDraft = {
  name: "",
  avatar: "🤖",
  accent: "teal",
  blurb: "",
  instructions: "",
  model: null,
  tools: [...DEFAULT_TOOLS],
  autonomy: "ask",
  max_steps: 8,
  group_id: null,
  schedule: null,
  schedule_task: null,
};

export default function BotModal({
  open,
  existing,
  groups,
  httpEnabled,
  sandboxEnabled,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  existing: Bot | null;
  groups: AgentGroup[];
  httpEnabled: boolean;
  sandboxEnabled: boolean;
  onClose: () => void;
  onSave: (d: BotDraft) => void;
  onDelete?: () => void;
}) {
  const [d, setD] = useState<BotDraft>(() => (existing ? toDraft(existing) : BLANK));
  const [portable, setPortable] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const set = <K extends keyof BotDraft>(k: K, v: BotDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const toggleTool = (id: ToolId) =>
    setD((p) => ({ ...p, tools: p.tools.includes(id) ? p.tools.filter((t) => t !== id) : [...p.tools, id] }));

  const scheduleReading = describeSchedule(d.schedule);
  const scheduleBroken = Boolean(d.schedule?.trim()) && !scheduleReading;
  const valid = d.name.trim().length > 0 && !scheduleBroken;

  const commit = () => {
    if (!valid) return;
    const parsed = parseSchedule(d.schedule);
    onSave({
      ...d,
      name: d.name.trim().slice(0, 40),
      avatar: d.avatar.trim().slice(0, 4) || "🤖",
      blurb: d.blurb.trim().slice(0, 140),
      instructions: d.instructions.trim(),
      model: d.model?.trim() || null,
      schedule: parsed ? formatSchedule(parsed) : null,
      schedule_task: parsed ? d.schedule_task?.trim() || null : null,
    });
    onClose();
  };

  const importText = (text: string) => {
    const result = parseBotMarkdown(text);
    if (!result.bot) {
      setNotice(result.error);
      return;
    }
    setD({ ...result.bot, group_id: d.group_id });
    setNotice(
      result.warnings.length ? `Imported “${result.bot.name}”. ${result.warnings.join(" ")}` : `Imported “${result.bot.name}”.`,
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={640}
      title={existing ? `Edit ${existing.name}` : "New bot"}
      subtitle="A bot is given a task, not a conversation. It plans, uses tools, and stops for you on anything guarded."
      footer={
        <>
          {existing && onDelete && (
            <button
              className="btn btn-ghost mr-auto"
              style={{ color: "var(--red)" }}
              onClick={() => {
                onDelete();
                onClose();
              }}
            >
              <Icon.Trash size={13} />
              Delete bot
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={commit} disabled={!valid}>
            {existing ? "Save changes" : "Create bot"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {notice && (
          <div
            className="a-rise rounded-lg px-3 py-2 text-[11.5px] leading-snug"
            style={{ background: "var(--violet-dim)", border: "1px solid rgba(var(--accent-rgb),.25)", color: "var(--text-dim)" }}
          >
            {notice}
          </div>
        )}

        <div className="grid grid-cols-[58px_1fr_auto] gap-3">
          <Field label="Face">
            <input
              className="input text-center"
              style={{ fontSize: 18 }}
              value={d.avatar}
              onChange={(e) => set("avatar", e.target.value)}
              aria-label="Bot avatar emoji"
            />
          </Field>
          <Field label="Name">
            <input
              className="input"
              autoFocus
              placeholder="Night Watch"
              value={d.name}
              onChange={(e) => set("name", e.target.value)}
            />
          </Field>
          <Field label="Accent">
            <div className="flex h-[35px] items-center gap-1.5">
              {ACCENT_KEYS.map((a) => (
                <button
                  key={a}
                  onClick={() => set("accent", a)}
                  aria-label={ACCENTS[a].label}
                  className="h-6 w-6 rounded-full transition-transform"
                  style={{
                    background: `linear-gradient(180deg, ${ACCENTS[a].hi}, ${ACCENTS[a].base})`,
                    boxShadow: d.accent === a ? `0 0 0 2.5px ${glowAt(a, 0.45)}` : "none",
                    transform: d.accent === a ? "scale(1.1)" : "none",
                  }}
                />
              ))}
            </div>
          </Field>
        </div>

        <Field label="What this bot is for">
          <input
            className="input"
            placeholder="Reads the room each morning and files anything that looks like a decision."
            value={d.blurb}
            onChange={(e) => set("blurb", e.target.value)}
          />
        </Field>

        <Field label="Standing instructions" hint="Sent on every run, before the task.">
          <textarea
            className="textarea"
            rows={4}
            placeholder="Read the last day of conversation. File decision candidates for anything a person actually settled. Never invent a reason."
            value={d.instructions}
            onChange={(e) => set("instructions", e.target.value)}
          />
        </Field>

        {/* Tools */}
        <div>
          <div className="label mb-1.5">Tools</div>
          <div className="grid grid-cols-2 gap-1.5">
            {TOOLS.map((t) => {
              const on = d.tools.includes(t.id);
              const needsSandbox = SANDBOX_TOOLS.includes(t.id);
              const off = (t.id === "http_fetch" && !httpEnabled) || (needsSandbox && !sandboxEnabled);
              const offWhy = needsSandbox
                ? "This deployment has no bot computer. Set E2B_API_KEY and NEXT_PUBLIC_E2B_ENABLED=1 to allow it."
                : "Switched off on this deployment. Set NEXT_PUBLIC_BOT_HTTP_ENABLED=1 to allow it.";
              return (
                <button
                  key={t.id}
                  onClick={() => !off && toggleTool(t.id)}
                  disabled={off}
                  data-tip={off ? offWhy : t.blurb}
                  className="rounded-lg px-2.5 py-2 text-left transition-all disabled:opacity-45"
                  style={{
                    background: on ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.025)",
                    border: `1px solid ${on ? "rgba(var(--accent-rgb),.5)" : "var(--line)"}`,
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
                      {t.label}
                    </span>
                    {t.guarded && (
                      <span style={{ color: "var(--amber)" }} title="Stops the run for a person">
                        <Icon.Lock size={10.5} />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
                    {t.blurb}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Autonomy */}
        <div>
          <div className="label mb-1.5">Guarded tools</div>
          <div className="flex gap-2">
            {(
              [
                ["ask", "Ask me first", "The run stops and waits for your approval."],
                ["auto", "Run unattended", "Guarded calls go through. Still recorded step by step."],
              ] as const
            ).map(([v, title, body]) => (
              <button
                key={v}
                className="flex-1 rounded-lg px-3 py-2 text-left transition-all"
                style={{
                  background: d.autonomy === v ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.025)",
                  border: `1px solid ${d.autonomy === v ? "rgba(var(--accent-rgb),.5)" : "var(--line)"}`,
                }}
                onClick={() => set("autonomy", v)}
              >
                <div className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
                  {title}
                </div>
                <div className="mt-0.5 text-[10.5px] leading-snug" style={{ color: "var(--text-faint)" }}>
                  {body}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Attach to a group" hint="Optional. The bot inherits that group's memory and files its work there.">
            <select
              className="input"
              value={d.group_id ?? ""}
              onChange={(e) => set("group_id", e.target.value || null)}
            >
              <option value="">No group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Steps per run"
            hint="Rounds of tool calls before it has to answer. 1 means one round, then an answer."
          >
            <input
              className="input"
              type="number"
              min={1}
              max={16}
              value={d.max_steps}
              onChange={(e) => set("max_steps", Math.min(16, Math.max(1, Number(e.target.value) || 1)))}
            />
          </Field>
        </div>

        <Field label="Model override" hint="Optional. Leave blank to use whatever key the run resolves.">
          <input
            className="input"
            style={{ fontSize: 11.5 }}
            placeholder="e.g. kira-3.5-pro"
            value={d.model ?? ""}
            onChange={(e) => set("model", e.target.value)}
          />
        </Field>

        {/* Routine */}
        <div className="grid grid-cols-[150px_1fr] gap-3">
          <Field
            label="Routine"
            hint={
              scheduleBroken ? (
                <span style={{ color: "var(--amber)" }}>Try “every 30m”, “every 2h” or “daily 09:00”.</span>
              ) : (
                scheduleReading ?? "Blank for no schedule."
              )
            }
          >
            <input
              className="input"
              placeholder="daily 09:00"
              value={d.schedule ?? ""}
              onChange={(e) => set("schedule", e.target.value || null)}
            />
          </Field>
          <Field label="What it does on schedule">
            <input
              className="input"
              placeholder="Summarise what changed in the room yesterday."
              value={d.schedule_task ?? ""}
              onChange={(e) => set("schedule_task", e.target.value || null)}
            />
          </Field>
        </div>

        {/* Portable format */}
        <div className="rounded-xl p-3" style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line-soft)" }}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
                Portable bot
              </div>
              <p className="mt-0.5 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                One Markdown file. Hand it to a teammate, or paste one in.
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                className="btn btn-sm btn-ghost"
                onClick={async () => {
                  const text = toMarkdown(d);
                  try {
                    await navigator.clipboard.writeText(text);
                    setNotice("Copied this bot as Markdown.");
                  } catch {
                    setPortable(text);
                  }
                }}
              >
                <Icon.Copy size={12} />
                Copy
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setPortable(portable === null ? "" : null)}>
                <Icon.Upload size={12} />
                Paste
              </button>
            </div>
          </div>
          {portable !== null && (
            <div className="mt-2">
              <textarea
                className="textarea mono"
                rows={6}
                style={{ fontSize: 11 }}
                placeholder={"---\nname: Night Watch\ntools: [search_memory, read_room]\n---\nWhat it should do…"}
                value={portable}
                onChange={(e) => setPortable(e.target.value)}
              />
              <button className="btn btn-sm mt-2" disabled={!portable.trim()} onClick={() => importText(portable)}>
                Load into this form
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function toDraft(bot: Bot): BotDraft {
  return {
    name: bot.name,
    avatar: bot.avatar,
    accent: bot.accent,
    blurb: bot.blurb,
    instructions: bot.instructions,
    model: bot.model,
    tools: bot.tools ?? [],
    autonomy: bot.autonomy,
    max_steps: bot.max_steps,
    group_id: bot.group_id,
    schedule: bot.schedule,
    schedule_task: bot.schedule_task,
  };
}
