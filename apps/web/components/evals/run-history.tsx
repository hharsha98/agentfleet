"use client";

import { useEffect, useState } from "react";

import { BarChart } from "@/components/dash/bar-chart";
import { Button, Drawer, Skeleton, StatusPill } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import { getRun } from "./api";
import {
  gradeOf,
  passRate,
  percentLabel,
  realRunsOldestFirst,
  rowsFromStored,
  type Grade,
  type RunDetail,
  type RunSummary,
} from "./logic";
import { ResultRow } from "./run-matrix";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "Unknown date"
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const GRADE_LOOK: Record<Grade, { icon: "check" | "x" | "minus"; tile: string; text: string }> = {
  perfect: { icon: "check", tile: "border-hue-green/35 bg-hue-green/12 text-ok-soft", text: "text-ok-soft" },
  partial: { icon: "minus", tile: "border-hue-amber/35 bg-hue-amber/12 text-warn-soft", text: "text-warn-soft" },
  none: { icon: "x", tile: "border-hue-red/40 bg-hue-red/15 text-danger-soft", text: "text-danger-soft" },
  empty: { icon: "minus", tile: "border-dashed border-white/25 text-muted", text: "text-muted" },
};

type DetailState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "done"; run: RunDetail };

function RunDetailBody({ agentId, runId }: { agentId: string; runId: string }) {
  const [state, setState] = useState<DetailState>({ phase: "loading" });

  async function load() {
    const res = await getRun(agentId, runId);
    setState(res.ok ? { phase: "done", run: res.value } : { phase: "error", message: res.message });
  }

  useEffect(() => {
    // load() only sets state after `await` resolves: the fetch-on-mount idiom.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, runId]);

  if (state.phase === "loading") {
    return (
      <div aria-busy="true" className="space-y-3">
        <Skeleton height={56} className="rounded-xl" />
        <Skeleton height={110} className="rounded-xl" />
        <Skeleton height={110} className="rounded-xl" />
      </div>
    );
  }
  if (state.phase === "error") {
    return (
      <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          {state.message}
        </p>
        <Button
          className="mt-3"
          variant="secondary"
          size="sm"
          icon="refresh"
          onClick={() => {
            setState({ phase: "loading" });
            void load();
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  const run = state.run;
  const rate = passRate(run.passed, run.total);
  const rows = rowsFromStored(run.results);
  return (
    <div>
      {run.sample && (
        <p className="mb-3 flex items-start gap-2 rounded-lg border border-hue-amber/35 bg-hue-amber/10 p-3 text-[13px] leading-snug">
          <Icon name="flask" className="mt-0.5 h-4 w-4 shrink-0 text-warn-soft" />
          This is a sample run, invented for the demo. It is not a result for your agent.
        </p>
      )}
      <p className="tabular-nums">
        <span className="text-3xl font-semibold">{run.passed}</span>
        <span className="text-xl text-muted"> / {run.total}</span>
        <span className="ml-2 text-sm text-muted">passed ({percentLabel(rate)})</span>
      </p>
      <p className="mt-1 text-xs text-muted">{formatWhen(run.created_at)}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted">This run has no case results.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {rows.map((r, i) => (
            <ResultRow key={`${r.caseId}-${i}`} row={r} index={i} />
          ))}
        </ol>
      )}
    </div>
  );
}

type RunHistoryProps = {
  agentId: string;
  runs: RunSummary[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
};

export function RunHistory({ agentId, runs, loading, error, onRetry }: RunHistoryProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const real = realRunsOldestFirst(runs);

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-2">
        <Skeleton height={52} className="rounded-xl" />
        <Skeleton height={52} className="rounded-xl" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          {error}
        </p>
        <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }
  if (runs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/20 px-4 py-6 text-center">
        <p className="text-sm font-medium">No runs yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Press Run evals above. Each run is saved here.</p>
      </div>
    );
  }

  const chartData = real.map((r) => {
    const pct = Math.round((passRate(r.passed, r.total) ?? 0) * 100);
    return {
      label: new Date(r.created_at).toLocaleDateString(undefined, { month: "numeric", day: "numeric" }),
      value: pct,
      tooltip: `${formatWhen(r.created_at)}: ${r.passed} of ${r.total} passed (${pct}%)`,
    };
  });

  return (
    <div>
      {real.length >= 2 && (
        <div className="mb-4">
          <p className="mb-1.5 text-xs text-muted">Pass rate per run, oldest to newest</p>
          <BarChart
            data={chartData}
            hue="green"
            title="Pass rate per run"
            desc="Share of cases that passed in each real run, oldest to newest."
            height={96}
            valueFormatter={(v) => `${v}%`}
          />
        </div>
      )}

      <ul className="space-y-2">
        {runs.map((r) => {
          const grade = gradeOf(r.passed, r.total);
          const look = GRADE_LOOK[grade];
          const rate = passRate(r.passed, r.total);
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setOpenId(r.id)}
                className="kit-t kit-focus flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-hairline bg-surface-0 px-3.5 py-2.5 text-left hover:border-white/25"
              >
                <span
                  aria-hidden
                  className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border", look.tile)}
                >
                  <Icon name={look.icon} className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={cx("text-sm font-semibold tabular-nums", look.text)}>
                      {r.total > 0 ? `${r.passed} of ${r.total} passed` : "No cases"}
                    </span>
                    {rate !== null && <span className="text-xs tabular-nums text-muted">{percentLabel(rate)}</span>}
                    {r.sample && <StatusPill status="sample" />}
                  </span>
                  <span className="block text-xs text-muted">{formatWhen(r.created_at)}</span>
                </span>
                <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-muted" />
                <span className="sr-only">Open details</span>
              </button>
            </li>
          );
        })}
      </ul>

      <Drawer
        open={openId !== null}
        onClose={() => setOpenId(null)}
        title="Run details"
        description="Every case from this run."
      >
        {openId !== null && <RunDetailBody key={openId} agentId={agentId} runId={openId} />}
      </Drawer>
    </div>
  );
}
