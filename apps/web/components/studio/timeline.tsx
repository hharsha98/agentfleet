"use client";

// The live step timeline and the strip above it. Everything shown here comes
// from real stream frames: a step appears when its tool_call frame arrives,
// finishes when its tool_result arrives, and shows the real elapsed time.
// Tool steps open to show what the tool returned, and light up together with
// the sources they found (see components/results/source-match.ts).

import { useState } from "react";

import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { stepDuration, stepIcon, stepLabel, stepSummary, statusWord } from "@/components/results/step-view";
import type { LinkedHighlight } from "@/components/results/use-linked-highlight";

import styles from "./studio.module.css";
import { formatDuration } from "./tool-meta";
import type { RunMode, RunStatus, Step } from "./use-studio-run";

function StatusDot({ step }: { step: Step }) {
  const amber = step.kind === "notice" || step.kind === "guard";
  if (step.status === "running") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-accent/10 text-accent">
        <span className={styles.spinner} role="img" aria-label="Running" />
      </span>
    );
  }
  if (step.status === "failed") {
    return (
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hue-red/40 bg-hue-red/10 text-sm font-semibold text-hue-red"
        role="img"
        aria-label="Failed"
      >
        !
      </span>
    );
  }
  if (amber) {
    return (
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hue-amber/40 bg-hue-amber/10 text-hue-amber"
        role="img"
        aria-label="Notice"
      >
        <Icon name="activity" className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hue-green/40 bg-hue-green/10 text-hue-green"
      role="img"
      aria-label="Done"
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

export function StepTimeline({
  steps,
  mode,
  link,
  nowMs,
}: {
  steps: Step[];
  mode: RunMode;
  link?: LinkedHighlight;
  /** The run's own clock in ms, so a running step shows real elapsed time. */
  nowMs?: number;
}) {
  const [openId, setOpenId] = useState<number | null>(null);
  if (steps.length === 0) return null;
  return (
    <ol className="m-0 list-none p-0" aria-label="What the agent is doing">
      {steps.map((s) => {
        const amber = s.kind === "notice" || s.kind === "guard";
        const duration = mode === "history" ? null : stepDuration(s, nowMs);
        const summary = s.status === "running" ? undefined : stepSummary(s);
        const active = link?.stepActive(s.id) ?? false;
        const canOpen = s.kind === "tool";
        const isOpen = openId === s.id;
        const body = (
          <>
            <span className={`flex items-start gap-1.5 text-sm ${amber ? "text-hue-amber" : "text-foreground"}`}>
              <span className={`mt-0.5 ${amber ? "text-hue-amber" : "text-muted"}`}>
                <Icon name={stepIcon(s)} className="h-3.5 w-3.5 shrink-0" />
              </span>
              <span className="min-w-0 break-words text-left">{stepLabel(s)}</span>
            </span>
            {summary ? <span className="mt-0.5 block break-words pl-5 text-left text-xs text-muted">{summary}</span> : null}
          </>
        );
        return (
          <li
            key={s.id}
            className={`${styles.stepIn} relative flex gap-3 pb-4 last:pb-0 after:absolute after:bottom-0 after:left-[13px] after:top-8 after:w-px after:bg-hairline last:after:hidden`}
          >
            <StatusDot step={s} />
            <div className="min-w-0 flex-1 pt-0.5">
              {canOpen ? (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`timeline-detail-${s.id}`}
                  onClick={() => setOpenId(isOpen ? null : s.id)}
                  onMouseEnter={() => link?.hoverStep(s.id)}
                  onMouseLeave={() => link?.hoverStep(null)}
                  onFocus={() => link?.hoverStep(s.id)}
                  onBlur={() => link?.hoverStep(null)}
                  className={cx(
                    "kit-t kit-focus -mx-2 -my-1 block w-[calc(100%+1rem)] rounded-lg border px-2 py-1 text-left",
                    active ? "border-accent bg-accent/10" : "border-transparent hover:bg-white/[0.03]",
                  )}
                >
                  <span className="sr-only">{statusWord(s)}. </span>
                  {body}
                </button>
              ) : (
                <div>{body}</div>
              )}
              {isOpen ? (
                <div
                  id={`timeline-detail-${s.id}`}
                  role="region"
                  aria-label={`Details of: ${stepLabel(s)}`}
                  className="kit-fade-in mt-2 rounded-lg border border-hairline bg-surface-0 p-3"
                >
                  <p className="text-xs font-medium text-muted">What it found</p>
                  {s.preview ? (
                    <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-foreground/90">
                      {s.preview}
                    </pre>
                  ) : (
                    <p className="mt-1 text-sm text-muted">
                      {s.status === "running" ? "Still working. The result shows here when it arrives." : "This step did not return any text."}
                    </p>
                  )}
                </div>
              ) : null}
            </div>
            {duration ? (
              // A ticking time is not read out; the final time is.
              <span
                aria-hidden={s.status === "running" || undefined}
                className="shrink-0 pt-1 text-[11px] tabular-nums text-muted"
              >
                {duration}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function RunStrip({
  status,
  elapsedMs,
  steps,
  sources,
}: {
  status: RunStatus;
  elapsedMs: number;
  steps: number;
  sources: number;
}) {
  const label =
    status === "running"
      ? "Working"
      : status === "done"
        ? "Finished"
        : status === "stopped"
          ? "Stopped"
          : status === "error"
            ? "Stopped by an error"
            : "Ready";
  return (
    <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-hairline bg-hairline text-center">
      <div className="bg-surface-1 px-3 py-2.5">
        <p className="text-lg font-semibold tabular-nums">{formatDuration(elapsedMs)}</p>
        <p className="text-[11px] text-muted">{label}</p>
      </div>
      <div className="bg-surface-1 px-3 py-2.5">
        <p className="text-lg font-semibold tabular-nums">{steps}</p>
        <p className="text-[11px] text-muted">{steps === 1 ? "step" : "steps"}</p>
      </div>
      <div className="bg-surface-1 px-3 py-2.5">
        <p className="text-lg font-semibold tabular-nums">{sources}</p>
        <p className="text-[11px] text-muted">{sources === 1 ? "source" : "sources"}</p>
      </div>
    </div>
  );
}

/** The subtle finish check: draws itself once, static under reduced motion. */
export function FinishCheck() {
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hue-green/40 bg-hue-green/10 text-hue-green"
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <path className={styles.checkPath} d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
