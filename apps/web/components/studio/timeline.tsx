"use client";

// The live step timeline and the strip above it. Everything shown here comes
// from real stream frames: a step appears when its tool_call frame arrives,
// finishes when its tool_result arrives, and shows the real elapsed time.

import { Icon, type IconName } from "@/components/landing/icons";

import styles from "./studio.module.css";
import { formatDuration, toolKind, type ToolKind } from "./tool-meta";
import type { RunMode, RunStatus, Step } from "./use-studio-run";

const KIND_ICON: Record<ToolKind, IconName> = {
  youtube: "play",
  search: "search",
  page: "globe",
  docs: "file-text",
  sql: "database",
  other: "plug",
};

function StepIcon({ step }: { step: Step }) {
  const name: IconName =
    step.kind === "write"
      ? "sparkle"
      : step.kind === "notice" || step.kind === "guard"
        ? "activity"
        : KIND_ICON[toolKind(step.tool ?? "")];
  return <Icon name={name} className="h-3.5 w-3.5 shrink-0" />;
}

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

export function StepTimeline({ steps, mode }: { steps: Step[]; mode: RunMode }) {
  if (steps.length === 0) return null;
  return (
    <ol className="m-0 list-none p-0" aria-label="What the agent is doing">
      {steps.map((s) => {
        const amber = s.kind === "notice" || s.kind === "guard";
        const duration =
          mode !== "history" && s.endedAt !== undefined && s.kind === "tool"
            ? formatDuration(s.endedAt - s.startedAt)
            : null;
        return (
          <li
            key={s.id}
            className={`${styles.stepIn} relative flex gap-3 pb-4 last:pb-0 after:absolute after:bottom-0 after:left-[13px] after:top-8 after:w-px after:bg-hairline last:after:hidden`}
          >
            <StatusDot step={s} />
            <div className="min-w-0 flex-1 pt-0.5">
              <p className={`flex items-start gap-1.5 text-sm ${amber ? "text-hue-amber" : "text-foreground"}`}>
                <span className={`mt-0.5 ${amber ? "text-hue-amber" : "text-muted"}`}>
                  <StepIcon step={s} />
                </span>
                <span className="min-w-0 break-words">{s.label}</span>
              </p>
              {s.summary && (
                <p className="mt-0.5 break-words pl-5 text-xs text-muted">{s.summary}</p>
              )}
            </div>
            {duration && (
              <span className="shrink-0 pt-1 font-mono text-[11px] text-muted">{duration}</span>
            )}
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
        <p className="font-mono text-lg font-semibold tabular-nums">{formatDuration(elapsedMs)}</p>
        <p className="text-[11px] text-muted">{label}</p>
      </div>
      <div className="bg-surface-1 px-3 py-2.5">
        <p className="font-mono text-lg font-semibold tabular-nums">{steps}</p>
        <p className="text-[11px] text-muted">{steps === 1 ? "step" : "steps"}</p>
      </div>
      <div className="bg-surface-1 px-3 py-2.5">
        <p className="font-mono text-lg font-semibold tabular-nums">{sources}</p>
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
