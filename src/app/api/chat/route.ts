import { after } from "next/server";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";
import { ERR_SENTINEL, type ChatRequest } from "@/lib/wire";
import { describe, friendly } from "@/lib/errors";
import { serverSupabase } from "@/lib/supabase-server";
import { hostOfUrl } from "@/lib/traces";
import { resolveProviderKey } from "@/lib/llmServer";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * BYOK proxy. The caller's key arrives on the request, is handed to the
 * provider once, and is never written to disk, a log line, or a trace.
 *
 * The server, not the browser, saves the agent's reply and the turn's trace.
 * Generation keeps running if the tab closes mid-answer, and `after()` writes
 * the result once it completes, so a reply is never lost with the tab.
 */
export async function POST(req: Request) {
  let body: ChatRequest;
  try {
    body = (await req.json()) as ChatRequest;
  } catch {
    return Response.json({ error: "Malformed request body." }, { status: 400 });
  }

  const { key, system, messages, agentName, persist } = body;
  const providerKey = resolveProviderKey(key);

  if (!providerKey) {
    return Response.json(
      { error: "No endpoint configured. Add a key under BYOK to start chatting." },
      { status: 400 },
    );
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: "No messages to send." }, { status: 400 });
  }

  const sb = persist ? serverSupabase() : null;
  const startedAt = Date.now();
  let firstTokenAt: number | null = null;
  let streamError: unknown = null;

  if (sb && persist) {
    // Teammates see the turn as "running" in the inspector straight away.
    const { error } = await sb.from("gather_traces").insert({
      id: persist.traceId,
      room_id: persist.roomId,
      thread_id: persist.threadId,
      group_id: persist.groupId,
      message_id: persist.messageId,
      kind: "turn",
      status: "running",
      actor: persist.actor,
      agent_name: persist.agentName,
      model: providerKey.model,
      provider_host: hostOfUrl(providerKey.baseUrl),
      query: persist.query,
      retrieval: persist.retrieval ?? {},
      sections: persist.sections ?? [],
      system_chars: persist.systemChars,
      approx_tokens: persist.approxTokens,
      inherited_count: persist.inheritedCount,
    });
    if (error) console.error("[chat] could not open trace: %s", error.message);
  }

  // `.chat()` pins the OpenAI-compatible /chat/completions path. The bare
  // provider callable targets the Responses API, which Kira and most
  // self-hosted endpoints do not implement.
  const provider = createOpenAI({
    baseURL: providerKey.baseUrl,
    apiKey: providerKey.apiKey,
    headers: { "HTTP-Referer": "https://agentory.local", "X-Title": "Agentory" },
  });

  const result = streamText({
    model: provider.chat(providerKey.model),
    system,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    maxOutputTokens: 1800,
    onChunk: ({ chunk }) => {
      if (firstTokenAt === null && chunk.type === "text-delta") firstTokenAt = Date.now();
    },
    onError: ({ error }) => {
      streamError = error;
      // Log the shape of the failure, never the credential.
      console.error("[byok] stream failed for agent=%s: %s", agentName ?? "-", describe(error));
    },
  });

  if (sb && persist) {
    after(async () => {
      let text = "";
      try {
        // An independent branch of the stream: completes even if the
        // browser stopped reading its own branch.
        await result.consumeStream();
        text = (await result.text).trim();
      } catch (err) {
        streamError = streamError ?? err;
      }

      const finishedAt = Date.now();
      if (text) {
        const { error } = await sb.from("gather_messages").insert({
          id: persist.messageId,
          room_id: persist.roomId,
          thread_id: persist.threadId,
          role: "assistant",
          content: text,
          author_name: persist.agentName,
          agent_name: persist.agentName,
          model: providerKey.model,
        });
        if (error) console.error("[chat] could not save reply: %s", error.message);
      }

      const { error } = await sb
        .from("gather_traces")
        .update({
          status: streamError && !text ? "error" : "ok",
          error: streamError ? friendly(streamError) : null,
          ttft_ms: firstTokenAt ? firstTokenAt - startedAt : null,
          duration_ms: finishedAt - startedAt,
          output_chars: text.length,
          finished_at: new Date(finishedAt).toISOString(),
        })
        .eq("id", persist.traceId);
      if (error) console.error("[chat] could not close trace: %s", error.message);
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const delta of result.textStream) {
          controller.enqueue(encoder.encode(delta));
        }
        if (streamError) controller.enqueue(encoder.encode(ERR_SENTINEL + friendly(streamError)));
      } catch (err) {
        controller.enqueue(encoder.encode(ERR_SENTINEL + friendly(err)));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
