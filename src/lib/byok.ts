"use client";

/**
 * BYOK — bring your own key.
 *
 * Two shapes, one wire format. Kira and "custom" both speak
 * OpenAI-compatible `/v1/chat/completions`, so a single resolved
 * { baseUrl, apiKey, model } triple covers both.
 *
 * The key lives in this browser's localStorage and is sent per-request to
 * /api/chat, which forwards it once to the provider. It is never persisted
 * server-side and never logged.
 */

import { LOCKED_KIRA_MODEL } from "./model";

const KEY = "agentory.byok.v1";

export type Provider = "kira" | "custom";

export interface ByokConfig {
  provider: Provider;
  kiraKey: string;
  kiraModel: string;
  customName: string;
  customBaseUrl: string;
  customKey: string;
  customModel: string;
}

export interface ResolvedKey {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Human label for the UI — e.g. "Kira · kira-3.5-flash". */
  label: string;
  providerLabel: string;
  /** True when the server will fill the key — the browser never saw it. */
  demo?: boolean;
}

export const EMPTY_BYOK: ByokConfig = {
  provider: "kira",
  kiraKey: "",
  kiraModel: LOCKED_KIRA_MODEL,
  customName: "",
  customBaseUrl: "",
  customKey: "",
  customModel: "",
};

export const KIRA_BASE = "https://kiraai.vn/api/v1";

/** A short curated list; the field stays free-text so any model id works. */
export const SUGGESTED_MODELS = [
  "kira-3.5-flash",
  "kira-3.5-pro",
  "kira-2.5-pro",
  "kira-2.5-flash",
  "kira-mini-1.0",
];

type Stored = Partial<ByokConfig> & {
  provider?: string;
  openrouterKey?: string;
  openrouterModel?: string;
};

function fromStored(raw: Stored): ByokConfig {
  if (raw.provider === "custom") {
    return {
      ...EMPTY_BYOK,
      provider: "custom",
      customName: raw.customName ?? "",
      customBaseUrl: raw.customBaseUrl ?? "",
      customKey: raw.customKey ?? "",
      customModel: raw.customModel ?? "",
    };
  }

  const legacyKey = (raw.openrouterKey ?? "").trim();
  if (legacyKey.startsWith("sk-or-")) {
    return {
      ...EMPTY_BYOK,
      provider: "custom",
      customName: raw.customName || "OpenRouter",
      customBaseUrl: raw.customBaseUrl || "https://openrouter.ai/api/v1",
      customKey: raw.customKey || legacyKey,
      customModel: raw.customModel || raw.openrouterModel || "openrouter/free",
    };
  }

  return {
    ...EMPTY_BYOK,
    kiraKey: (raw.kiraKey ?? legacyKey).trim(),
  };
}

export function loadByok(): ByokConfig {
  if (typeof window === "undefined") return EMPTY_BYOK;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return fromStored(JSON.parse(raw) as Stored);
  } catch {
    /* unreadable storage — treat as unconfigured */
  }
  return EMPTY_BYOK;
}

export function saveByok(cfg: ByokConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg));
  } catch {
    /* private mode — the key just won't survive a reload */
  }
}

export function clearByok() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}

export function demoLlmAvailable() {
  return process.env.NEXT_PUBLIC_DEMO_LLM === "1";
}

export function resolveKey(cfg: ByokConfig, modelOverride?: string): ResolvedKey | null {
  if (cfg.provider === "kira") {
    const model = LOCKED_KIRA_MODEL;
    if (cfg.kiraKey.trim()) {
      return {
        baseUrl: KIRA_BASE,
        apiKey: cfg.kiraKey.trim(),
        model,
        label: `Kira · ${model}`,
        providerLabel: "Kira",
      };
    }
    if (demoLlmAvailable()) {
      return {
        baseUrl: KIRA_BASE,
        apiKey: "",
        model,
        label: "Demo · Kira",
        providerLabel: "Demo",
        demo: true,
      };
    }
    return null;
  }
  if (!cfg.customBaseUrl.trim() || !cfg.customModel.trim()) return null;
  const model = modelOverride?.trim() || cfg.customModel.trim();
  const name = cfg.customName.trim() || hostOf(cfg.customBaseUrl);
  return {
    baseUrl: normalizeBase(cfg.customBaseUrl),
    apiKey: cfg.customKey.trim(),
    model,
    label: `${name} · ${model}`,
    providerLabel: name,
  };
}

/** Accepts `https://x.ai`, `https://x.ai/v1`, or a trailing slash — all land on `/v1`. */
export function normalizeBase(url: string) {
  let u = url.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  if (!/\/v\d+$/.test(u)) u = `${u}/v1`;
  return u;
}

export function hostOf(url: string) {
  try {
    return new URL(normalizeBase(url)).hostname.replace(/^www\./, "");
  } catch {
    return "Custom";
  }
}

/** Never render a full key. */
export function maskKey(k: string) {
  if (!k) return "";
  if (k.length <= 12) return `${k.slice(0, 3)}••••`;
  return `${k.slice(0, 6)}••••${k.slice(-4)}`;
}
