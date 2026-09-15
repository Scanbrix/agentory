import { describe, expect, it } from "vitest";
import { buildThreadTree, groupByThread, inheritedContext } from "../threads";
import type { Message, Thread } from "../types";

const t = (id: string, parent: string | null, fork: string | null, at: string): Thread => ({
  id, room_id: "r", group_id: "g", parent_id: parent, fork_message_id: fork, title: id, created_by: "x", created_at: at,
});
const m = (id: string, thread: string, content: string, at: string): Message => ({
  id, thread_id: thread, role: "user", content, author_name: "A", agent_name: null, model: null, created_at: at,
});

const threads = [
  t("root", null, null, "2025-01-01T00:00:00Z"),
  t("branch", "root", "m2", "2025-01-02T00:00:00Z"),
  t("deep", "branch", "b1", "2025-01-03T00:00:00Z"),
];
const messages = [
  m("m1", "root", "one", "2025-01-01T00:01:00Z"),
  m("m2", "root", "two", "2025-01-01T00:02:00Z"),
  m("m3", "root", "three (after fork)", "2025-01-01T00:03:00Z"),
  m("b1", "branch", "branch one", "2025-01-02T00:01:00Z"),
  m("b2", "branch", "branch two (after deep fork)", "2025-01-02T00:02:00Z"),
];
const byThread = groupByThread(messages);

describe("branch inheritance", () => {
  it("inherits the parent transcript only up to the fork point", () => {
    expect(inheritedContext("branch", threads, byThread).map((x) => x.id)).toEqual(["m1", "m2"]);
  });

  it("walks the whole ancestor chain for a nested branch", () => {
    expect(inheritedContext("deep", threads, byThread).map((x) => x.id)).toEqual(["m1", "m2", "b1"]);
  });

  it("gives a root thread nothing to inherit", () => {
    expect(inheritedContext("root", threads, byThread)).toEqual([]);
  });

  it("builds a tree with depths and message counts", () => {
    const [root] = buildThreadTree(threads, byThread, "g");
    expect(root?.messageCount).toBe(3);
    expect(root?.children[0]?.id).toBe("branch");
    expect(root?.children[0]?.children[0]?.depth).toBe(2);
  });
});
