import type { ByokWireKey } from "./wire";
import { LOCKED_KIRA_MODEL } from "./model";
import { isExhausted } from "./errors";

export const KIRA_BASE = "https://kiraai.vn/api/v1";
export const DEMO_KIRA_MODEL = LOCKED_KIRA_MODEL;

/** The fallback router. OpenAI-compatible, and it does tool calls. */
export const CODECRAFT_BASE = "https://codecraftapi.com/v1";
export const CODECRAFT_MODEL = "deepseek-v4-flash-0731";

function isKiraHost(url: string) {
  return /kiraai\.vn/i.test(url);
}

export interface ProviderCandidate extends ByokWireKey {
  /** Short name for traces, run rows and the "we switched" note. */
  label: string;
  /** True when this deployment's own key pays for the call, not the caller's. */
  server: boolean;
}

/**
 * Providers to try, in order.
 *
 * Kira's free tier runs dry, so a deployment can name a second router and have
 * runs survive it. The fallback only ever rescues *this deployment's own* key:
 * a visitor's key running out is their business, and quietly spending the
 * owner's credit to paper over it would be a surprise — and a bill.
 *
 * A caller who named their own endpoint gets exactly that endpoint. Their
 * prompts do not get rerouted to a service they did not choose.
 */
export function resolveProviderChain(client?: ByokWireKey | null): ProviderCandidate[] {
  const clientKey = client?.apiKey?.trim() ?? "";
  const customBase = client?.baseUrl?.trim() ?? "";

  if (customBase && !isKiraHost(customBase)) {
    const apiKey = clientKey || process.env.DEMO_KIRA_KEY?.trim() || "";
    if (!apiKey) return [];
    return [
      {
        baseUrl: customBase,
        apiKey,
        model: client?.model?.trim() || LOCKED_KIRA_MODEL,
        label: hostLabel(customBase),
        server: !clientKey,
      },
    ];
  }

  const chain: ProviderCandidate[] = [];
  const kiraKey = clientKey || process.env.DEMO_KIRA_KEY?.trim() || "";
  if (kiraKey) {
    chain.push({
      baseUrl: KIRA_BASE,
      apiKey: kiraKey,
      model: process.env.DEMO_KIRA_MODEL?.trim() || LOCKED_KIRA_MODEL,
      label: "Kira",
      server: !clientKey,
    });
  }

  const codecraft = process.env.CODECRAFT_KEY?.trim();
  if (codecraft && (chain.length === 0 || chain[0]!.server)) {
    chain.push({
      baseUrl: process.env.CODECRAFT_BASE?.trim() || CODECRAFT_BASE,
      apiKey: codecraft,
      model: process.env.CODECRAFT_MODEL?.trim() || CODECRAFT_MODEL,
      label: "CodeCraft",
      server: true,
    });
  }
  return chain;
}

/** The first provider that would be tried, or null if none is configured. */
export function resolveProviderKey(client?: ByokWireKey | null): ProviderCandidate | null {
  return resolveProviderChain(client)[0] ?? null;
}

/**
 * Applies a per-agent model override.
 *
 * Only to the provider it was written against: a model id is provider-specific,
 * so forcing "kira-3.5-pro" onto a fallback router just turns a credit failure
 * into a 404. A fallback runs its own default model instead.
 */
export function withModelOverride(chain: ProviderCandidate[], model: string | null): ProviderCandidate[] {
  if (!model?.trim()) return chain;
  return chain.map((c, i) => (i === 0 ? { ...c, model: model.trim() } : c));
}

export interface Attempt<T> {
  result: T;
  used: ProviderCandidate;
  /** Set when an earlier provider was given up on, for the record. */
  switchedFrom: { from: ProviderCandidate; why: string } | null;
}

/**
 * Runs `attempt` against each provider until one serves the request.
 *
 * Only an exhaustion-shaped failure moves to the next one. Anything else — a
 * rejected key, a bad model id, a bug — is thrown, because routing around it
 * would hide it.
 */
export async function withFailover<T>(
  chain: ProviderCandidate[],
  attempt: (candidate: ProviderCandidate) => Promise<T>,
): Promise<Attempt<T>> {
  if (chain.length === 0) throw new Error("No provider is configured.");
  let switchedFrom: Attempt<T>["switchedFrom"] = null;

  for (let i = 0; i < chain.length; i++) {
    const candidate = chain[i]!;
    try {
      return { result: await attempt(candidate), used: candidate, switchedFrom };
    } catch (err) {
      const last = i === chain.length - 1;
      if (last || !isExhausted(err)) throw err;
      switchedFrom = { from: candidate, why: shortReason(err) };
      console.warn("[llm] %s would not serve this; trying %s", candidate.label, chain[i + 1]!.label);
    }
  }
  throw new Error("No provider is configured.");
}

/** "Kira was out of credit, so CodeCraft · deepseek-v4-flash-0731 took the run." */
export function switchNote(from: ProviderCandidate, to: ProviderCandidate, why: string) {
  return `${from.label} would not serve this request (${why}), so ${to.label} · ${to.model} took over.`;
}

function shortReason(err: unknown): string {
  const s = err instanceof Error ? err.message : String(err);
  return s.replace(/\s+/g, " ").trim().slice(0, 80) || "no reason given";
}

function hostLabel(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Custom";
  }
}
