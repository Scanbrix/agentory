"use client";

import { useCallback, useRef, useState, type DragEvent } from "react";
import type { RoomApi } from "@/lib/useRoom";
import type { ExtractionResult } from "@/lib/decisions/types";
import type { Identity } from "@/lib/identity";
import { extractDecisionsLocally } from "@/lib/decisions/localExtract";
import { isSupportedFileName, parseDocumentFile } from "@/lib/parseDocument";
import { Field, Icon, Modal } from "./ui";

const SAMPLE = `Claims weekly — 8 Sept 2025
Attendees: Ines (Head of Claims), Tomasz, Jonas

Ines: fraud on the €250 band has stayed flat since February, so we keep the €250 auto-approval limit. No change.

Tomasz: the routing model is now handling 81% of claims. Agreed we'll add a second queue for claims in Spanish from 1 October, because response times for Spanish-speaking customers were twice the average.

Jonas floated sponsoring a travel podcast. Nobody decided anything, we'll revisit next month.`;

const ACCEPT = ".pdf,.docx,.doc,.txt,.md,.markdown,.html,.htm,.csv,.json,.eml,.vtt,.srt";

type Phase =
  | { kind: "edit" }
  | { kind: "running" }
  | { kind: "preview"; items: ExtractionResult[]; ms: number; model: string }
  | { kind: "error"; message: string; preview?: string };

export default function ExtractModal({
  api,
  me,
  onClose,
}: {
  api: RoomApi;
  me: Identity;
  byok?: unknown;
  onClose: () => void;
  onOpenByok?: () => void;
}) {
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [drag, setDrag] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "edit" });
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const ingest = useCallback(async (list: FileList | File[]) => {
    const incoming = Array.from(list).filter((f) => isSupportedFileName(f.name));
    if (incoming.length === 0) {
      setWarnings(["Use PDF, Word, Markdown or plain text."]);
      return;
    }
    setParsing(true);
    const chunks: string[] = [];
    const names: string[] = [];
    const notes: string[] = [];
    try {
      for (const file of incoming) {
        const parsed = await parseDocumentFile(file);
        names.push(parsed.name);
        notes.push(...parsed.warnings.map((w) => `${parsed.name}: ${w}`));
        if (parsed.text.trim()) {
          chunks.push(`--- ${parsed.name} ---\n${parsed.text.trim()}`);
        }
      }
      const next = chunks.join("\n\n");
      setText((prev) => (prev.trim() ? `${prev.trim()}\n\n${next}` : next));
      setFiles((prev) => [...prev, ...names]);
      setWarnings(notes);
      setLabel((prev) => prev || names[0] || "");
    } catch (err) {
      setWarnings([err instanceof Error ? err.message : "Could not read that file."]);
    } finally {
      setParsing(false);
    }
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files?.length) void ingest(e.dataTransfer.files);
  };

  const run = () => {
    if (!text.trim()) return;
    const started = performance.now();
    try {
      const decisions = extractDecisionsLocally(
        text,
        api.decisions.filter((d) => d.status !== "rejected").map((d) => ({ ref: d.ref, title: d.title })),
      );
      setPhase({ kind: "preview", items: decisions, ms: Math.round(performance.now() - started), model: "on-device" });
    } catch (e) {
      setPhase({ kind: "error", message: e instanceof Error ? e.message : "Could not read decisions from that text." });
    }
  };

  const save = async () => {
    if (phase.kind !== "preview" || phase.items.length === 0) return;
    setSaving(true);
    try {
      await api.addCandidates(phase.items, label.trim() || files[0] || "Pasted text", text, me.name);
      onClose();
    } catch (e) {
      setPhase({ kind: "error", message: e instanceof Error ? e.message : "Could not save candidates." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      width={620}
      title="Extract decisions"
      subtitle="Drop a document or paste notes. Extraction runs on this device — nothing is sent to a model. Candidates land in review; agents see nothing until a person confirms."
      footer={
        phase.kind === "preview" ? (
          <>
            <button className="btn mr-auto" onClick={() => setPhase({ kind: "edit" })}>
              Back
            </button>
            <button className="btn btn-primary" onClick={save} disabled={saving || phase.items.length === 0}>
              {saving ? <span className="spinner" /> : <Icon.Inbox size={13} />}
              Send {phase.items.length} to review
            </button>
          </>
        ) : (
          <>
            {!text && (
              <button
                className="btn btn-ghost mr-auto"
                onClick={() => {
                  setText(SAMPLE);
                  setLabel("Claims weekly, 8 Sept 2025");
                }}
              >
                Use sample notes
              </button>
            )}
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={run} disabled={!text.trim() || parsing}>
              <Icon.Sparkle size={13} />
              Extract on this device
            </button>
          </>
        )
      }
    >
      {phase.kind === "preview" ? (
        <div className="flex flex-col gap-2">
          <p className="text-[11.5px]" style={{ color: "var(--text-faint)" }}>
            Extracted on this device — {phase.items.length} decision{phase.items.length === 1 ? "" : "s"} in {phase.ms}ms.
            Discussion without an outcome is left out on purpose.
          </p>
          {phase.items.length === 0 && (
            <p className="rounded-lg px-3 py-3 text-[12.5px]" style={{ background: "rgba(var(--ink-rgb),.03)", color: "var(--text-dim)" }}>
              No decisions found. That is a valid answer: the text may be discussion only.
            </p>
          )}
          {phase.items.map((d, i) => (
            <div key={i} className="rounded-xl p-3" style={{ background: "rgba(var(--ink-rgb),.025)", border: "1px solid var(--line)" }}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 text-[13px] font-medium leading-snug" style={{ color: "var(--text)" }}>
                  {d.title}
                </div>
                <span className="mono shrink-0" style={{ color: d.confidence >= 70 ? "var(--green)" : "var(--amber)", fontSize: 11 }}>
                  {d.confidence}%
                </span>
              </div>
              <dl className="mt-2 grid grid-cols-[92px_1fr] gap-x-2 gap-y-1 text-[11.5px]">
                <dt style={{ color: "var(--text-faint)" }}>Reasoning</dt>
                <dd style={{ color: d.reasoning ? "var(--text-dim)" : "var(--amber)" }}>{d.reasoning ?? "Not stated in the text"}</dd>
                <dt style={{ color: "var(--text-faint)" }}>Decided by</dt>
                <dd style={{ color: d.decision_maker ? "var(--text-dim)" : "var(--amber)" }}>{d.decision_maker ?? "Not stated"}</dd>
                <dt style={{ color: "var(--text-faint)" }}>Date</dt>
                <dd style={{ color: "var(--text-dim)" }}>{d.decided_at ?? "Not stated"}</dd>
                {d.inferred_fields.length > 0 && (
                  <>
                    <dt style={{ color: "var(--text-faint)" }}>Inferred</dt>
                    <dd style={{ color: "var(--amber)" }}>{d.inferred_fields.join(", ")}</dd>
                  </>
                )}
                {d.related && d.related.length > 0 && (
                  <>
                    <dt style={{ color: "var(--text-faint)" }}>Links</dt>
                    <dd style={{ color: "var(--violet-hi)" }}>
                      {d.related.map((r) => `${r.type} ${r.ref}`).join(" · ")} <span style={{ color: "var(--text-faint)" }}>(proposed)</span>
                    </dd>
                  </>
                )}
              </dl>
              {d.extraction_note && (
                <p className="mt-2 text-[11px]" style={{ color: "var(--text-faint)" }}>
                  {d.extraction_note}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <button
            type="button"
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl px-4 py-6 text-center transition-colors"
            style={{
              background: drag ? "var(--violet-dim)" : "rgba(var(--ink-rgb),.025)",
              border: `1px dashed ${drag ? "rgba(var(--accent-rgb),.55)" : "var(--line-strong)"}`,
            }}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            <Icon.Upload size={18} />
            <span className="text-[13px] font-medium" style={{ color: "var(--text)" }}>
              {parsing ? "Reading on this device…" : "Drop a PDF, Word or Markdown file"}
            </span>
            <span className="text-[11.5px]" style={{ color: "var(--text-faint)" }}>
              Parsed here — the file never uploads. Or paste below.
            </span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void ingest(e.target.files);
              e.target.value = "";
            }}
          />
          {files.length > 0 && (
            <p className="text-[11.5px]" style={{ color: "var(--text-dim)" }}>
              Added {files.join(", ")}
            </p>
          )}
          {warnings.length > 0 && (
            <p className="text-[11.5px]" style={{ color: "var(--amber)" }}>
              {warnings.join(" ")}
            </p>
          )}
          <Field label="Source label" hint="Shown as evidence on every decision extracted from this text.">
            <input className="input" placeholder="e.g. Claims weekly, 8 Sept 2025" value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Field label="Text">
            <textarea
              className="textarea mono"
              style={{ fontSize: 12 }}
              rows={10}
              placeholder="Paste meeting notes, a Slack thread or an email…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          {phase.kind === "error" && (
            <div className="a-rise rounded-lg px-3 py-2.5" style={{ background: "rgba(var(--red-rgb),.1)", border: "1px solid rgba(var(--red-rgb),.28)" }}>
              <div className="text-[12px] font-medium" style={{ color: "var(--red)" }}>
                Extraction failed
              </div>
              <div className="mt-0.5 text-[11.5px]" style={{ color: "var(--text-dim)" }}>
                {phase.message}
              </div>
              {phase.preview && (
                <pre className="mono mt-2 whitespace-pre-wrap text-[10.5px]" style={{ color: "var(--text-faint)" }}>
                  {phase.preview}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
