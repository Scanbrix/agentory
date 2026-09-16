/** Core objects: Room, Agent Group, Thread/Branch, Company Memory, User. */

export type Accent = "violet" | "amber" | "teal" | "rose" | "green";

export interface Room {
  id: string;
  slug: string;
  name: string;
  created_at: string;
}

export interface MemoryNote {
  id: string;
  room_id: string;
  body: string;
  author_name: string;
  created_at: string;
}

/** One agent inside a group. Model is optional — falls back to the user's BYOK default. */
export interface AgentSpec {
  name: string;
  role: string;
  persona: string;
  model?: string;
}

export interface AgentGroup {
  id: string;
  room_id: string;
  name: string;
  blurb: string;
  accent: Accent;
  acl: "team" | "private";
  owner_key: string;
  memory: string;
  x: number;
  y: number;
  agents: AgentSpec[];
  created_at: string;
}

export interface Thread {
  id: string;
  room_id: string;
  group_id: string | null;
  parent_id: string | null;
  fork_message_id: string | null;
  title: string;
  created_by: string;
  created_at: string;
}

export interface Message {
  id: string;
  thread_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  author_name: string;
  agent_name: string | null;
  model: string | null;
  created_at: string;
}

import type { Look } from "./look";

/** Live state broadcast over Supabase Realtime — never persisted. */
export interface Peer {
  id: string;
  name: string;
  accent: Accent;
  look?: Look;
  x: number;
  y: number;
  /** Which thread they're reading right now — this is the "see your teammate's agent thread" signal. */
  activeThreadId: string | null;
  activeThreadTitle: string | null;
  activeGroupName: string | null;
  typing: boolean;
  at: number;
}

export interface ThreadNode extends Thread {
  children: ThreadNode[];
  depth: number;
  messageCount: number;
}
