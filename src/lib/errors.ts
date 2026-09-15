export function describe(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as Error).message);
  return String(err);
}

/** Turn provider noise into something a human can actually act on. */
export function friendly(err: unknown): string {
  const raw = describe(err);
  const lower = raw.toLowerCase();
  if (lower.includes("401") || lower.includes("unauthorized") || lower.includes("invalid api key"))
    return "That key was rejected (401). Check it under BYOK, and that it still has credit.";
  if (lower.includes("402") || lower.includes("insufficient") || lower.includes("can only afford") || lower.includes("requires more credits"))
    return "The provider says this account is out of credit, or the reply was asked to be too long. Add your own key under BYOK, or retry.";
  if (lower.includes("404") || lower.includes("not found") || lower.includes("no endpoints found"))
    return "Model not found at that endpoint (404). Check the model id and the base URL.";
  if (lower.includes("429") || lower.includes("rate limit"))
    return "Rate limited by the provider (429). Wait a moment and retry.";
  if (lower.includes("fetch failed") || lower.includes("econnrefused") || lower.includes("enotfound"))
    return "Could not reach that base URL. Is the endpoint up and reachable from this machine?";
  if (lower.includes("timeout") || lower.includes("aborted"))
    return "The provider timed out before finishing.";
  return raw.slice(0, 220) || "The provider returned an unreadable error.";
}
