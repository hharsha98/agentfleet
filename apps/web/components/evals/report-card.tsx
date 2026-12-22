"use client";

// The report: one honest word for the grade, what changed since the last time,
// and the one thing to do next. The grade itself is in the picture above. Time
// and cost sit in a fold.

import Link from "next/link";

import { Button, LinkButton } from "@/components/kit";
import { RecordedTag } from "@/components/room";

import { changeSentence, verdictFor } from "./exam-logic";
import { countFailed, countPassed, formatDuration, type EvalAgent, type MatrixState } from "./logic";
import type { Report } from "./use-exam";

const TONE = { good: "text-ok-soft", mixed: "text-warn-soft", bad: "text-danger-soft" } as const;

export function ReportCard({
  agent,
  matrix,
  report,
  onAttack,
  onClose,
}: {
  agent: EvalAgent;
  matrix: MatrixState;
  report: Report;
  onAttack: () => void;
  onClose: () => void;
}) {
  const failed = countFailed(matrix.rows);
  const total = Math.max(matrix.total, matrix.rows.length);
  const verdict = verdictFor(countPassed(matrix.rows), total);
  const answering = matrix.rows.reduce((sum, r) => sum + (r.durationMs ?? 0), 0);
  const wall = matrix.endedAt && matrix.startedAt ? matrix.endedAt - matrix.startedAt : 0;

  return (
    <section aria-label="Report card" className="room-panel mb-6 overflow-hidden">
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className={`font-display text-[32px] leading-tight ${TONE[verdict.tone]}`}>{verdict.word}</p>
            {report.recordedAt ? <RecordedTag capturedAt={report.recordedAt} kind={report.sample ? "sample" : "recorded"} /> : null}
          </div>
          <p className="mt-1 text-[15px] text-muted">
            {failed === 0 ? "Every answer met its checks. " : `${failed} ${failed === 1 ? "answer" : "answers"} missed a check. `}
            {report.change ? changeSentence(report.change) : report.sample ? "This is an example made up for this page." : "This is the first grade to compare with."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {failed > 0 ? (
            <LinkButton icon="wand" href={`/agents/${agent.slug}`}>
              Fix the agent
            </LinkButton>
          ) : (
            <Button icon="shield" onClick={onAttack}>
              Try to trick it
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>

      <details className="border-t border-hairline px-5 py-2 text-[13px] text-muted sm:px-6">
        <summary className="kit-focus cursor-pointer rounded py-2 hover:text-foreground">Time and cost</summary>
        <dl className="grid gap-x-8 gap-y-2 pb-3 pt-2 sm:grid-cols-3">
          <div>
            <dt>Time the agent spent answering</dt>
            <dd className="text-foreground">{answering > 0 ? formatDuration(answering) : "Not recorded for this exam"}</dd>
          </div>
          <div>
            <dt>Time from start to finish</dt>
            <dd className="text-foreground">{wall > 0 ? formatDuration(wall) : "Not recorded for this exam"}</dd>
          </div>
          <div>
            <dt>Cost</dt>
            <dd className="text-foreground">
              Not priced one by one.{" "}
              <Link href="/usage" className="text-[var(--accent-soft)] underline underline-offset-2">
                See what your agents use
              </Link>
            </dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
