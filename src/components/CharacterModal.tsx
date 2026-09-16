"use client";

import { useEffect, useRef, useState } from "react";
import type { Accent } from "@/lib/types";
import type { Identity } from "@/lib/identity";
import {
  BOTTOMS,
  BUILD_LABEL,
  BUILDS,
  EXTRA_LABEL,
  EXTRAS,
  HAIR,
  HAIR_STYLE_LABEL,
  HAIR_STYLES,
  OUTFIT_LABEL,
  OUTFITS,
  SKIN,
  TOPS,
  randomLook,
  type Look,
} from "@/lib/look";
import { ACCENTS, ACCENT_KEYS, glowAt } from "@/lib/palette";
import { paintPerson } from "@/lib/hq/draw";
import { Field, Modal } from "./ui";

export default function CharacterModal({
  me,
  onSave,
  onClose,
}: {
  me: Identity;
  onSave: (next: Identity) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(me.name);
  const [accent, setAccent] = useState<Accent>(me.accent);
  const [look, setLook] = useState<Look>(me.look);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const c = cvs.getContext("2d");
    if (!c) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = 168;
      const h = 210;
      if (cvs.width !== w * dpr) {
        cvs.width = w * dpr;
        cvs.height = h * dpr;
        cvs.style.width = `${w}px`;
        cvs.style.height = `${h}px`;
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      const g = c.createRadialGradient(84, 90, 10, 84, 110, 110);
      g.addColorStop(0, "#f7f6f3");
      g.addColorStop(1, "#e6e5e1");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      paintPerson(c, 84, 168, look, now - start, true, false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [look]);

  const patch = (p: Partial<Look>) => setLook((L) => ({ ...L, ...p }));
  const valid = name.trim().length > 0;
  const idx = (xs: readonly string[], hex: string) => {
    const i = xs.indexOf(hex);
    return i < 0 ? 0 : i;
  };

  return (
    <Modal
      open
      onClose={onClose}
      width={680}
      title="Your look"
      subtitle="Everyone in the office sees this figure. Your shirt is yours — team colour is only the tag."
      footer={
        <>
          <button className="btn" onClick={() => setLook(randomLook())}>
            Shuffle
          </button>
          <span className="flex-1" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={!valid}
            onClick={() => {
              onSave({ ...me, name: name.trim(), accent, look });
              onClose();
            }}
          >
            Save look
          </button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-[168px_1fr]">
        <div className="flex flex-col items-center gap-3">
          <canvas ref={canvasRef} className="rounded-2xl" style={{ boxShadow: "var(--shadow-card)" }} />
          <p className="text-center text-[12px] font-medium" style={{ color: "var(--text-faint)" }}>
            {name.trim() || "You"}
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <Field label="Name">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoFocus />
            </Field>
            <Field label="Tag colour">
              <div className="flex h-[35px] items-center gap-1.5">
                {ACCENT_KEYS.map((a) => (
                  <button
                    key={a}
                    onClick={() => setAccent(a)}
                    aria-label={ACCENTS[a].label}
                    className="h-6 w-6 rounded-full"
                    style={{
                      background: `linear-gradient(180deg, ${ACCENTS[a].hi}, ${ACCENTS[a].base})`,
                      boxShadow: accent === a ? `0 0 0 2.5px ${glowAt(a, 0.45)}` : "none",
                    }}
                  />
                ))}
              </div>
            </Field>
          </div>
          <Swatch label="Skin" values={[...SKIN]} value={SKIN[look.skin % SKIN.length]!} onPick={(hex) => patch({ skin: idx(SKIN, hex) })} />
          <Swatch label="Hair" values={[...HAIR]} value={HAIR[look.hair % HAIR.length]!} onPick={(hex) => patch({ hair: idx(HAIR, hex) })} />
          <Chips label="Style" value={look.hairStyle} options={HAIR_STYLES.map((k) => [k, HAIR_STYLE_LABEL[k]] as const)} onPick={(hairStyle) => patch({ hairStyle })} />
          <Chips label="Clothes" value={look.outfit} options={OUTFITS.map((k) => [k, OUTFIT_LABEL[k]] as const)} onPick={(outfit) => patch({ outfit })} />
          <Swatch label="Top" values={[...TOPS]} value={look.top} onPick={(top) => patch({ top })} />
          <Swatch label="Trousers" values={[...BOTTOMS]} value={look.bottom} onPick={(bottom) => patch({ bottom })} />
          <Chips label="Extra" value={look.extra} options={EXTRAS.map((k) => [k, EXTRA_LABEL[k]] as const)} onPick={(extra) => patch({ extra })} />
          <Chips label="Build" value={look.build} options={BUILDS.map((k) => [k, BUILD_LABEL[k]] as const)} onPick={(build) => patch({ build })} />
        </div>
      </div>
    </Modal>
  );
}

function Swatch({ label, values, value, onPick }: { label: string; values: string[]; value: string; onPick: (hex: string) => void }) {
  return (
    <div>
      <div className="label mb-1.5">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {values.map((hex) => (
          <button
            key={hex}
            onClick={() => onPick(hex)}
            aria-label={hex}
            className="h-7 w-7 rounded-full"
            style={{
              background: hex,
              boxShadow: value === hex ? "0 0 0 2.5px var(--ink)" : "inset 0 0 0 1px rgba(23,23,28,.12)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

function Chips<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onPick: (v: T) => void;
}) {
  return (
    <div>
      <div className="label mb-1.5">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([k, name]) => (
          <button
            key={k}
            className="chip"
            onClick={() => onPick(k)}
            style={value === k ? { background: "var(--ink)", color: "#fff", borderColor: "transparent" } : undefined}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
