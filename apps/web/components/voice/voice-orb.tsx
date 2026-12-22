"use client";

// The big orb. It follows the REAL microphone level while listening (the level
// is written straight to the DOM, no re-render per frame), turns while the agent
// works and moves with the voice while it speaks. With reduced motion the same
// level shows as a plain bar instead.

import { useImperativeHandle, useRef, type Ref } from "react";

import { Icon } from "@/components/landing/icons";

import type { VoicePhase } from "./speech-logic";
import css from "./voice-orb.module.css";

export type OrbHandle = { setLevel: (level: number) => void };

const LABEL: Record<VoicePhase, string> = {
  ready: "Tap and speak",
  listening: "Listening, tap to send",
  thinking: "Thinking, tap to cancel",
  speaking: "Speaking, tap to interrupt",
};

export function VoiceOrb({
  phase,
  hue,
  unavailable,
  disabled,
  onPress,
  ref,
}: {
  phase: VoicePhase;
  hue: string;
  unavailable?: boolean;
  disabled?: boolean;
  onPress: () => void;
  ref?: Ref<OrbHandle>;
}) {
  const orbRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);

  useImperativeHandle(ref, () => ({
    setLevel(level: number) {
      const v = Math.min(1, Math.max(0, level));
      orbRef.current?.style.setProperty("--lvl", v.toFixed(3));
      if (barRef.current) barRef.current.style.transform = `scaleX(${v.toFixed(3)})`;
    },
  }));

  return (
    <div className="flex flex-col items-center">
      <button
        ref={orbRef}
        type="button"
        data-phase={phase}
        data-testid="voice-orb"
        disabled={disabled}
        aria-label={unavailable ? "Speech recognition is not available here" : LABEL[phase]}
        onClick={onPress}
        className={`${css.orb} kit-focus`}
        style={{ ["--orb" as string]: `var(--hue-${hue})` }}
      >
        <span aria-hidden className={css.glow} />
        <span aria-hidden className={css.ring} />
        <span aria-hidden className={css.ring2} />
        <span aria-hidden className={css.thinkRing} />
        <span aria-hidden className={css.core}>
          <Icon
            name={unavailable ? "mic-off" : phase === "speaking" ? "volume" : phase === "thinking" ? "sparkle" : "mic"}
            className="h-1/3 w-1/3"
          />
        </span>
      </button>
      <span aria-hidden className={`${css.bar} mt-3 h-1.5 w-40 overflow-hidden rounded-full bg-white/10`}>
        <span ref={barRef} className="block h-full origin-left rounded-full bg-[var(--room)]" style={{ transform: "scaleX(0)" }} />
      </span>
    </div>
  );
}
