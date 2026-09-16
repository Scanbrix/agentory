"use client";

import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import type { AgentGroup, AgentSpec } from "@/lib/types";
import { composeWithFiles, ingestFiles, type AttachedDoc } from "@/lib/attachments";
import { ACCEPT } from "@/lib/parseDocument";
import { tone } from "@/lib/palette";
import { AgentFace } from "./Faces";
import { Icon } from "./ui";

export type AskTarget =
  | { kind: "office" }
  | { kind: "group"; group: AgentGroup; agent?: AgentSpec };

export default function AskBar({
  groups,
  nearLabel,
  hasKey,
  onAsk,
  onNeedKey,
}: {
  groups: AgentGroup[];
  nearLabel: string | null;
  hasKey: boolean;
  onAsk: (target: AskTarget, text: string) => void;
  onNeedKey: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState<AskTarget>({ kind: "office" });
  const [picker, setPicker] = useState(false);
  const [files, setFiles] = useState<AttachedDoc[]>([]);
  const [parsing, setParsing] = useState(false);
  const [warn, setWarn] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!picker) return;
    const down = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setPicker(false);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setPicker(false);
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", esc);
    };
  }, [picker]);

  const attach = async (list: FileList | File[]) => {
    setParsing(true);
    setWarn(null);
    try {
      const { docs, warnings } = await ingestFiles(list);
      setFiles((prev) => [...prev, ...docs]);
      if (warnings[0]) setWarn(warnings[0]);
    } catch (err) {
      setWarn(err instanceof Error ? err.message : "Could not read that file.");
    } finally {
      setParsing(false);
    }
  };

  const send = () => {
    const text = composeWithFiles(draft, files);
    if (!text) return;
    if (!hasKey) {
      onNeedKey();
      return;
    }
    onAsk(target, text);
    setDraft("");
    setFiles([]);
    setWarn(null);
    if (ta.current) ta.current.style.height = "24px";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files?.length) void attach(e.dataTransfer.files);
  };

  const grow = () => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "24px";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const label =
    target.kind === "office" ? "Office" : target.agent ? `${target.group.name} · ${target.agent.name}` : target.group.name;

  const nearGroup = nearLabel ? groups.find((g) => g.name === nearLabel) : null;

  return (
    <div
      className="pointer-events-auto mx-auto w-full max-w-[720px]"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      <div
        className="ask-bar p-2.5 transition-[box-shadow,background]"
        style={drag ? { boxShadow: "0 0 0 2px var(--violet), var(--shadow-panel)" } : undefined}
      >
        {files.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5 px-1">
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="chip" style={{ height: 26 }}>
                <Icon.Doc size={12} />
                <span className="max-w-[160px] truncate">{f.name}</span>
                <button
                  className="btn btn-icon btn-ghost"
                  style={{ width: 18, height: 18 }}
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                >
                  <Icon.Close size={10} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 px-1">
          <button
            className="btn btn-icon btn-ghost shrink-0"
            style={{ width: 34, height: 34 }}
            aria-label="Attach a file"
            data-tip="PDF, Word or Markdown — read on this device"
            onClick={() => fileRef.current?.click()}
            disabled={parsing}
          >
            {parsing ? <span className="spinner" /> : <Icon.Paperclip size={16} />}
          </button>
          <input
            ref={fileRef}
            type="file"
            hidden
            multiple
            accept={ACCEPT}
            onChange={(e) => {
              if (e.target.files) void attach(e.target.files);
              e.target.value = "";
            }}
          />
          <textarea
            ref={ta}
            className="min-w-0 flex-1 resize-none bg-transparent py-2 text-[15px] leading-[1.45] outline-none"
            style={{ color: "var(--text)", height: 24, maxHeight: 140 }}
            rows={1}
            placeholder={drag ? "Drop the file here" : "Ask anything…"}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              grow();
            }}
            onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button
            className="btn btn-primary btn-icon shrink-0"
            style={{ width: 34, height: 34, borderRadius: 12 }}
            onClick={send}
            disabled={parsing || (!draft.trim() && files.length === 0)}
            aria-label="Send"
          >
            <Icon.Send size={15} />
          </button>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1">
          <div ref={menu} className="relative">
            <button
              className="chip"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPicker((o) => !o)}
              aria-expanded={picker}
              aria-haspopup="menu"
              data-tip="Office chat uses company memory. Pick a team to talk to those agents."
            >
              {target.kind === "office" ? (
                <Icon.Sparkle size={12} />
              ) : (
                <span className="h-2 w-2 rounded-full" style={{ background: tone(target.group.accent).base }} />
              )}
              {label}
              <Icon.ChevronDown size={11} />
            </button>
            {picker && (
              <div className="chrome-menu a-pop absolute bottom-[calc(100%+8px)] left-0 max-h-[320px] w-[280px] overflow-auto" role="menu">
                <button
                  role="menuitem"
                  onClick={() => {
                    setTarget({ kind: "office" });
                    setPicker(false);
                  }}
                >
                  <Icon.Sparkle size={15} />
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block">Office</span>
                    <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                      Company memory, no specialist
                    </span>
                  </span>
                </button>
                {groups.length > 0 && <div className="sep" />}
                {groups.map((g) => (
                  <div key={g.id}>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setTarget({ kind: "group", group: g });
                        setPicker(false);
                      }}
                    >
                      <AgentFace accent={g.accent} size={22} />
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block">{g.name}</span>
                        <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                          Whole table
                        </span>
                      </span>
                    </button>
                    {(g.agents ?? []).map((a) => (
                      <button
                        key={a.name}
                        role="menuitem"
                        onClick={() => {
                          setTarget({ kind: "group", group: g, agent: a });
                          setPicker(false);
                        }}
                        style={{ paddingLeft: 36 }}
                      >
                        <span className="min-w-0 flex-1 text-left">
                          <span className="block">{a.name}</span>
                          <span className="block text-[11.5px] font-medium" style={{ color: "var(--text-faint)" }}>
                            {a.role}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {nearGroup && target.kind === "office" && (
            <button className="chip" onClick={() => setTarget({ kind: "group", group: nearGroup })}>
              Near {nearGroup.name}
            </button>
          )}

          {warn && (
            <span className="text-[11.5px]" style={{ color: "var(--amber)" }}>
              {warn}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
