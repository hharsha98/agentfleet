"use client";

import { Panel } from "@/components/dash/panel";

import { percentUsed } from "./lab-logic";
import type { CycleBudget, LabLimits } from "./types";

function Meter({
  label,
  used,
  max,
  unit,
}: {
  label: string;
  used: number;
  max: number;
  unit: string;
}) {
  const pct = percentUsed(used, max);
  const hot = pct >= 80;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted">{label}</span>
        <span className="text-xs tabular-nums">
          {used.toLocaleString("en-GB")} <span className="text-muted">of</span>{" "}
          {max.toLocaleString("en-GB")} {unit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(used, max)}
        className="h-1.5 overflow-hidden rounded-full bg-surface-3"
      >
        <div
          className={`h-full w-full origin-left rounded-full transition-transform duration-500 motion-reduce:transition-none ${hot ? "bg-hue-amber" : "bg-accent"}`}
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
    </div>
  );
}

/** Real usage of the current cycle against its hard limits, plus the daily cap. */
export function BudgetMeter({
  budget,
  limits,
  recorded,
}: {
  budget: CycleBudget | null;
  limits: LabLimits;
  recorded?: boolean;
}) {
  return (
    <Panel
      title="Budget"
      description="Every cycle has hard limits, so it can never run away."
      hue="green"
    >
      <div className="flex flex-col gap-4">
        {budget ? (
          <>
            <Meter label="Model calls" used={budget.calls} max={budget.max_calls} unit="calls" />
            <Meter label="Tokens" used={budget.tokens} max={budget.max_tokens} unit="tokens" />
            <Meter
              label="Time"
              used={Math.round(budget.seconds)}
              max={budget.max_seconds}
              unit="s"
            />
            {recorded ? <p className="text-xs text-muted">Totals of the recorded run.</p> : null}
          </>
        ) : (
          <p className="text-sm text-muted">
            Limits per cycle: {limits.max_calls} model calls,{" "}
            {limits.max_tokens.toLocaleString("en-GB")} tokens, {limits.max_seconds} seconds. Usage
            shows here while a cycle runs.
          </p>
        )}
        <p className="border-t border-hairline pt-3 text-sm">
          <span className="text-muted">Cycles today:</span>{" "}
          <span className="tabular-nums">
            {limits.cycles_today} of {limits.cycles_per_day}
          </span>
        </p>
      </div>
    </Panel>
  );
}
