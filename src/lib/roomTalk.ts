import { scoreMatch } from "./decisions/search";
import type { AgentGroup, Message, Thread } from "./types";

export interface RoomTalkHit {
  threadId: string;
  threadTitle: string;
  groupId: string;
  groupName: string;
  score: number;
  lastAt: string;
  lines: { who: string; content: string }[];
}

const MAX_THREADS = 3;
const MAX_LINES = 6;
const MAX_CHARS = 420;

export function retrieveRoomTalk(opts: {
  query: string;
  messages: Message[];
  threads: Thread[];
  groups: AgentGroup[];
  excludeThreadId: string | null;
  viewerId: string;
  limit?: number;
}): RoomTalkHit[] {
  const { query, messages, threads, groups, excludeThreadId, viewerId, limit = MAX_THREADS } = opts;
  const visible = new Set(
    groups.filter((g) => g.acl === "team" || g.owner_key === viewerId).map((g) => g.id),
  );
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const byThread = new Map<string, Message[]>();
  for (const m of messages) {
    const list = byThread.get(m.thread_id) ?? [];
    list.push(m);
    byThread.set(m.thread_id, list);
  }

  const hits: RoomTalkHit[] = [];
  for (const t of threads) {
    if (!t.group_id || t.id === excludeThreadId || !visible.has(t.group_id)) continue;
    const msgs = (byThread.get(t.id) ?? []).filter((m) => m.role !== "system");
    if (msgs.length === 0) continue;
    const corpus = [`${groupName.get(t.group_id) ?? ""} ${t.title}`, ...msgs.map((m) => `${who(m)} ${m.content}`)].join("\n");
    const last = msgs[msgs.length - 1]!;
    const recency = Date.parse(last.created_at) || 0;
    const score = query.trim() ? scoreMatch(query, corpus) + (recency > 0 ? 0 : 0) : recency / 1e12;
    if (query.trim() && score < 8) continue;
    hits.push({
      threadId: t.id,
      threadTitle: t.title || "Untitled thread",
      groupId: t.group_id,
      groupName: groupName.get(t.group_id) ?? "Group",
      score,
      lastAt: last.created_at,
      lines: msgs.slice(-MAX_LINES).map((m) => ({
        who: who(m),
        content: clip(m.content, MAX_CHARS),
      })),
    });
  }

  hits.sort((a, b) => (query.trim() ? b.score - a.score : b.lastAt.localeCompare(a.lastAt)));
  return hits.slice(0, limit);
}

export function formatRoomTalkSection(hits: RoomTalkHit[]): string {
  if (hits.length === 0) {
    return "No other conversations in this room matched the question.";
  }
  const blocks = hits.map((h) => {
    const body = h.lines.map((l) => `${l.who}: ${l.content}`).join("\n");
    return `From ${h.groupName} · “${h.threadTitle}”:\n${body}`;
  });
  return [
    "Other conversations in this room. These are live threads at other tables — humans and agents. Quote the group name if you use them. Do not invent what another table said.",
    ...blocks,
  ].join("\n\n");
}

function who(m: Message) {
  if (m.role === "assistant") return m.agent_name ?? "Agent";
  return m.author_name || "Teammate";
}

function clip(s: string, n: number) {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length <= n ? t : `${t.slice(0, n - 1)}…`;
}
