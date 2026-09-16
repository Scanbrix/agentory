/**
 * Shared between the BYOK routes and the client.
 *
 * Chat responses are a raw text stream so tokens render as they land. A
 * provider failure can happen after headers are flushed, so errors arrive as a
 * sentinel-prefixed tail rather than an HTTP status.
 */
export const ERR_SENTINEL = "\u241EAGENTORY_ERR\u241E";

export interface ByokWireKey {
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** What the server needs to save the reply and the trace itself. */
export interface ChatPersist {
  roomId: string;
  threadId: string;
  groupId: string | null;
  /** Client-generated so the streaming bubble can be matched to the saved row. */
  messageId: string;
  traceId: string;
  actor: string;
  agentName: string;
  query: string;
  retrieval: unknown;
  sections: unknown;
  systemChars: number;
  approxTokens: number;
  inheritedCount: number;
}

export interface ChatRequest {
  key: ByokWireKey;
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  agentName?: string;
  persist?: ChatPersist;
}

export interface ExtractRequest {
  key: ByokWireKey;
  text: string;
  sourceLabel: string;
  existing: { ref: string; title: string }[];
}

/** Start a bot run. The key travels the same way a chat turn's does. */
export interface BotRunRequest {
  botId: string;
  task: string;
  actor: string;
  key?: ByokWireKey | null;
}

/** Decide on the guarded call a run stopped at, then let it carry on. */
export interface BotApproveRequest {
  runId: string;
  stepId: string;
  approve: boolean;
  by: string;
  key?: ByokWireKey | null;
}

export interface BotRunResponse {
  runId: string;
  status: string;
  output: string | null;
  error: string | null;
}
