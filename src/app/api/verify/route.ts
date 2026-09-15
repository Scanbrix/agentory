import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { friendly } from "@/lib/errors";
import { resolveProviderKey } from "@/lib/llmServer";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * "Test connection" for the BYOK panel. Runs the smallest possible real
 * completion against the exact path chat uses, so a green tick here means
 * chat will work -- not merely that /models happens to be implemented.
 *
 * Demo visitors send an empty key; the server fills DEMO_KIRA_KEY the same
 * way /api/chat does.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      baseUrl?: string;
      apiKey?: string;
      model?: string;
    };
    const providerKey = resolveProviderKey({
      baseUrl: body.baseUrl ?? "",
      apiKey: body.apiKey ?? "",
      model: body.model ?? "",
    });
    if (!providerKey) {
      return Response.json({ ok: false, error: "No endpoint configured. Add a key under BYOK, or enable the demo model." });
    }

    const provider = createOpenAI({
      baseURL: providerKey.baseUrl,
      apiKey: providerKey.apiKey,
      headers: { "HTTP-Referer": "https://agentory.local", "X-Title": "Agentory" },
    });

    const res = await generateText({
      model: provider.chat(providerKey.model),
      prompt: "Reply with the single word: ok",
      maxOutputTokens: 8,
    });

    return Response.json({ ok: true, sample: res.text.trim().slice(0, 40) || "ok" });
  } catch (err) {
    return Response.json({ ok: false, error: friendly(err) });
  }
}
