import { describe, expect, it } from "vitest";
import { formatRoomTalkSection, retrieveRoomTalk } from "../roomTalk";
import type { AgentGroup, Message, Thread } from "../types";

const groups: AgentGroup[] = [
  {
    id: "g-claims",
    room_id: "r",
    name: "Claims",
    blurb: "",
    accent: "violet",
    acl: "team",
    owner_key: "a",
    memory: "",
    x: 0,
    y: 0,
    agents: [],
    created_at: "2025-01-01T00:00:00Z",
  },
  {
    id: "g-pricing",
    room_id: "r",
    name: "Pricing",
    blurb: "",
    accent: "amber",
    acl: "team",
    owner_key: "a",
    memory: "",
    x: 0,
    y: 0,
    agents: [],
    created_at: "2025-01-01T00:00:00Z",
  },
];

const threads: Thread[] = [
  {
    id: "t-claims",
    room_id: "r",
    group_id: "g-claims",
    parent_id: null,
    fork_message_id: null,
    title: "Auto-approval",
    created_by: "Ines",
    created_at: "2025-01-01T00:00:00Z",
  },
  {
    id: "t-pricing",
    room_id: "r",
    group_id: "g-pricing",
    parent_id: null,
    fork_message_id: null,
    title: "Minimum premium",
    created_by: "Lena",
    created_at: "2025-01-02T00:00:00Z",
  },
];

const messages: Message[] = [
  {
    id: "m1",
    thread_id: "t-claims",
    role: "user",
    content: "Keep the auto-approval at 250 euros.",
    author_name: "Ines",
    agent_name: null,
    model: null,
    created_at: "2025-01-01T01:00:00Z",
  },
  {
    id: "m2",
    thread_id: "t-pricing",
    role: "user",
    content: "The floor should stay at fourteen euros per trip after the search pause.",
    author_name: "Lena",
    agent_name: null,
    model: null,
    created_at: "2025-01-02T01:00:00Z",
  },
  {
    id: "m3",
    thread_id: "t-pricing",
    role: "assistant",
    content: "Confirmed: the €14 minimum still holds.",
    author_name: "Actuary",
    agent_name: "Actuary",
    model: "demo",
    created_at: "2025-01-02T01:01:00Z",
  },
];

describe("room talk retrieval", () => {
  it("pulls matching messages from other groups and skips the current thread", () => {
    const hits = retrieveRoomTalk({
      query: "what is the minimum premium",
      messages,
      threads,
      groups,
      excludeThreadId: "t-claims",
      viewerId: "viewer",
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.groupName).toBe("Pricing");
    expect(hits[0]?.lines.some((l) => l.content.includes("fourteen"))).toBe(true);
    const body = formatRoomTalkSection(hits);
    expect(body).toContain("Pricing");
    expect(body).not.toContain("Keep the auto-approval");
  });

  it("hides private groups from other viewers", () => {
    const privateGroups: AgentGroup[] = [
      { ...groups[0]!, acl: "team" },
      { ...groups[1]!, acl: "private", owner_key: "owner-only" },
    ];
    const hits = retrieveRoomTalk({
      query: "minimum premium",
      messages,
      threads,
      groups: privateGroups,
      excludeThreadId: "t-claims",
      viewerId: "stranger",
    });
    expect(hits).toHaveLength(0);
  });
});
