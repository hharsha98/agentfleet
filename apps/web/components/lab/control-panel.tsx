"use client";

import { useState } from "react";

import { Panel } from "@/components/dash/panel";

import { formatElapsed, phaseWords, replayLabel } from "./lab-logic";
import { BTN_LINK, BTN_PRIMARY, BTN_SECONDARY } from "./lab-ui";
import type { Note, ReplayState } from "./use-lab";
import type { CycleBody, LabState, RecordedBody } from "./types";

const NOTE_STYLE: Record<Note["kind"], string> = {
  ok: "border-hue-green/30 bg-hue-green/10 text-hue-green",
  info: "border-hue-blue/30 bg-hue-blue/10 text-hue-blue",
  limit: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  error: "border-hue-red/30 bg-hue-red/10 text-hue-red",
};

/** Start / idle state, replay controls and the presenter's "Reset lab" link. */
export function ControlPanel({
  state,
  running,
  replay,
  recorded,
  startNote,
  pollError,
  busy,
  onStart,
  onStartReplay,
  onSetSpeed,
  onStopReplay,
  onReset,
  onRetryWatch,
}: {
  state: LabState;
  running: boolean;
  replay: ReplayState | null;
  recorded: RecordedBody | null;
  startNote: Note | null;
  pollError: string | null;
  busy: boolean;
  onStart: () => void;
  onStartReplay: () => void;
  onSetSpeed: (speed: 1 | 3) => void;
  onStopReplay: () => void;
  onReset: () => void;
  onRetryWatch: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const models = state.models;

  return (
    <Panel
      title="Run the lab"
      description="One cycle = answer, score, coach, re-test. It uses real AI models and takes about 1 to 3 minutes."
      hue="green"
    >
      {replay && recorded ? (
        <div className="flex flex-col gap-3">
          <p
            className="rounded-lg border border-hue-violet/30 bg-hue-violet/10 p-3 text-sm text-hue-violet"
            data-testid="replay-label"
          >
            {replayLabel(recorded.captured_at, recorded.real_duration_ms, replay.speed)}
          </p>
          <p className="text-xs text-muted">
            This is a recording, not a live run. Promote and Roll back are switched off while it
            plays, so nothing in the real lab can change.
            {recorded.note ? ` ${recorded.note}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">Speed</span>
            {([3, 1] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={replay.speed === s}
                onClick={() => onSetSpeed(s)}
                className={`inline-flex min-h-10 min-w-12 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  replay.speed === s
                    ? "border-accent/60 bg-accent/10 text-foreground"
                    : "border-hairline bg-surface-2 text-muted hover:bg-surface-3"
                }`}
              >
                {s}×
              </button>
            ))}
            <span className="ml-auto text-xs tabular-nums text-muted">
              {replay.done ? "Replay finished" : `${formatElapsed(replay.pos)} into the recording`}
            </span>
          </div>
          <button type="button" onClick={onStopReplay} className={BTN_SECONDARY}>
            {replay.done ? "Back to the live lab" : "Stop the replay"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={onStart}
              disabled={running || busy}
              className={BTN_PRIMARY}
            >
              {running ? "A cycle is running…" : "Run one improvement cycle"}
            </button>
            {recorded ? (
              <button
                type="button"
                onClick={onStartReplay}
                disabled={running}
                className={BTN_SECONDARY}
              >
                Watch a recorded cycle
              </button>
            ) : null}
          </div>

          {startNote ? (
            <div
              role={startNote.kind === "error" || startNote.kind === "limit" ? "alert" : "status"}
              className={`rounded-lg border p-3 text-sm ${NOTE_STYLE[startNote.kind]}`}
            >
              <p>{startNote.text}</p>
              {startNote.kind === "error" ? (
                <button type="button" onClick={onStart} className={`${BTN_SECONDARY} mt-2`}>
                  Try again
                </button>
              ) : null}
              {startNote.kind === "limit" && recorded ? (
                <button type="button" onClick={onStartReplay} className={`${BTN_SECONDARY} mt-2`}>
                  Watch the recorded cycle instead
                </button>
              ) : null}
            </div>
          ) : null}

          {pollError ? (
            <div
              role="alert"
              className="rounded-lg border border-hue-red/30 bg-hue-red/10 p-3 text-sm text-hue-red"
            >
              <p>{pollError}</p>
              <button type="button" onClick={onRetryWatch} className={`${BTN_SECONDARY} mt-2`}>
                Retry
              </button>
            </div>
          ) : null}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2 border-t border-hairline pt-3">
        {models && (models.team || models.coach || models.judge) ? (
          <p className="text-xs text-muted">
            Models in use:
            {models.team ? ` team ${models.team}` : ""}
            {models.coach ? `${models.team ? "," : ""} coach ${models.coach}` : ""}
            {models.judge ? `${models.team || models.coach ? "," : ""} judge ${models.judge}` : ""}
          </p>
        ) : null}
        {!replay ? (
          confirmReset ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Reset the lab to a fresh generation 0? Earlier history is archived.</span>
              <button
                type="button"
                disabled={running || busy}
                onClick={() => {
                  setConfirmReset(false);
                  onReset();
                }}
                className={BTN_SECONDARY}
              >
                Yes, reset
              </button>
              <button type="button" onClick={() => setConfirmReset(false)} className={BTN_LINK}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={running || busy}
              onClick={() => setConfirmReset(true)}
              className={`${BTN_LINK} w-fit`}
            >
              Reset lab (for the presenter)
            </button>
          )
        ) : null}
      </div>
    </Panel>
  );
}

/** "What just happened": the backend's plain-English summary, or what Start will do. */
export function WhatHappened({
  cycle,
  running,
  state,
}: {
  cycle: CycleBody | null;
  running: boolean;
  state: LabState;
}) {
  const last = cycle?.events[cycle.events.length - 1];
  return (
    <Panel title="What just happened" hue="green">
      {cycle ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {running ? (
              <span aria-hidden className="h-2 w-2 animate-pulse-soft rounded-full bg-accent" />
            ) : null}
            {running ? phaseWords(cycle.phase) : cycle.status === "failed" ? "The cycle stopped" : "Cycle finished"}
            <span className="text-xs font-normal tabular-nums text-muted">
              {formatElapsed(cycle.elapsed_ms)}
            </span>
          </p>
          {cycle.summary ? (
            <p className="text-sm leading-relaxed text-foreground/90">{cycle.summary}</p>
          ) : last ? (
            <p className="text-sm leading-relaxed text-muted">Latest step: {last.message}</p>
          ) : (
            <p className="text-sm text-muted">The lab is warming up.</p>
          )}
          {cycle.status === "failed" && cycle.error ? (
            <p className="rounded-lg border border-hue-red/30 bg-hue-red/10 p-3 text-sm text-hue-red">
              Something went wrong: {cycle.error} Nothing was changed. You can try again.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-sm text-muted">
          <p className="text-foreground/90">
            Nothing is running. If you press Start, this is what happens:
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              The team answers {state.cases.train.length} training emails with the current
              playbook, and the Evaluator scores each reply.
            </li>
            <li>The Coach reads only the mistakes and proposes a better playbook.</li>
            <li>
              The new playbook is tested on {state.cases.heldout.length} held-out emails the coach
              never saw.
            </li>
            <li>You decide: promote it, reject it, or roll back.</li>
          </ol>
        </div>
      )}
    </Panel>
  );
}
