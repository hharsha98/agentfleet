"use client";

// The gate. Its light comes from the real scan result only: green, amber or
// red. The travelling light on the road in only runs while a request is
// really on its way. Caught words drop into the tray once per result.

import type { CSSProperties } from "react";

import { Icon } from "@/components/landing/icons";

import { GATE_COPY, caughtWords, gateFor, type GateState } from "./logic";
import type { LiveState } from "./use-live-scan";

type Tone = "idle" | GateState | "problem";

const COLOUR: Record<Tone, string> = {
  idle: "rgb(255 255 255 / 0.42)",
  through: "var(--hue-green)",
  cleaned: "var(--hue-amber)",
  caught: "var(--hue-red)",
  problem: "var(--hue-amber)",
};

function describe(
  state: LiveState,
  text: string,
  limited: boolean,
): { tone: Tone; word: string; line: string; stale: boolean } {
  const stale = state.phase !== "idle" && state.text !== text;
  switch (state.phase) {
    case "idle":
      return {
        tone: "idle",
        word: "Waiting",
        line: "Type or pick a message. It rolls up to the gate on its own.",
        stale: false,
      };
    case "scanning":
      return {
        tone: "idle",
        word: "Checking",
        line: "The guard is looking at your message.",
        stale,
      };
    case "limited":
      return {
        tone: "problem",
        word: "Resting",
        line: "The guard has checked a lot of messages for now. Press Check it for the next one.",
        stale,
      };
    case "error":
      return { tone: "problem", word: "No answer", line: state.message, stale };
    case "done": {
      const gate = gateFor(state.scan);
      return {
        tone: gate,
        word: GATE_COPY[gate].word,
        line: GATE_COPY[gate].line,
        stale,
      };
    }
  }
  return { tone: "idle", word: "", line: limited ? "" : "", stale: false };
}

export function GateStage({
  state,
  text,
  limited,
}: {
  state: LiveState;
  text: string;
  limited: boolean;
}) {
  const { tone, word, line, stale } = describe(state, text, limited);
  const colour = COLOUR[tone];
  const scanning = state.phase === "scanning";
  const words =
    state.phase === "done" ? caughtWords(state.text, state.analysis) : [];
  const resultId = state.phase === "done" ? state.id : 0;

  return (
    <div
      role="group"
      aria-label="The guard's gate"
      data-tour="gate"
      data-tone={tone}
      className="room-stage flex min-h-[360px] flex-col"
      style={
        {
          "--room": tone === "idle" ? "var(--hue-red)" : colour,
        } as CSSProperties
      }
    >
      <div className="relative flex min-h-0 flex-1 items-center px-2 pt-4">
        <svg
          aria-hidden
          viewBox="0 0 220 210"
          preserveAspectRatio="xMidYMid meet"
          className="mx-auto h-[190px] w-full max-w-[300px] overflow-visible"
          fill="none"
        >
          <defs>
            <linearGradient id="gate-curtain" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colour} stopOpacity="0.55" />
              <stop offset="100%" stopColor={colour} stopOpacity="0.05" />
            </linearGradient>
          </defs>
          {/* The road in and the road out. */}
          <path
            d="M0 105 H72"
            stroke="rgb(255 255 255 / 0.22)"
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d="M148 105 H220"
            stroke={tone === "idle" ? "rgb(255 255 255 / 0.22)" : colour}
            strokeWidth={2}
            strokeLinecap="round"
            opacity={tone === "idle" ? 1 : 0.85}
          />
          {scanning ? (
            <path
              d="M0 105 H72"
              pathLength={100}
              className="room-travel"
              stroke="color-mix(in oklab, var(--hue-red) 60%, white)"
              strokeWidth={4}
              strokeLinecap="round"
            />
          ) : null}
          {/* The curtain of light between the two pillars. */}
          <rect
            key={resultId}
            x={84}
            y={26}
            width={52}
            height={158}
            rx={4}
            fill="url(#gate-curtain)"
            opacity={tone === "idle" ? 0.35 : 1}
            className={resultId ? "room-link-in" : undefined}
          />
          {[96, 110, 124].map((x) => (
            <line
              key={x}
              x1={x}
              y1={30}
              x2={x}
              y2={180}
              stroke={colour}
              strokeOpacity={tone === "idle" ? 0.25 : 0.55}
              strokeWidth={1}
            />
          ))}
          {/* The pillars. */}
          {[72, 136].map((x) => (
            <rect
              key={x}
              x={x}
              y={18}
              width={12}
              height={174}
              rx={5}
              fill="#1b1b24"
              stroke={colour}
              strokeOpacity={0.8}
              strokeWidth={1.5}
            />
          ))}
          <rect
            x={68}
            y={12}
            width={80}
            height={10}
            rx={5}
            fill="#1b1b24"
            stroke={colour}
            strokeOpacity={0.8}
            strokeWidth={1.5}
          />
          <circle
            cx={108}
            cy={17}
            r={3.5}
            fill={colour}
            style={{ filter: `drop-shadow(0 0 6px ${colour})` }}
          />
        </svg>
      </div>

      <div
        className="px-5 pb-3 text-center"
        style={{
          opacity: stale ? 0.55 : 1,
          transition: "opacity 150ms var(--ease-out)",
        }}
      >
        <p
          className="font-display text-[34px] leading-none text-foreground"
          aria-live="polite"
        >
          {word}
        </p>
        <p className="mx-auto mt-2 max-w-[28ch] text-[13px] leading-snug text-muted">
          {line}
        </p>
      </div>

      {/* The tray under the gate: the caught words that fell in. */}
      <div
        className="mx-4 mb-4 min-h-[44px] rounded-xl border border-dashed border-white/15 bg-black/20 px-3 py-2.5"
        aria-label="Caught words"
      >
        {words.length ? (
          <ul
            key={resultId}
            className="flex flex-wrap items-center justify-center gap-1.5"
          >
            {words.map((w, i) => (
              <li
                key={w}
                className="room-node-in max-w-full truncate rounded-md border border-hue-red/40 bg-hue-red/15 px-2 py-0.5 font-mono text-xs text-foreground"
                style={{ "--d": `${i * 40}ms` } as CSSProperties}
                title={w}
              >
                {w}
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center justify-center gap-1.5 text-[13px] text-muted">
            <Icon name="shield" className="h-4 w-4" />
            {state.phase === "done" && tone === "cleaned"
              ? "No attack words. Personal data is in the safe copy."
              : "Caught words land here."}
          </p>
        )}
      </div>
    </div>
  );
}
