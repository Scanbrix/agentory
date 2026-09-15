import { extractDecisionsLocally } from "@/lib/decisions/localExtract";
import type { ExtractRequest } from "@/lib/wire";

export const runtime = "nodejs";

/**
 * Kept for callers that still POST. Extraction is on-device in the modal;
 * this route does the same work with no model and no key.
 */
export async function POST(req: Request) {
  let body: ExtractRequest;
  try {
    body = (await req.json()) as ExtractRequest;
  } catch {
    return Response.json({ ok: false, error: "Malformed request body." }, { status: 400 });
  }

  const { text, existing } = body;
  if (!text?.trim()) {
    return Response.json({ ok: false, error: "Paste some text, or drop a PDF / Word / Markdown file." });
  }

  const started = Date.now();
  const decisions = extractDecisionsLocally(text, existing ?? []);
  return Response.json({ ok: true, decisions, ms: Date.now() - started, model: "on-device" });
}
