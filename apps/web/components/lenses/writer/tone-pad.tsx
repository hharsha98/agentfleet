"use client";

// Two choices in one square: left to right is Serious to Playful, bottom to
// top is Short to Detailed. Drag the dot or use the arrow keys. On touch
// screens two plain sliders do the same job, which is easier with a thumb.

import { useRef } from "react";

import { clamp01, type Tone } from "./writer-logic";

export function TonePad({ value, onChange }: { value: Tone; onChange: (t: Tone) => void }) {
  const ref = useRef<HTMLDivElement>(null);

  const fromPointer = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    onChange({ playful: clamp01((e.clientX - r.left) / r.width), detail: clamp01(1 - (e.clientY - r.top) / r.height) });
  };

  return (
    <div>
      <div className="flex items-stretch gap-3 [@media(pointer:coarse)]:hidden">
        <span className="flex w-[3.25rem] shrink-0 flex-col justify-between pb-6 text-[12px] text-muted">
          <span>Detailed</span>
          <span>Short</span>
        </span>
        <div className="min-w-0 flex-1">
          <div
            ref={ref}
            role="group"
            aria-label="Tone pad"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              fromPointer(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e);
            }}
            className="relative aspect-[2/1] max-h-52 w-full cursor-crosshair touch-none overflow-hidden rounded-xl border border-hairline"
            style={{
              background:
                "linear-gradient(to right, transparent 49.7%, rgb(255 255 255 / 0.08) 50%, transparent 50.3%), linear-gradient(to bottom, transparent 49.7%, rgb(255 255 255 / 0.08) 50%, transparent 50.3%), radial-gradient(60% 80% at " +
                `${value.playful * 100}% ${(1 - value.detail) * 100}%, color-mix(in oklab, var(--room, #5b8def) 30%, transparent), transparent), #0f0f15`,
            }}
          >
            <button
              type="button"
              aria-label={`Tone: ${Math.round(value.playful * 100)} percent playful, ${Math.round(value.detail * 100)} percent detailed. Use the arrow keys.`}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 0.2 : 0.05;
                const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
                if (!move) return;
                e.preventDefault();
                onChange({ playful: clamp01(value.playful + move[0]), detail: clamp01(value.detail + move[1]) });
              }}
              className="kit-focus absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[color-mix(in_oklab,var(--room,#5b8def)_70%,white)] shadow-[0_0_18px_color-mix(in_oklab,var(--room,#5b8def)_60%,transparent)]"
              style={{ left: `${value.playful * 100}%`, top: `${(1 - value.detail) * 100}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[12px] text-muted">
            <span>Serious</span>
            <span>Playful</span>
          </div>
        </div>
      </div>

      <div className="hidden space-y-4 [@media(pointer:coarse)]:block">
        {(
          [
            ["playful", "Serious", "Playful"],
            ["detail", "Short", "Detailed"],
          ] as const
        ).map(([key, lo, hi]) => (
          <label key={key} className="block">
            <span className="mb-1 flex justify-between text-[13px] text-muted">
              <span>{lo}</span>
              <span>{hi}</span>
            </span>
            <input
              type="range"
              className="kit-range w-full"
              min={0}
              max={100}
              value={Math.round(value[key] * 100)}
              aria-label={`${lo} to ${hi}`}
              onChange={(e) => onChange({ ...value, [key]: Number(e.target.value) / 100 })}
              style={{ ["--kit-fill" as string]: `${value[key] * 100}%` }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
