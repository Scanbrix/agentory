import { after } from "next/server";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";
import { ERR_SENTINEL, type ChatRequest } from "@/lib/wire";
import { describe, friendly, isExhausted } from "@/lib/errors";
import { serverSupabase } from "@/lib/supabase-server";
import { hostOfUrl } from "@/lib/traces";
import { resolveProviderChain, switchNote, type ProviderCandidate } from "@/lib/llmServer";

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
  const chain = resolveProviderChain(key);

  if (chain.length === 0) {
    return Response.json(
      { error: "No endpoint configured. Add a key under BYOK to start chatting." },
      { status: 400 },
    );
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: "No messages to send." }, { status: 400 });
  }

  const sb = persist ? serverSupabase() : null;

  if (sb && persist) {
    // Teammates see the turn as "running" in the inspector straight away, so
    // the trace is opened against the provider we are about to try. If that
    // one turns out to be dry, `after()` corrects the row to whoever served it.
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
      model: chain[0]!.model,
      provider_host: hostOfUrl(chain[0]!.baseUrl),
      query: persist.query,
      retrieval: persist.retrieval ?? {},
      sections: persist.sections ?? [],
      system_chars: persist.systemChars,
      approx_tokens: persist.approxTokens,
      inherited_count: persist.inheritedCount,
    });
    if (error) console.error("[chat] could not open trace: %s", error.message);
  }

  /**
   * Failover has to be decided before a single byte reaches the browser: once
   * the response has been flushed there is no taking it back. So each provider
   * is asked for its first chunk, and only a provider that produces one gets
   * to own the response.
   */
  interface Live {
    candidate: ProviderCandidate;
    result: ReturnType<typeof streamText>;
    iterator: AsyncIterator<string>;
    first: IteratorResult<string>;
    state: { error: unknown; firstTokenAt: number | null; startedAt: number };
  }

  let live: Live | null = null;
  let switched: string | null = null;
  let lastError: unknown = null;

  for (let i = 0; i < chain.length; i++) {
    const candidate = chain[i]!;
    const state = { error: null as unknown, firstTokenAt: null as number | null, startedAt: Date.now() };

    // `.chat()` pins the OpenAI-compatible /chat/completions path. The bare
    // provider callable targets the Responses API, which Kira and most
    // self-hosted endpoints do not implement.
    const provider = createOpenAI({
      baseURL: candidate.baseUrl,
      apiKey: candidate.apiKey,
      headers: { "HTTP-Referer": "https://agentory.local", "X-Title": "Agentory" },
    });

    const result = streamText({
      model: provider.chat(candidate.model),
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      maxOutputTokens: 1800,
      onChunk: ({ chunk }) => {
        if (state.firstTokenAt === null && chunk.type === "text-delta") state.firstTokenAt = Date.now();
      },
      onError: ({ error }) => {
        state.error = error;
        // Log the shape of the failure, never the credential.
        console.error("[byok] %s stream failed for agent=%s: %s", candidate.label, agentName ?? "-", describe(error));
      },
    });

    const iterator = result.textStream[Symbol.asyncIterator]();
    let first: IteratorResult<string>;
    try {
      first = await iterator.next();
    } catch (err) {
      state.error = state.error ?? err;
      first = { done: true, value: undefined };
    }

    // A provider that ended without a token, and said why, has not served us.
    const servedNothing = Boolean(first.done) && state.error !== null;
    if (servedNothing && i < chain.length - 1 && isExhausted(state.error)) {
      lastError = state.error;
      switched = switchNote(candidate, chain[i + 1]!, describe(state.error).slice(0, 80));
      // Let the abandoned stream finish on its own rather than leaving a
      // rejected promise nobody is holding.
      void Promise.resolve(result.consumeStream()).catch(() => {});
      continue;
    }

    live = { candidate, result, iterator, first, state };
    break;
  }

  if (!live) {
    return Response.json({ error: friendly(lastError) }, { status: 502 });
  }
  const { candidate, result, iterator, first, state } = live;
  if (switched) console.warn("[byok] %s", switched);

  if (sb && persist) {
    after(async () => {
      let text = "";
      try {
        // An independent branch of the stream: completes even if the
        // browser stopped reading its own branch.
        await result.consumeStream();
        text = (await result.text).trim();
      } catch (err) {
        state.error = state.error ?? err;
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
          model: candidate.model,
        });
        if (error) console.error("[chat] could not save reply: %s", error.message);
      }

      const { error } = await sb
        .from("gather_traces")
        .update({
          status: state.error && !text ? "error" : "ok",
          error: state.error ? friendly(state.error) : null,
          // Whoever actually served the turn is what the record should name.
          model: candidate.model,
          provider_host: hostOfUrl(candidate.baseUrl),
          ttft_ms: state.firstTokenAt ? state.firstTokenAt - state.startedAt : null,
          duration_ms: finishedAt - state.startedAt,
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
        if (!first.done && first.value) controller.enqueue(encoder.encode(first.value));
        for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
          controller.enqueue(encoder.encode(next.value));
        }
        if (state.error) controller.enqueue(encoder.encode(ERR_SENTINEL + friendly(state.error)));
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
      // So a caller (and the network tab) can see which router answered.
      "X-Agentory-Provider": candidate.label,
    },
  });
}
