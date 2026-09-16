import { afterEach, describe, expect, it } from "vitest";
import { resolveProviderChain, withFailover, withModelOverride } from "../llmServer";
import { isExhausted } from "../errors";

const ENV_KEYS = ["DEMO_KIRA_KEY", "DEMO_KIRA_MODEL", "CODECRAFT_KEY", "CODECRAFT_MODEL"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function env(values: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  for (const k of ENV_KEYS) delete process.env[k];
  for (const [k, v] of Object.entries(values)) process.env[k] = v;
}

describe("which providers a request may use", () => {
  it("falls back from this deployment's own key to the second router", () => {
    env({ DEMO_KIRA_KEY: "kira-secret", CODECRAFT_KEY: "cc-secret" });
    expect(resolveProviderChain(null).map((c) => c.label)).toEqual(["Kira", "CodeCraft"]);
  });

  it("never spends the deployment's credit to rescue a visitor's own key", () => {
    env({ DEMO_KIRA_KEY: "kira-secret", CODECRAFT_KEY: "cc-secret" });
    const chain = resolveProviderChain({ baseUrl: "https://kiraai.vn/api/v1", apiKey: "their-own-key", model: "" });
    expect(chain.map((c) => c.label)).toEqual(["Kira"]);
    expect(chain[0]!.apiKey).toBe("their-own-key");
    expect(chain[0]!.server).toBe(false);
  });

  it("never reroutes a caller's own endpoint somewhere they did not choose", () => {
    env({ DEMO_KIRA_KEY: "kira-secret", CODECRAFT_KEY: "cc-secret" });
    const chain = resolveProviderChain({
      baseUrl: "https://my-llm.example.com/v1",
      apiKey: "mine",
      model: "local-7b",
    });
    expect(chain).toHaveLength(1);
    expect(chain[0]!.baseUrl).toBe("https://my-llm.example.com/v1");
    expect(chain[0]!.model).toBe("local-7b");
  });

  it("runs on the fallback alone when there is no Kira key at all", () => {
    env({ CODECRAFT_KEY: "cc-secret" });
    expect(resolveProviderChain(null).map((c) => c.label)).toEqual(["CodeCraft"]);
  });

  it("has nothing to offer when nothing is configured", () => {
    env({});
    expect(resolveProviderChain(null)).toEqual([]);
  });

  it("applies a bot's model override to the provider it was written for, not the fallback", () => {
    env({ DEMO_KIRA_KEY: "kira-secret", CODECRAFT_KEY: "cc-secret", CODECRAFT_MODEL: "cc-default" });
    const chain = withModelOverride(resolveProviderChain(null), "kira-3.5-pro");
    expect(chain.map((c) => c.model)).toEqual(["kira-3.5-pro", "cc-default"]);
  });
});

describe("what counts as worth retrying elsewhere", () => {
  it("moves on when a provider is dry, throttled or unwell", () => {
    for (const message of [
      "402 insufficient credit",
      "This model is exclusively reserved for Pro members (wallet balance > 0 VND)",
      "429 rate limit exceeded",
      "503 service unavailable",
    ]) {
      expect(isExhausted(new Error(message)), message).toBe(true);
    }
  });

  it("does not paper over a mistake in the configuration", () => {
    for (const message of ["401 unauthorized", "invalid api key", "404 model not found", "TypeError: x is not a function"]) {
      expect(isExhausted(new Error(message)), message).toBe(false);
    }
  });
});

describe("failing over", () => {
  const chain = () => {
    env({ DEMO_KIRA_KEY: "k", CODECRAFT_KEY: "c" });
    return resolveProviderChain(null);
  };

  it("uses the first provider that serves the request, and says who it gave up on", async () => {
    const tried: string[] = [];
    const out = await withFailover(chain(), async (c) => {
      tried.push(c.label);
      if (c.label === "Kira") throw new Error("402 insufficient credit");
      return "answered";
    });
    expect(tried).toEqual(["Kira", "CodeCraft"]);
    expect(out.result).toBe("answered");
    expect(out.used.label).toBe("CodeCraft");
    expect(out.switchedFrom?.from.label).toBe("Kira");
  });

  it("stops at a configuration error instead of hiding it behind a retry", async () => {
    const tried: string[] = [];
    await expect(
      withFailover(chain(), async (c) => {
        tried.push(c.label);
        throw new Error("401 unauthorized");
      }),
    ).rejects.toThrow("401");
    expect(tried).toEqual(["Kira"]);
  });

  it("reports the last failure when every provider is dry", async () => {
    await expect(
      withFailover(chain(), async () => {
        throw new Error("429 rate limit");
      }),
    ).rejects.toThrow("429");
  });
});
