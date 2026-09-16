import type { AgentGroup, AgentSpec, MemoryNote, Message } from "./types";
import type { Decision, DecisionEdge } from "./decisions/types";
import { EDGE_LABEL } from "./decisions/types";
import type { RetrievalResult } from "./decisions/retrieval";
import { formatRoomTalkSection, type RoomTalkHit } from "./roomTalk";

export interface PromptSection {
  key: string;
  label: string;
  body: string;
  /** Where it came from, shown in the context inspector. */
  origin: "room" | "group" | "agent" | "branch" | "decisions" | "talk";
  approxTokens: number;
}

export interface BuiltPrompt {
  system: string;
  sections: PromptSection[];
  /** Rough token estimate — good enough for a budget, not a billing figure. */
  approxTokens: number;
}

const tokensOf = (s: string) => Math.ceil(s.length / 4);

/**
 * Every agent turn is assembled the same way, and the result is shown to the
 * user verbatim in the context inspector and stored on the turn's trace.
 * Nothing is injected that a teammate cannot read back.
 */
export function buildPrompt(opts: {
  roomName: string;
  notes: MemoryNote[];
  group: AgentGroup | null;
  agent: AgentSpec | null;
  inherited: Message[];
  retrieval: RetrievalResult | null;
  decisions: Decision[];
  edges: DecisionEdge[];
  roomTalk?: RoomTalkHit[];
  teams?: AgentGroup[];
}): BuiltPrompt {
  const { roomName, notes, group, agent, inherited, retrieval, decisions, edges, roomTalk, teams } = opts;
  const sections: Omit<PromptSection, "approxTokens">[] = [];

  sections.push({
    key: "identity",
    label: "Agent identity",
    origin: "agent",
    body: agent
      ? [
          `You are ${agent.name}, ${lower(agent.role)} on the "${group?.name ?? "team"}" group at ${roomName}.`,
          agent.persona.trim(),
          "You are speaking inside a shared workspace. Other humans and agents can read this thread, so write for the room, not just the asker.",
        ]
          .filter(Boolean)
          .join("\n")
      : [
          `You are the office assistant at ${roomName}.`,
          "Anyone in the room can read this thread, so write for the team, not just the asker.",
          "You know pinned company notes and the decisions in force. You are not a specialist sitting at a table — if a named team of agents would do this better, say so plainly.",
        ].join("\n"),
  });

  if (notes.length) {
    sections.push({
      key: "pinned",
      label: "Pinned company notes",
      origin: "room",
      body: [
        "Pinned notes that apply to every answer in this workspace:",
        ...notes
          .slice()
          .reverse()
          .map((n, i) => `${i + 1}. ${n.body.trim()}`),
      ].join("\n"),
    });
  }

  if (!group && teams?.length) {
    sections.push({
      key: "teams",
      label: "Teams in the office",
      origin: "room",
      body: [
        "Specialist teams sitting in this office. Hand work to them when the question is theirs:",
        ...teams.map((t) => {
          const people = (t.agents ?? []).map((a) => `${a.name} (${a.role})`).join("; ");
          return `- ${t.name}${people ? `: ${people}` : ""}`;
        }),
      ].join("\n"),
    });
  }

  if (retrieval) {
    sections.push({
      key: "decisions",
      label: `Decision memory · ${retrieval.included.length} retrieved`,
      origin: "decisions",
      body: formatDecisionSection(retrieval, decisions, edges),
    });
  }

  if (group?.memory?.trim()) {
    sections.push({
      key: "group",
      label: `${group.name} memory`,
      origin: "group",
      body: `Memory specific to the "${group.name}" group:\n${group.memory.trim()}`,
    });
  }

  const others = group?.agents?.filter((a) => a.name !== agent?.name) ?? [];
  if (others.length) {
    sections.push({
      key: "roster",
      label: "Group roster",
      origin: "group",
      body: `Other agents in this group, for hand-offs:\n${others.map((a) => `- ${a.name} (${a.role})`).join("\n")}`,
    });
  }

  if (inherited.length) {
    sections.push({
      key: "inherited",
      label: "Inherited from parent thread",
      origin: "branch",
      body: [
        "This conversation was branched from another thread. Everything below happened before the branch point and is context you already have:",
        ...inherited.map((m) => `${who(m)}: ${m.content.trim()}`),
      ].join("\n"),
    });
  }

  if (roomTalk && roomTalk.length > 0) {
    sections.push({
      key: "room-talk",
      label: `Other conversations · ${roomTalk.length}`,
      origin: "talk",
      body: formatRoomTalkSection(roomTalk),
    });
  }

  sections.push({
    key: "style",
    label: "House rules",
    origin: "room",
    body: [
      "Be concrete and brief. Lead with the answer.",
      "When a recorded decision supports your answer, cite its ID, e.g. (DEC-0006).",
      "If a decision's reasoning is marked NOT RECORDED, say that the reasoning was not written down. Never supply a rationale yourself.",
      "If decision memory has no record that answers the question, say so plainly instead of guessing.",
      "If another table's conversation answers the question, say which group it came from. Do not invent what they said.",
    ].join("\n"),
  });

  const withTokens = sections.map((s) => ({ ...s, approxTokens: tokensOf(s.body) }));
  const system = withTokens.map((s) => s.body).join("\n\n---\n\n");
  return { system, sections: withTokens, approxTokens: tokensOf(system) };
}

function formatDecisionSection(retrieval: RetrievalResult, decisions: Decision[], edges: DecisionEdge[]): string {
  if (retrieval.included.length === 0) {
    return [
      `Decision memory was searched for "${retrieval.query}" as of ${retrieval.asOf}.`,
      "No confirmed decision matched. Tell the user the records do not cover this rather than guessing.",
    ].join("\n");
  }

  const byId = new Map(decisions.map((d) => [d.id, d]));
  const header = [
    `Confirmed decisions retrieved for this message (evaluated as of ${retrieval.asOf}).`,
    "Only human-confirmed records appear here. Decisions that were later replaced are shown only as history.",
  ].join("\n");

  const blocks = retrieval.included.map(({ decision: d }) => {
    const lines = [
      `[${d.ref}] ${d.title}`,
      `Status: ${d.status} · decided ${d.decided_at ?? "date not recorded"} · by ${d.decision_maker ?? "decision maker not recorded"} · ${d.department}`,
    ];
    if (d.problem) lines.push(`Problem: ${d.problem}`);
    lines.push(d.reasoning ? `Reasoning: ${d.reasoning}` : "Reasoning: NOT RECORDED. Do not supply one.");
    if (d.options_considered.length) lines.push(`Options considered: ${d.options_considered.join("; ")}`);
    if (d.inferred_fields.length) lines.push(`Inferred rather than stated: ${d.inferred_fields.join(", ")}`);

    const replaced = edges
      .filter((e) => e.confirmed && e.type === "supersedes" && e.from_id === d.id)
      .map((e) => byId.get(e.to_id))
      .filter((x): x is Decision => !!x);
    for (const old of replaced) {
      lines.push(`Replaces ${old.ref} (no longer in force): ${old.title}`);
    }

    const related = edges
      .filter((e) => e.confirmed && e.type !== "supersedes" && (e.from_id === d.id || e.to_id === d.id))
      .map((e) => {
        const other = byId.get(e.from_id === d.id ? e.to_id : e.from_id);
        if (!other) return null;
        const phrase = e.from_id === d.id ? EDGE_LABEL[e.type] : `${EDGE_LABEL[e.type]} (incoming)`;
        return `${phrase} ${other.ref}: ${other.title}`;
      })
      .filter(Boolean);
    if (related.length) lines.push(`Related: ${related.join(" | ")}`);
    return lines.join("\n");
  });

  return [header, ...blocks].join("\n\n");
}

function who(m: Message) {
  if (m.role === "assistant") return m.agent_name ?? "Agent";
  return m.author_name || "Teammate";
}

function lower(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
