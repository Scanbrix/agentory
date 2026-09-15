import type { ByokWireKey } from "./wire";
import { LOCKED_KIRA_MODEL } from "./model";

export const KIRA_BASE = "https://kiraai.vn/api/v1";
export const DEMO_KIRA_MODEL = LOCKED_KIRA_MODEL;

function isKiraHost(url: string) {
  return /kiraai\.vn/i.test(url);
}

/**
 * Client keys win for the secret. The Kira model is locked so the demo
 * cannot switch onto an image/video/TTS id by accident.
 */
export function resolveProviderKey(client?: ByokWireKey | null): ByokWireKey | null {
  const apiKey = client?.apiKey?.trim() || process.env.DEMO_KIRA_KEY?.trim() || "";
  if (!apiKey) return null;
  const custom = Boolean(client?.baseUrl?.trim()) && !isKiraHost(client!.baseUrl);
  const baseUrl = custom ? client!.baseUrl.trim() : KIRA_BASE;
  const model = custom
    ? client?.model?.trim() || LOCKED_KIRA_MODEL
    : process.env.DEMO_KIRA_MODEL?.trim() || LOCKED_KIRA_MODEL;
  return { baseUrl, apiKey, model };
}
