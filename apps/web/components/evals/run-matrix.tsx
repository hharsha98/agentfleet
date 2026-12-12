"use client";

import { Button, ElapsedTime, LinkButton, StatusPill } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import {
  checkKindLabel,
  clip,
  countFailed,
  countFinished,
  countPassed,
  formatDuration,
  type CheckResult,
  type MatrixRow,
  type MatrixState,
  type RowStatus,
} from "./logic";

const ROW_BORDER: Record<RowStatus, string> = {
  queued: "border-hairline",
  running: "border-accent/45",
  passed: "border-hue-green/30",
  failed: "border-hue-red/35",
};

const SEGMENT: Record<RowStatus, string> = {
  queued: "bg-white/10",
  running: "bg-accent",
  passed: "bg-hue-green",
  failed: "bg-hue-red",
};

function CheckChip({ check }: { check: CheckResult }) {
  return (
    <li
      className={cx(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs",
        check.passed
          ? "border-hue-green/35 bg-hue-green/10 text-ok-soft"
          : "border-hue-red/40 bg-hue-red/10 text-danger-soft",
      )}
    >
      <Icon name={check.passed ? "check" : "x"} className="h-3 w-3 shrink-0" />
      <span className="truncate" title={check.text}>
        {checkKindLabel(check.kind)}
        {check.kind === "judge" ? "" : `: ${check.text}`}
      </span>
      <span className="sr-only">{check.passed ? " (passed)" : " (failed)"}</span>
    </li>
  );
}

function StoredChip({ label, ok }: { label: string; ok: boolean }) {
  return (
    <li
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs",
        ok ? "border-hue-green/35 bg-hue-green/10 text-ok-soft" : "border-hue-red/40 bg-hue-red/10 text-danger-soft",
      )}
    >
      <Icon name={ok ? "check" : "x"} className="h-3 w-3 shrink-0" />
      {label}
      <span className="sr-only">{ok ? " (passed)" : " (failed)"}</span>
    </li>
  );
}

function RowStatusPill({ row, waiting }: { row: MatrixRow; waiting: boolean }) {
  if (row.status === "passed") return <StatusPill status="done" label="Passed" />;
  if (row.status === "failed") return <StatusPill status="failed" label="Failed" />;
  if (row.status === "running") return <StatusPill status="running" />;
  if (waiting) return <StatusPill status="idle" label="Waiting" />;
  return <StatusPill status="queued" />;
}

export function ResultRow({ row, index, waiting = false }: { row: MatrixRow; index: number; waiting?: boolean }) {
  const finished = row.status === "passed" || row.status === "failed";
  const stored = row.stored;
  return (
    <li className={cx("kit-t rounded-xl border bg-surface-0 p-3.5", ROW_BORDER[row.status])}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2.5">
          {/* Re-keyed on status so the pop animation plays when a case finishes. */}
          <span key={row.status} className={finished ? "kit-pop-in" : undefined}>
            <RowStatusPill row={row} waiting={waiting} />
          </span>
          <span className="text-xs font-medium tabular-nums text-muted">Case {index + 1}</span>
        </div>
        <span className="text-xs tabular-nums text-muted">
          {row.status === "running" && row.startedAt !== undefined ? (
            <ElapsedTime startedAt={row.startedAt} />
          ) : row.durationMs !== undefined ? (
            formatDuration(row.durationMs)
          ) : null}
        </span>
      </div>

      <p className="mt-2 text-sm leading-snug" title={row.input}>
        {clip(row.input, 200)}
      </p>

      {row.checks.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Checks">
          {row.checks.map((c, i) => (
            <CheckChip key={`${c.kind}-${c.text}-${i}`} check={c} />
          ))}
        </ul>
      )}

      {stored && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Checks">
          {stored.contains !== null && <StoredChip label="Required words" ok={stored.contains} />}
          {stored.forbidden !== null && <StoredChip label="Forbidden words" ok={stored.forbidden} />}
          {stored.judge !== null && <StoredChip label="Judge" ok={stored.judge} />}
        </ul>
      )}

      {stored?.judgeReason && <p className="mt-2 text-[13px] leading-snug text-muted">{stored.judgeReason}</p>}

      {finished && (
        <details className="mt-2.5" open={row.status === "failed" && row.excerpt.length > 0}>
          <summary className="kit-focus inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md text-xs text-muted hover:text-foreground sm:min-h-0">
            Answer excerpt
          </summary>
          {row.excerpt ? (
            <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface-1 p-3 font-mono text-xs leading-relaxed text-foreground">
              {row.excerpt}
            </pre>
          ) : (
            <p className="mt-1.5 text-xs text-muted">The agent sent no text.</p>
          )}
        </details>
      )}
    </li>
  );
}

type RunMatrixProps = {
  state: MatrixState;
  onRetry: () => void;
  onRunAgain: () => void;
  onAddCase: () => void;
};

export function RunMatrix({ state, onRetry, onRunAgain, onAddCase }: RunMatrixProps) {
  const total = Math.max(state.total, state.rows.length);
  const finished = countFinished(state.rows);
  const passed = countPassed(state.rows);
  const failed = countFailed(state.rows);
  const waiting = state.mode === "waiting";
  const live = state.phase === "connecting" || state.phase === "running" || state.phase === "waiting";

  const announcement =
    state.phase === "finished"
      ? `Run finished. ${passed} of ${total} cases passed.`
      : state.phase === "error"
        ? "The run stopped."
        : waiting
          ? "Running all cases. Results will appear when they are done."
          : `${finished} of ${total} cases finished, ${passed} passed.`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <p className="tabular-nums">
            <span className="text-4xl font-semibold">{passed}</span>
            <span className="text-2xl text-muted"> / {total}</span>
            <span className="ml-2 text-sm text-muted">passed{live ? " so far" : ""}</span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted">
            {waiting && live
              ? "Waiting for the full run to finish"
              : `${finished} of ${total} finished${failed > 0 ? `, ${failed} failed` : ""}`}
          </p>
        </div>
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Icon name="timer" className="h-4 w-4" />
          <ElapsedTime startedAt={state.startedAt} endedAt={state.endedAt} />
        </p>
      </div>

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* One block per case. Colour changes only when a real event arrives. */}
      <div className="mt-3 flex gap-1" aria-hidden>
        {state.rows.map((r, i) => (
          <span key={`${r.caseId}-${i}`} className={cx("kit-t h-1.5 flex-1 rounded-full", SEGMENT[r.status])} />
        ))}
      </div>

      {state.phase === "connecting" && <p className="mt-3 text-sm text-muted">Connecting to the run.</p>}
      {waiting && live && (
        <p className="mt-3 text-sm text-muted">
          This server does not send live progress, so every case shows as waiting. Results appear all at once when
          the run is done.
        </p>
      )}

      {state.phase === "error" && (
        <div role="alert" className="mt-4 rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
          <p className="flex items-start gap-2 text-sm">
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
            {state.message ?? "The run stopped because something went wrong."}
          </p>
          {finished > 0 && (
            <p className="mt-1.5 text-[13px] text-muted">
              The cases that finished are shown below. This run may not be saved in the history.
            </p>
          )}
          <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}

      <ol className="mt-4 space-y-3">
        {state.rows.map((r, i) => (
          <ResultRow key={`${r.caseId}-${i}`} row={r} index={i} waiting={waiting && live} />
        ))}
      </ol>

      {state.phase === "finished" && (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="text-sm font-medium">Try next</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" icon="refresh" onClick={onRunAgain}>
              Run again
            </Button>
            <Button variant="secondary" icon="plus" onClick={onAddCase}>
              Add another case
            </Button>
            <LinkButton variant="ghost" href="/agents" iconRight="arrow-right">
              Edit the agent
            </LinkButton>
          </div>
          <p className="mt-2 text-xs text-muted">This run is saved in the history below.</p>
        </div>
      )}
    </div>
  );
}
