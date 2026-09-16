"use client";

import { useState } from "react";
import {
  EMPTY_BYOK,
  KIRA_BASE,
  clearByok,
  normalizeBase,
  resolveKey,
  saveByok,
  type ByokConfig,
  type Provider,
} from "@/lib/byok";
import { Field, Icon, Modal } from "./ui";
import { LOCKED_KIRA_MODEL } from "@/lib/model";

type TestState = { phase: "idle" | "running" | "ok" | "fail"; note?: string };

export default function ByokModal({
  open,
  onClose,
  config,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  config: ByokConfig;
  onChange: (c: ByokConfig) => void;
}) {
  // Mounted fresh per open by the caller, so props are the initial state.
  const [draft, setDraft] = useState<ByokConfig>(config);
  const [test, setTest] = useState<TestState>({ phase: "idle" });
  const [reveal, setReveal] = useState(false);

  const set = <K extends keyof ByokConfig>(k: K, v: ByokConfig[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setTest({ phase: "idle" });
  };

  const resolved = resolveKey(draft);

  const runTest = async () => {
    if (!resolved) return;
    setTest({ phase: "running" });
    try {
      const r = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: resolved.baseUrl,
          apiKey: resolved.apiKey,
          model: resolved.model,
        }),
      });
      const j = (await r.json()) as { ok: boolean; error?: string; sample?: string };
      setTest(
        j.ok
          ? { phase: "ok", note: `${resolved.model} answered` }
          : { phase: "fail", note: j.error ?? "Failed" },
      );
    } catch {
      setTest({ phase: "fail", note: "Could not reach the verify endpoint." });
    }
  };

  const commit = () => {
    saveByok(draft);
    onChange(draft);
    onClose();
  };

  const tab = (p: Provider, label: string, sub: string) => (
    <button
      key={p}
      onClick={() => set("provider", p)}
      className="flex-1 rounded-lg px-3 py-2.5 text-left transition-all"
      style={{
        background: draft.provider === p ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.025)",
        border: `1px solid ${draft.provider === p ? "rgba(var(--accent-rgb),.55)" : "var(--line)"}`,
      }}
    >
      <div
        className="text-[12.5px] font-medium"
        style={{ color: draft.provider === p ? "var(--text)" : "var(--text-dim)" }}
      >
        {label}
      </div>
      <div className="mt-0.5 text-[11px]" style={{ color: "var(--text-faint)" }}>
        {sub}
      </div>
    </button>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={560}
      title="Bring your own key"
      subtitle="Agentory never bills its own LLM spend. Your key stays in this browser."
      footer={
        <>
          <button
            className="btn btn-ghost mr-auto"
            onClick={() => {
              clearByok();
              setDraft(EMPTY_BYOK);
              onChange(EMPTY_BYOK);
              setTest({ phase: "idle" });
            }}
          >
            Clear key
          </button>
          <button className="btn" onClick={runTest} disabled={!resolved || test.phase === "running"}>
            {test.phase === "running" ? <span className="spinner" /> : <Icon.Wifi size={13} />}
            Test connection
          </button>
          <button className="btn btn-primary" onClick={commit} disabled={!resolved}>
            Save
          </button>
        </>
      }
    >
      <div className="flex gap-2">
        {tab("kira", "Kira AI", `OpenAI-compatible, ${LOCKED_KIRA_MODEL}`)}
        {tab("custom", "Custom endpoint", "Any OpenAI-compatible URL")}
      </div>

      <div className="mt-5 flex flex-col gap-4">
        {draft.provider === "kira" ? (
          <>
            <Field
              label="Kira API key"
              hint={
                <>
                  Create one at{" "}
                  <a
                    href="https://kiraai.vn/guide/"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "var(--violet-hi)" }}
                  >
                    kiraai.vn/guide
                  </a>
                  . Leave blank to use the server demo key. It is stored only in this browser&apos;s localStorage.
                </>
              }
            >
              <div className="relative">
                <input
                  className="input pr-9"
                  type={reveal ? "text" : "password"}
                  placeholder="kira_…"
                  autoComplete="off"
                  spellCheck={false}
                  value={draft.kiraKey}
                  onChange={(e) => set("kiraKey", e.target.value)}
                />
                <button
                  className="btn btn-icon btn-ghost absolute right-1 top-1"
                  style={{ height: 26, width: 26 }}
                  onClick={() => setReveal((r) => !r)}
                  aria-label={reveal ? "Hide key" : "Reveal key"}
                >
                  <Icon.Eye size={13} />
                </button>
              </div>
            </Field>

            <p className="rounded-lg px-3 py-2.5 text-[12px] leading-snug" style={{ background: "rgba(var(--ink-rgb),.04)", color: "var(--text-dim)" }}>
              Kira chat in this demo is locked to {LOCKED_KIRA_MODEL}. Pick a different Kira model (or another provider) under Custom endpoint. Extraction does not use this key.
            </p>

            <div className="mono px-0.5" style={{ color: "var(--text-faint)" }}>
              POST {KIRA_BASE}/chat/completions
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Label" hint="Shown in the model switcher.">
                <input
                  className="input"
                  placeholder="CodeCraft"
                  value={draft.customName}
                  onChange={(e) => set("customName", e.target.value)}
                />
              </Field>
              <Field label="Model id">
                <input
                  className="input"
                  spellCheck={false}
                  placeholder={LOCKED_KIRA_MODEL}
                  value={draft.customModel}
                  onChange={(e) => set("customModel", e.target.value)}
                />
              </Field>
            </div>

            <Field
              label="Base URL"
              hint={
                draft.customBaseUrl.trim()
                  ? `Requests go to ${normalizeBase(draft.customBaseUrl)}/chat/completions`
                  : "Anything that speaks OpenAI-compatible /v1/chat/completions. A missing /v1 is added for you."
              }
            >
              <input
                className="input"
                spellCheck={false}
                placeholder="https://api.codecraft.dev/v1"
                value={draft.customBaseUrl}
                onChange={(e) => set("customBaseUrl", e.target.value)}
              />
            </Field>

            <Field label="API key" hint="Leave blank for endpoints that do not require auth (e.g. a local Ollama or vLLM).">
              <input
                className="input"
                type={reveal ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                placeholder="optional"
                value={draft.customKey}
                onChange={(e) => set("customKey", e.target.value)}
              />
            </Field>
          </>
        )}

        {test.phase !== "idle" && test.phase !== "running" && (
          <div
            className="a-rise flex items-start gap-2 rounded-lg px-3 py-2.5"
            style={{
              background: test.phase === "ok" ? "rgba(var(--moss-rgb),.1)" : "rgba(var(--red-rgb),.1)",
              border: `1px solid ${test.phase === "ok" ? "rgba(var(--moss-rgb),.3)" : "rgba(var(--red-rgb),.3)"}`,
            }}
          >
            <span style={{ color: test.phase === "ok" ? "var(--green)" : "var(--red)", marginTop: 1 }}>
              {test.phase === "ok" ? <Icon.Check size={14} /> : <Icon.Close size={14} />}
            </span>
            <div className="min-w-0">
              <div
                className="text-[12.5px] font-medium"
                style={{ color: test.phase === "ok" ? "var(--green)" : "var(--red)" }}
              >
                {test.phase === "ok" ? "Connection works" : "Connection failed"}
              </div>
              <div className="mt-0.5 text-[11.5px] leading-snug" style={{ color: "var(--text-dim)" }}>
                {test.note}
              </div>
            </div>
          </div>
        )}

        <div
          className="flex items-start gap-2 rounded-lg px-3 py-2.5"
          style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line-soft)" }}
        >
          <Icon.Lock size={13} className="mt-0.5 shrink-0" />
          <p className="text-[11.5px] leading-[1.55]" style={{ color: "var(--text-faint)" }}>
            Your key is held in this browser and attached to each request, which the server forwards
            once to the provider. It is never written to the database, never logged, and never shared
            with anyone else in the room.
          </p>
        </div>
      </div>
    </Modal>
  );
}
