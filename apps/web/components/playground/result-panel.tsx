"use client";

import { Icon } from "@/components/landing/icons";
import { Button, CopyButton, ElapsedTime, StatusPill } from "@/components/kit";
import { formatMoney } from "@/components/dash/format";

import { modelLabel, wordCount, type Usage } from "./compare";

export type VariantRun = {
  output: string;
  usage: Usage | null;
  error: string | null;
  loading: boolean;
  /** Date.now() when the call started. Only used to show real elapsed time while waiting. */
  startedAt: number | null;
};

export const EMPTY_RUN: VariantRun = {
  output: "",
  usage: null,
  error: null,
  loading: false,
  startedAt: null,
};

export function ResultPanel({
  label,
  model,
  run,
  picked,
  onRetry,
}: {
  label: "A" | "B";
  model: string;
  run: VariantRun;
  picked: boolean;
  onRetry: () => void;
}) {
  const state = run.loading ? "running" : run.error ? "failed" : run.output ? "done" : "not-run";
  const { usage } = run;
  return (
    <section
      aria-label={`Answer ${label}`}
      className={`flex flex-col gap-3 rounded-xl border bg-surface-1 p-4 sm:p-5 ${picked ? "border-accent" : "border-hairline"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight">Answer {label}</h3>
          <p className="truncate text-[13px] text-muted">{model ? modelLabel(model) : "No model picked"}</p>
        </div>
        <div className="flex items-center gap-2">
          {picked ? <StatusPill status="done" label="Your pick" /> : null}
          <StatusPill status={state} />
        </div>
      </div>

      <div
        aria-live="polite"
        className="min-h-[8rem] whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface-0/50 px-3 py-2.5 text-sm leading-relaxed"
      >
        {run.loading ? (
          <span className="text-muted">
            Waiting for the model.{" "}
            <span className="text-foreground">{run.startedAt ? <ElapsedTime startedAt={run.startedAt} /> : null}</span>
          </span>
        ) : run.error ? (
          <span className="flex items-start gap-2 text-danger-soft">
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
            {run.error}
          </span>
        ) : run.output ? (
          run.output
        ) : (
          <span className="text-muted">No output yet.</span>
        )}
      </div>

      {usage && !run.error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
          <dl data-testid="result-usage" className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted">
            <div className="flex items-baseline gap-1">
              <dt>Tokens in</dt>
              <dd className="text-foreground">{usage.tokens_in}</dd>
            </div>
            <div className="flex items-baseline gap-1">
              <dt>out</dt>
              <dd className="text-foreground">{usage.tokens_out}</dd>
            </div>
            <div className="flex items-baseline gap-1">
              <dt>Time</dt>
              <dd className="text-foreground">{usage.latency_ms} ms</dd>
            </div>
            <div className="flex items-baseline gap-1">
              <dt>Cost</dt>
              <dd className="text-foreground">{formatMoney(usage.cost_usd)}</dd>
            </div>
            <div className="flex items-baseline gap-1">
              <dd className="text-foreground">{wordCount(run.output)}</dd>
              <dt>words</dt>
            </div>
          </dl>
          <CopyButton text={run.output} label="Copy answer" />
        </div>
      ) : null}
      {run.error && !run.loading ? (
        <div>
          <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
            Retry {label}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
