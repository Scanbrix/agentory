"use client";

import { useState } from "react";
import type { AgentGroup, AgentSpec, Accent } from "@/lib/types";
import { ACCENTS, ACCENT_KEYS, glowAt } from "@/lib/palette";
import { Field, Icon, Modal } from "./ui";

export interface GroupDraft {
  name: string;
  blurb: string;
  accent: Accent;
  acl: "team" | "private";
  memory: string;
  agents: AgentSpec[];
}

const BLANK: GroupDraft = {
  name: "",
  blurb: "",
  accent: "violet",
  acl: "team",
  memory: "",
  agents: [{ name: "", role: "", persona: "" }],
};

export default function GroupModal({
  open,
  onClose,
  existing,
  onSave,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  existing: AgentGroup | null;
  onSave: (d: GroupDraft) => void;
  onDelete?: () => void;
}) {
  // Mounted fresh per open (keyed by the caller), so props are the initial state.
  const [d, setD] = useState<GroupDraft>(() =>
    existing
      ? {
          name: existing.name,
          blurb: existing.blurb,
          accent: existing.accent,
          acl: existing.acl,
          memory: existing.memory,
          agents: existing.agents?.length ? existing.agents : [{ name: "", role: "", persona: "" }],
        }
      : BLANK,
  );

  const setAgent = (i: number, patch: Partial<AgentSpec>) =>
    setD((p) => ({ ...p, agents: p.agents.map((a, j) => (j === i ? { ...a, ...patch } : a)) }));

  const valid = d.name.trim().length > 0 && d.agents.some((a) => a.name.trim());

  const commit = () => {
    if (!valid) return;
    onSave({
      ...d,
      name: d.name.trim(),
      agents: d.agents
        .filter((a) => a.name.trim())
        .map((a) => ({
          name: a.name.trim(),
          role: a.role.trim() || "Teammate",
          persona: a.persona.trim() || "You are a sharp, concise collaborator.",
          model: a.model?.trim() || undefined,
        })),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={600}
      title={existing ? "Edit agent group" : "New agent group"}
      subtitle="A group is a named team of agents with its own memory, standing somewhere in the room."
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
              Delete group
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={commit} disabled={!valid}>
            {existing ? "Save changes" : "Place in room"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Group name">
            <input
              className="input"
              autoFocus
              placeholder="Growth"
              value={d.name}
              onChange={(e) => setD((p) => ({ ...p, name: e.target.value }))}
            />
          </Field>
          <Field label="Accent">
            <div className="flex h-[35px] items-center gap-1.5">
              {ACCENT_KEYS.map((a) => (
                <button
                  key={a}
                  onClick={() => setD((p) => ({ ...p, accent: a }))}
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

        <Field label="What this group is for">
          <input
            className="input"
            placeholder="Pipeline, positioning and outbound experiments."
            value={d.blurb}
            onChange={(e) => setD((p) => ({ ...p, blurb: e.target.value }))}
          />
        </Field>

        <Field
          label="Group memory"
          hint="Injected for this group only, on top of the room's company memory."
        >
          <textarea
            className="textarea"
            rows={3}
            placeholder="Current campaign, target segment, what was already tried…"
            value={d.memory}
            onChange={(e) => setD((p) => ({ ...p, memory: e.target.value }))}
          />
        </Field>

        <div>
          <div className="label mb-1.5">Access</div>
          <div className="flex gap-2">
            {(["team", "private"] as const).map((v) => (
              <button
                key={v}
                className="flex-1 rounded-lg px-3 py-2 text-left transition-all"
                style={{
                  background: d.acl === v ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.025)",
                  border: `1px solid ${d.acl === v ? "rgba(var(--accent-rgb),.5)" : "var(--line)"}`,
                }}
                onClick={() => setD((p) => ({ ...p, acl: v }))}
              >
                <div className="flex items-center gap-1.5">
                  {v === "private" && <Icon.Lock size={11} />}
                  <span className="text-[12px] font-medium" style={{ color: "var(--text)" }}>
                    {v === "team" ? "Team" : "Private"}
                  </span>
                </div>
                <div className="mt-0.5 text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                  {v === "team" ? "Everyone in the room" : "Marked owner-only"}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="label">Agents</span>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => setD((p) => ({ ...p, agents: [...p.agents, { name: "", role: "", persona: "" }] }))}
            >
              <Icon.Plus size={12} />
              Add agent
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {d.agents.map((a, i) => (
              <div
                key={i}
                className="a-rise rounded-xl p-3"
                style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line-soft)" }}
              >
                <div className="flex gap-2">
                  <input
                    className="input"
                    style={{ flex: "0 0 34%" }}
                    placeholder="Scout"
                    value={a.name}
                    onChange={(e) => setAgent(i, { name: e.target.value })}
                  />
                  <input
                    className="input"
                    placeholder="Market researcher"
                    value={a.role}
                    onChange={(e) => setAgent(i, { role: e.target.value })}
                  />
                  {d.agents.length > 1 && (
                    <button
                      className="btn btn-icon btn-ghost"
                      onClick={() => setD((p) => ({ ...p, agents: p.agents.filter((_, j) => j !== i) }))}
                      aria-label="Remove agent"
                    >
                      <Icon.Trash size={13} />
                    </button>
                  )}
                </div>
                <textarea
                  className="textarea mt-2"
                  rows={2}
                  placeholder="How this agent thinks and writes…"
                  value={a.persona}
                  onChange={(e) => setAgent(i, { persona: e.target.value })}
                />
                <input
                  className="input mt-2"
                  style={{ fontSize: 11.5 }}
                  placeholder="Model override (optional) — e.g. openai/gpt-4.1-mini"
                  value={a.model ?? ""}
                  onChange={(e) => setAgent(i, { model: e.target.value })}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
