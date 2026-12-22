"use client";

// The answers. One card per question. A card turns over the moment its result
// arrives: a green check or a red cross, the agent's real answer, and in one
// sentence why it failed.

import { useState } from "react";

import { shortTitle } from "@/components/agents/agent-copy";
import { Icon } from "@/components/landing/icons";
import { plainText } from "@/lib/plain-text";

import styles from "./exam.module.css";
import { failureSentence } from "./exam-logic";
import { formatDuration, type MatrixRow, type MatrixState } from "./logic";
import type { Report } from "./use-exam";

function AnswerText({ text: raw }: { text: string }) {
  const text = plainText(raw);
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 4;
  if (!text.trim()) return <p className="text-[13px] italic text-muted">The agent sent back an empty answer.</p>;
  return (
    <div>
      <p className={`whitespace-pre-wrap break-words text-[13px] leading-relaxed text-foreground/90 ${open ? "" : "line-clamp-4"}`}>
        {text}
      </p>
      {long ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="kit-focus mt-1 rounded py-2 text-[13px] text-muted hover:text-foreground sm:py-0.5"
        >
          {open ? "Show less" : "Show the whole answer"}
        </button>
      ) : null}
    </div>
  );
}

function isMarked(row: MatrixRow): boolean {
  return row.status === "passed" || row.status === "failed";
}

function MarkCard({ row, index, report }: { row: MatrixRow; index: number; report: Report | null }) {
  const turned = isMarked(row);
  const passed = row.status === "passed";
  const reason = turned && !passed ? failureSentence(row.checks, row.stored ?? (report?.stored[row.caseId] ?? null), report?.stored[row.caseId]?.judgeReason) : "";
  const frontText = row.status === "running" ? "Answering..." : "Waiting for its turn";

  return (
    <div className={`${styles.flip} ${turned ? styles.turned : ""}`} data-status={row.status}>
      <div
        className={`${styles.face} ${styles.front} flex flex-col rounded-xl border border-hairline bg-surface-1 p-4`}
        aria-hidden={turned}
        inert={turned}
      >
        <p className="text-xs text-muted">Question {index + 1}</p>
        <p className="mt-1 text-[15px] font-medium leading-snug text-foreground">{shortTitle(row.input, 120)}</p>
        <p className="mt-auto flex items-center gap-2 pt-4 text-[13px] text-muted">
          {row.status === "running" ? <span className={`${styles.waitDot} inline-block h-2 w-2 rounded-full bg-[var(--room)]`} aria-hidden /> : null}
          <span role={row.status === "running" ? "status" : undefined}>{frontText}</span>
        </p>
      </div>
      <div
        className={`${styles.face} ${styles.back} flex flex-col rounded-xl border p-4 ${
          passed ? "border-hue-green/45 bg-hue-green/[0.07]" : "border-hue-red/45 bg-hue-red/[0.08]"
        }`}
        aria-hidden={!turned}
        inert={!turned}
      >
        <div className="flex items-start gap-2.5">
          <span
            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
              passed ? "bg-hue-green/25 text-ok-soft" : "bg-hue-red/25 text-danger-soft"
            }`}
          >
            <Icon name={passed ? "check" : "x"} className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className={`text-sm font-medium ${passed ? "text-ok-soft" : "text-danger-soft"}`}>
              Question {index + 1}: {passed ? "passed" : "failed"}
              {row.durationMs !== undefined ? <span className="font-normal text-muted">, {formatDuration(row.durationMs)}</span> : null}
            </p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">{shortTitle(row.input, 90)}</p>
          </div>
        </div>
        <div className="mt-3 border-t border-white/10 pt-3">
          <p className="mb-1 text-xs text-muted">The agent answered</p>
          <AnswerText text={row.excerpt} />
        </div>
        {reason ? <p className="mt-3 text-[13px] leading-snug text-danger-soft">{reason}</p> : null}
      </div>
    </div>
  );
}

export function Marking({ matrix, report }: { matrix: MatrixState; report: Report | null }) {
  // The picture above says why an exam stopped. Down here stand only the answers that were marked.
  const stopped = matrix.phase === "error";
  const rows = matrix.rows.map((row, index) => ({ row, index })).filter(({ row }) => !stopped || isMarked(row));
  if (rows.length === 0) return null;

  return (
    <div>
      <h2 className="text-xl font-semibold tracking-tight">What it answered</h2>
      <p className="mt-1 text-sm text-muted">
        {stopped
          ? "These were marked before the exam stopped."
          : matrix.mode === "waiting"
            ? "This server hands over all the marks at once, so the cards turn together at the end."
            : "A card turns over the moment its answer is marked."}
      </p>
      <ul className={`mt-4 grid gap-3 md:grid-cols-2 ${rows.length > 4 ? "xl:grid-cols-3" : ""}`} aria-label="The questions and their marks">
        {rows.map(({ row, index }) => (
          <li key={row.caseId || index} id={`answer-${index + 1}`} className="scroll-mt-24">
            <MarkCard row={row} index={index} report={report} />
          </li>
        ))}
      </ul>
    </div>
  );
}
