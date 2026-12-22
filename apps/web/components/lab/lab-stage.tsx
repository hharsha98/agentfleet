"use client";

// The memorable moment of the Lab: a ring of five steps (Try, Get marked,
// Learn, Try again, Decide) around the playbook. The light runs around it with
// the real events of a cycle, live or recorded. Underneath sits the player: one
// plain sentence for the current event, and play, pause, back, next and speed
// for the recorded cycle.

import { useEffect, useRef, useState } from "react";

import { Button, Segmented, Slider } from "@/components/kit";
import { RecordedTag, Stage, orbit, type StageLink, type StageNode } from "@/components/room";

import { formatElapsed } from "./lab-logic";
import {
  LOOP_STEPS,
  REPLAY_SPEEDS,
  currentStep,
  plainDuration,
  stepIndex,
  type Beat,
  type LoopStepId,
  type ReplaySpeed,
} from "./lab-story";
import type { CycleBody, RecordedBody } from "./types";
import type { ReplayState, Source } from "./use-lab";

const STEP_ICON = {
  try: "pencil",
  marked: "clipboard-list",
  learn: "sparkle",
  retry: "refresh",
  decide: "scale",
} as const;

/** Measures an element's width, so the ring can be a true circle in pixels. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

export function LoopStage({
  beats,
  shown,
  source,
  running,
  playing,
  decisionWaiting,
  generation,
  onJump,
}: {
  beats: Beat[];
  shown: number;
  source: Source;
  /** A real cycle is working right now. */
  running: boolean;
  /** The recording is playing. */
  playing: boolean;
  /** A real playbook waits for a person's decision. */
  decisionWaiting: boolean;
  generation: number | null;
  /** Recorded cycle only: jump to the first beat of a step. */
  onJump: (id: LoopStepId) => void;
}) {
  const { ref, w } = useWidth();
  const step = currentStep(beats, shown);
  const at = stepIndex(step);
  const finished = shown >= beats.length && beats.length > 0 && !running && !playing;
  const working = running || playing;
  const compact = w > 0 && w < 520;

  const stageH = compact ? 420 : 460;
  const capH = w < 640 ? 60 : 48;
  const plotH = stageH - capH;
  const radius = w > 0 ? Math.max(70, Math.min(w / 2 - (compact ? 72 : 96), plotH / 2 - (compact ? 56 : 64))) : 130;
  const spots = orbit(LOOP_STEPS.length, {
    cx: 50,
    cy: 49,
    rx: w > 0 ? (radius / w) * 100 : 28,
    ry: w > 0 ? (radius / plotH) * 100 : 30,
  });

  // How far round the ring the light has travelled: the position in the
  // recording, or the finished steps of a real cycle. Never an estimate.
  const arc = source === "recorded" ? (beats.length > 0 ? Math.min(1, shown / beats.length) : 0) : finished ? 1 : shown > 0 ? at / LOOP_STEPS.length : 0;
  const circumference = 2 * Math.PI * radius;

  const nodes: StageNode[] = LOOP_STEPS.map((s, i) => {
    let state: StageNode["state"] = "idle";
    if (finished) state = s.id === "decide" && decisionWaiting ? "waiting" : "done";
    else if (shown > 0 && i < at) state = "done";
    else if (shown > 0 && i === at) state = working ? "active" : "idle";
    return {
      id: s.id,
      label: s.label,
      icon: STEP_ICON[s.id],
      hue: "violet",
      x: spots[i].x,
      y: spots[i].y,
      size: "md",
      state,
      caption: s.caption,
    };
  });
  nodes.push({
    id: "playbook",
    label: "The playbook",
    icon: "scroll-text",
    hue: "violet",
    x: 50,
    y: 49,
    size: "lg",
    state: "idle",
    badge: generation !== null ? `v${generation}` : undefined,
    caption: "The playbook is the team's list of instructions. This is the thing the lab tries to improve.",
  });

  const links: StageLink[] = LOOP_STEPS.map((s, i) => {
    const next = LOOP_STEPS[(i + 1) % LOOP_STEPS.length];
    const wrap = i === LOOP_STEPS.length - 1;
    let state: StageLink["state"] = "idle";
    if (!wrap && shown > 0) {
      if (finished || i + 1 < at) state = "done";
      else if (i + 1 === at) state = working ? "active" : "done";
    }
    return { from: s.id, to: next.id, state, bend: wrap ? 18 : 12 };
  });

  return (
    <div ref={ref} data-tour="stage">
      <Stage
        nodes={nodes}
        links={links}
        ariaLabel="The improvement loop: try, get marked, learn, try again, decide"
        caption={
          source === "recorded"
            ? "Point at a step to see what it does. Press a step to jump to it."
            : "Point at a step to see what it does."
        }
        height={`${stageH}px`}
        rings={0}
        tilt={false}
        selectedId={source === "recorded" ? step : undefined}
        onSelect={source === "recorded" ? (id) => id !== "playbook" && onJump(id as LoopStepId) : undefined}
      >
        {w > 0 ? (
          <svg aria-hidden className="pointer-events-none absolute inset-0" width={w} height={plotH} fill="none">
            <circle cx={w / 2} cy={plotH * 0.49} r={radius} stroke="rgb(255 255 255 / 0.12)" strokeWidth={1} />
            <circle cx={w / 2} cy={plotH * 0.49} r={radius * 0.55} stroke="rgb(255 255 255 / 0.1)" strokeWidth={1} strokeDasharray="2 7" />
            <circle
              cx={w / 2}
              cy={plotH * 0.49}
              r={radius}
              stroke="color-mix(in oklab, var(--room) 70%, white)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - arc)}
              transform={`rotate(-90 ${w / 2} ${plotH * 0.49})`}
              style={{
                transition: "stroke-dashoffset 600ms var(--ease-out)",
                filter: "drop-shadow(0 0 5px color-mix(in oklab, var(--room) 60%, transparent))",
              }}
            />
          </svg>
        ) : null}
      </Stage>
    </div>
  );
}

export function PlayerBar({
  source,
  beats,
  shown,
  recorded,
  replay,
  cycle,
  running,
  hasRealCycle,
  onPlay,
  onPause,
  onStep,
  onSeek,
  onRestart,
  onSpeed,
  onSource,
}: {
  source: Source;
  beats: Beat[];
  shown: number;
  recorded: RecordedBody | null;
  replay: ReplayState;
  cycle: CycleBody | null;
  running: boolean;
  hasRealCycle: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStep: (delta: number) => void;
  onSeek: (pos: number) => void;
  onRestart: () => void;
  onSpeed: (s: ReplaySpeed) => void;
  onSource: (s: Source) => void;
}) {
  const total = beats.length;
  const last = shown > 0 ? beats[Math.min(shown, total) - 1] : null;
  const atEnd = shown >= total && total > 0;

  const sentence =
    source === "recorded"
      ? (last?.text ?? "Press Play to watch a real cycle. It is a recording, so it costs nothing.")
      : (last?.text ??
        (running
          ? "The lab is warming up."
          : "Nothing is running. Press Run a new cycle to start one, or watch the recording."));

  return (
    <div className="mt-4" data-tour="player">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {source === "recorded" && recorded ? (
          <div className="flex flex-wrap items-center gap-2">
            <RecordedTag capturedAt={recorded.captured_at} durationMs={recorded.real_duration_ms} />
            <span className="text-[13px] text-muted">The real one took {plainDuration(recorded.real_duration_ms)}.</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[13px] text-muted">
            {running ? (
              <>
                <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--room)] shadow-[0_0_8px_1px_var(--room)]" />
                Live, {formatElapsed(cycle?.elapsed_ms ?? 0)} so far
              </>
            ) : cycle ? (
              "The latest real cycle"
            ) : (
              "No real cycle yet"
            )}
          </div>
        )}
        {hasRealCycle && recorded ? (
          <Segmented
            ariaLabel="Which cycle to show"
            value={source}
            onChange={(v) => onSource(v === "real" ? "real" : "recorded")}
            options={[
              { value: "recorded", label: "Recorded" },
              { value: "real", label: running ? "Live now" : "Latest real" },
            ]}
          />
        ) : null}
      </div>

      <p
        className="mt-3 min-h-[3.25rem] text-lg leading-snug text-foreground sm:min-h-[3.5rem]"
        aria-live="polite"
        data-testid="lab-sentence"
      >
        {sentence}
      </p>

      {source === "recorded" && total > 0 ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {atEnd ? (
              <Button icon="refresh" onClick={onPlay}>
                Play again
              </Button>
            ) : replay.playing ? (
              <Button icon="pause" onClick={onPause}>
                Pause
              </Button>
            ) : (
              <Button icon="play" onClick={onPlay}>
                {shown === 0 ? "Play" : "Continue"}
              </Button>
            )}
            <Button variant="secondary" aria-label="Back one step" disabled={shown === 0} onClick={() => onStep(-1)}>
              Back
            </Button>
            <Button variant="secondary" aria-label="Next step" disabled={atEnd} onClick={() => onStep(1)}>
              Next
            </Button>
            {shown > 0 ? (
              <Button variant="ghost" onClick={onRestart}>
                Start over
              </Button>
            ) : null}
            <div className="ml-auto">
              <Segmented
                ariaLabel="Speed"
                value={String(replay.speed)}
                onChange={(v) => onSpeed((REPLAY_SPEEDS.find((s) => String(s) === v) ?? 1) as ReplaySpeed)}
                options={REPLAY_SPEEDS.map((s) => ({ value: String(s), label: `${s}x` }))}
              />
            </div>
          </div>
          <Slider
            aria-label="Position in the recorded cycle"
            min={0}
            max={total}
            step={1}
            value={shown}
            onChange={onSeek}
            formatValue={(v) => `${v} of ${total}`}
          />
        </div>
      ) : null}
    </div>
  );
}
