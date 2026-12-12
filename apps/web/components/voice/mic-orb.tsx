"use client";

import { useImperativeHandle, useRef, type PointerEvent, type KeyboardEvent, type Ref } from "react";

import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import type { VoicePhase } from "./speech-logic";

export type OrbHandle = {
  /** Real microphone level 0..1. Writes straight to the DOM, no re-render per frame. */
  setLevel: (level: number) => void;
};

type Props = {
  phase: VoicePhase;
  /** true while the real microphone meter is running. */
  meterOn: boolean;
  disabled?: boolean;
  /** Mic not usable at all in this browser: show the muted mic. */
  unavailable?: boolean;
  onPressStart: () => void;
  onPressEnd: () => void;
  ref?: Ref<OrbHandle>;
};

const LABEL: Record<VoicePhase, string> = {
  ready: "Talk",
  listening: "Stop listening",
  thinking: "Cancel",
  speaking: "Stop speaking",
};

// One round button. While listening, a ring behind it scales with the real
// microphone level (set by setLevel). With reduced motion the ring is hidden
// and the same level shows as a plain bar and a number instead.
export function MicOrb({
  phase,
  meterOn,
  disabled,
  unavailable,
  onPressStart,
  onPressEnd,
  ref,
}: Props) {
  const ringRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const numberRef = useRef<HTMLSpanElement>(null);
  const lastShown = useRef(-1);
  // Pointer and key presses also fire a click: ignore that click, but still
  // honour a bare click (assistive tech sends those with no pointer events).
  const handledAt = useRef(0);

  useImperativeHandle(ref, () => ({
    setLevel(level: number) {
      const v = Math.min(1, Math.max(0, level));
      ringRef.current?.style.setProperty("--mic-level", v.toFixed(3));
      if (barRef.current) barRef.current.style.transform = `scaleX(${v.toFixed(3)})`;
      const pct = Math.round(v * 20) * 5;
      if (numberRef.current && pct !== lastShown.current) {
        lastShown.current = pct;
        numberRef.current.textContent = `${pct}%`;
      }
    },
  }));

  function down(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || disabled) return;
    handledAt.current = Date.now();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // not every browser allows capture here
    }
    onPressStart();
  }
  function up(e: PointerEvent<HTMLButtonElement>) {
    if (disabled || (e.type === "pointerup" && e.button !== 0)) return;
    handledAt.current = Date.now();
    onPressEnd();
  }
  function keyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (e.repeat || disabled) return;
    handledAt.current = Date.now();
    onPressStart();
  }
  function keyUp(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (disabled) return;
    handledAt.current = Date.now();
    onPressEnd();
  }
  function click() {
    if (disabled) return;
    if (Date.now() - handledAt.current < 700) return;
    onPressStart();
    onPressEnd();
  }

  const listening = phase === "listening";
  const idle = phase === "ready";

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex h-40 w-40 items-center justify-center">
        {/* The ring: only drawn while listening. Its scale comes from --mic-level. */}
        {listening ? (
          <span
            ref={ringRef}
            aria-hidden
            className={cx(
              "pointer-events-none absolute inset-6 rounded-full border-2 border-accent/70 bg-accent/15 motion-reduce:hidden",
              !meterOn && "opacity-60",
            )}
            style={{
              transform: meterOn ? "scale(calc(1 + var(--mic-level, 0) * 0.42))" : "scale(1.12)",
              willChange: "transform",
            }}
          />
        ) : null}
        <button
          type="button"
          aria-label={unavailable ? "Microphone not available in this browser" : LABEL[phase]}
          aria-keyshortcuts="Space"
          disabled={disabled}
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={keyDown}
          onKeyUp={keyUp}
          onClick={click}
          onContextMenu={(e) => e.preventDefault()}
          className={cx(
            "kit-t kit-focus kit-press relative flex h-28 w-28 touch-none select-none items-center justify-center rounded-full border text-white shadow-[var(--e2)] sm:h-32 sm:w-32",
            "disabled:cursor-not-allowed disabled:opacity-45",
            idle || listening
              ? "border-transparent bg-accent hover:bg-[color-mix(in_srgb,var(--accent)_86%,white)]"
              : "border-hairline bg-surface-3 text-foreground hover:border-white/25",
          )}
        >
          {phase === "thinking" ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.25}
              strokeLinecap="round"
              className="kit-spin h-9 w-9"
              aria-hidden
            >
              <circle cx="12" cy="12" r="8.25" opacity="0.25" />
              <path d="M12 3.75a8.25 8.25 0 0 1 8.25 8.25" />
            </svg>
          ) : phase === "speaking" ? (
            <Icon name="square" className="h-9 w-9" />
          ) : (
            <Icon name={unavailable ? "mic-off" : "mic"} className="h-10 w-10" />
          )}
        </button>
      </div>

      {/* Reduced motion: the same real level as a bar and a number. */}
      {listening && meterOn ? (
        <div className="mt-1 hidden w-40 items-center gap-2 motion-reduce:flex" aria-hidden>
          <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <span
              ref={barRef}
              className="absolute inset-0 origin-left rounded-full bg-accent"
              style={{ transform: "scaleX(0)" }}
            />
          </span>
          <span ref={numberRef} className="w-9 text-right text-xs tabular-nums text-muted">
            0%
          </span>
        </div>
      ) : null}
    </div>
  );
}
