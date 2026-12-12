"use client";

import { compactNumber } from "@/components/dash/format";

import { formatUsd, type UsageToday } from "./logic";

/** Hero of the Usage page: what today has cost, big, with tokens and messages beside it. */
export function HeroStats({ today }: { today: UsageToday }) {
  const quiet = today.messages === 0;
  return (
    <section aria-label="Today" className="af-card rounded-xl bg-surface-1 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-semibold">Today</h2>
        <p className="text-xs text-muted">Today means since 00:00 UTC.</p>
      </div>

      <div className="mt-3 grid gap-5 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-end">
        <div>
          <p className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{formatUsd(today.cost_usd)}</p>
          <p className="mt-1 text-sm text-muted">Modeled cost (list price)</p>
          {today.cost_usd === 0 && !quiet && today.unpriced_messages === 0 ? (
            <p className="mt-0.5 text-xs text-muted">Free models have no list price.</p>
          ) : null}
        </div>
        <div>
          <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{today.tokens.toLocaleString("en-US")}</p>
          <p className="mt-1 text-sm text-muted">Tokens</p>
        </div>
        <div>
          <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{compactNumber(today.messages)}</p>
          <p className="mt-1 text-sm text-muted">Messages</p>
        </div>
      </div>

      {quiet ? (
        <p className="mt-4 text-[13px] text-muted">No agent replies yet today. Chat with an agent and this fills in.</p>
      ) : null}
      {today.unpriced_messages > 0 ? (
        <p className="mt-4 text-[13px] text-warn-soft">
          <span className="tabular-nums">{today.unpriced_messages.toLocaleString("en-US")}</span>{" "}
          {today.unpriced_messages === 1 ? "message used a model" : "messages used models"} without a known price, so the
          cost above may be too low.
        </p>
      ) : null}
    </section>
  );
}
