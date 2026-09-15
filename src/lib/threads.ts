// Pure thread/branch logic, shared by the room hook, the unit tests and the
// inspector's self-checks so all three exercise the same code.

import type { Message, Thread, ThreadNode } from "./types";

export function groupByThread(messages: Message[]): Map<string, Message[]> {
  const map = new Map<string, Message[]>();
  for (const m of messages) {
    const arr = map.get(m.thread_id);
    if (arr) arr.push(m);
    else map.set(m.thread_id, [m]);
  }
  return map;
}

export function buildThreadTree(
  threads: Thread[],
  byThread: Map<string, Message[]>,
  groupId: string | null,
): ThreadNode[] {
  const scoped = threads.filter((t) => t.group_id === groupId);
  const nodes = new Map<string, ThreadNode>();
  for (const t of scoped) {
    nodes.set(t.id, { ...t, children: [], depth: 0, messageCount: (byThread.get(t.id) ?? []).length });
  }
  const roots: ThreadNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parent_id ? nodes.get(n.parent_id) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  }
  const byCreated = (a: ThreadNode, b: ThreadNode) => +new Date(a.created_at) - +new Date(b.created_at);
  const stamp = (n: ThreadNode, depth: number) => {
    n.depth = depth;
    n.children.sort(byCreated);
    n.children.forEach((c) => stamp(c, depth + 1));
  };
  roots.sort(byCreated);
  roots.forEach((r) => stamp(r, 0));
  return roots;
}

/**
 * What a branch inherits: each ancestor's transcript up to the message the
 * next thread down forked from. Walks the parent chain from the root.
 */
export function inheritedContext(
  threadId: string,
  threads: Thread[],
  byThread: Map<string, Message[]>,
): Message[] {
  const byId = new Map(threads.map((t) => [t.id, t]));
  const chain: { thread: Thread; until: string | null }[] = [];
  let cur = byId.get(threadId);
  let until: string | null = null;
  const guard = new Set<string>();
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id);
    chain.unshift({ thread: cur, until });
    until = cur.fork_message_id;
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  const out: Message[] = [];
  for (const link of chain) {
    if (link.thread.id === threadId) continue;
    const msgs = byThread.get(link.thread.id) ?? [];
    const idx = link.until ? msgs.findIndex((m) => m.id === link.until) : -1;
    out.push(...(idx >= 0 ? msgs.slice(0, idx + 1) : msgs));
  }
  return out;
}
