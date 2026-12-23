"use client";

import type { ReactNode } from "react";

import { Term } from "@/components/term";

import { agoWords, clockOffset, statusSentence } from "./board-logic";
import { parseTime, runElapsedMs, type MissionRun, type MissionTask } from "./helpers";
import { StepDots } from "./step-dots";

/**
 * The first thing on the board: one plain sentence about where the mission
 * is, a dot for every step, the real time, and the buttons for the whole mission.
 */
export function StatusLine({
  run,
  tasks,
  nowMs,
  onOpenStep,
  actions,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
  onOpenStep: (taskId: string) => void;
  actions: ReactNode;
}) {
  const elapsed = runElapsedMs({ ...run, tasks }, nowMs);
  const tokens = tasks.reduce((s, t) => s + (t.tokens_in ?? 0) + (t.tokens_out ?? 0), 0);
  const ended = run.status === "done" || run.status === "done_with_issues" || run.status === "failed";
  const stale = !ended && elapsed != null && elapsed > 3_600_000;
  const tone =
    run.status === "done"
      ? "text-hue-green"
      : run.status === "failed"
        ? "text-hue-red"
        : run.status === "awaiting_approval" || run.status === "done_with_issues"
          ? "text-hue-amber"
          : "text-foreground";
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
      <div className="min-w-0 flex-1">
        <p
          role="status"
          aria-live="polite"
          className={`font-display text-[26px] font-normal leading-[1.1] [text-wrap:balance] sm:text-[30px] ${tone}`}
        >
          {statusSentence(run, tasks, nowMs)}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
          <StepDots tasks={tasks} onOpen={onOpenStep} />
          <p className="text-[13px] tabular-nums text-muted">
            {stale ? (
              <>Started {agoWords(parseTime(run.created_at), nowMs)}</>
            ) : elapsed != null ? (
              <>
                {ended ? "Took" : "Time"} <span className="text-foreground">{clockOffset(elapsed)}</span>
              </>
            ) : null}
            {tokens > 0 ? (
              <>
                <span className="whitespace-nowrap">{elapsed != null ? <span aria-hidden className="mx-2 text-white/25">|</span> : null}
                  {tokens.toLocaleString("en-US")} <Term k="tokens">tokens</Term>, free
                </span>
              </>
            ) : null}
          </p>
        </div>
      </div>
      <div className="flex w-full shrink-0 flex-wrap items-center gap-2 xl:w-auto">{actions}</div>
    </div>
  );
}
