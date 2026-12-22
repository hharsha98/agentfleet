"use client";

// One bar per day. Every bar is a button: hover, focus or press it to read that
// day. Switch between tokens and cost, and between 7, 14 and 30 days.

import { useMemo, useState } from "react";

import { Segmented } from "@/components/kit";
import { Term } from "@/components/term";

import { dayFractions, daySentence, formatUsd, lastDays, shortDate, sumDays, type UsageDaily } from "./logic";

export type Metric = "tokens" | "cost";

export function DayChart({
  daily,
  days,
  onDays,
  metric,
  onMetric,
}: {
  daily: UsageDaily[];
  days: 7 | 14 | 30;
  onDays: (d: 7 | 14 | 30) => void;
  metric: Metric;
  onMetric: (m: Metric) => void;
}) {
  const rows = useMemo(() => lastDays(daily, days), [daily, days]);
  const fractions = useMemo(() => dayFractions(rows, metric), [rows, metric]);
  const total = useMemo(() => sumDays(rows), [rows]);
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  // A picked day that is not in this range (after switching to fewer days) falls back to the last day.
  const shown = rows.find((r) => r.date === hover) ?? rows.find((r) => r.date === picked) ?? rows[rows.length - 1] ?? null;
  const shownDate = shown?.date ?? null;
  const anyUse = rows.some((r) => r.tokens > 0 || r.cost_usd > 0);

  return (
    <div className="room-panel p-5 sm:p-6" data-tour="chart">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-medium text-foreground">Day by day</h3>
          <p className="mt-0.5 text-[13px] text-muted">Press a bar to read that day.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Segmented
            ariaLabel="Chart shows"
            value={metric}
            onChange={(v) => onMetric(v as Metric)}
            options={[
              { value: "tokens", label: "Tokens" },
              { value: "cost", label: "Cost" },
            ]}
          />
          <Segmented
            ariaLabel="How many days"
            value={String(days)}
            onChange={(v) => onDays(Number(v) as 7 | 14 | 30)}
            options={[
              { value: "7", label: "7 days" },
              { value: "14", label: "14 days" },
              { value: "30", label: "30 days" },
            ]}
          />
        </div>
      </div>

      {!anyUse ? (
        <div className="mt-6 rounded-xl border border-dashed border-white/15 px-4 py-10 text-center">
          <p className="text-sm font-medium text-foreground">No use in the last {days} days</p>
          <p className="mx-auto mt-1 max-w-xs text-[13px] text-muted">The bars appear once an agent answers a question.</p>
        </div>
      ) : (
        <>
          <p className="mt-5 min-h-[3.25rem] text-sm text-foreground" aria-live="polite">
            {shown ? (
              <>
                <span className="font-display text-[26px] leading-none">{shortDate(shown.date)}</span>
                <span className="ml-3 text-muted">
                  {shown.tokens.toLocaleString("en-US")} <Term k="tokens">tokens</Term>
                  {", "}
                  {shown.cost_usd > 0 ? formatUsd(shown.cost_usd) : "not priced"}
                </span>
              </>
            ) : null}
          </p>
          <div
            role="group"
            aria-label={`Daily ${metric === "tokens" ? "tokens" : "cost"}, last ${days} days`}
            className="mt-2 flex h-44 items-end gap-[3px] sm:gap-1.5"
            onPointerLeave={() => setHover(null)}
          >
            {rows.map((r, i) => {
              const on = r.date === shownDate;
              return (
                <button
                  key={r.date}
                  type="button"
                  aria-label={daySentence(r, metric)}
                  aria-pressed={picked === r.date}
                  onClick={() => setPicked((p) => (p === r.date ? null : r.date))}
                  onPointerEnter={() => setHover(r.date)}
                  onFocus={() => setHover(r.date)}
                  onBlur={() => setHover(null)}
                  className="kit-focus group flex h-full min-w-0 flex-1 items-end rounded-md"
                >
                  <span
                    className="block h-full w-full origin-bottom rounded-t-[5px]"
                    style={{
                      transform: `scaleY(${Math.max(fractions[i], 0.015)})`,
                      transition: "transform 600ms var(--ease-out), background-color 150ms",
                      background: on ? "var(--hue-blue)" : fractions[i] > 0 ? "color-mix(in oklab, var(--hue-blue) 55%, transparent)" : "rgb(255 255 255 / 0.08)",
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted" aria-hidden>
            <span>{rows[0] ? shortDate(rows[0].date) : ""}</span>
            <span>{rows[rows.length - 1] ? shortDate(rows[rows.length - 1].date) : ""}</span>
          </div>
          <p className="mt-4 border-t border-hairline pt-3 text-[13px] text-muted">
            In these {rows.length} days: {total.tokens.toLocaleString("en-US")} <Term k="tokens">tokens</Term> on {total.busyDays} busy {total.busyDays === 1 ? "day" : "days"}
            {total.cost_usd > 0 ? `, ${formatUsd(total.cost_usd)}` : ", not priced"}.
          </p>
        </>
      )}
    </div>
  );
}
