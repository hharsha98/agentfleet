"use client";

// How the two answers compare, as pairs of bars: time, length, tokens, cost.
// The first answer is blue, the second is violet, and every bar has its number written next to it.

import { Icon } from "@/components/landing/icons";
import { Term } from "@/components/term";

import { compareRows, type CompareRow, type Usage } from "./compare";
import { modelFace } from "./duel-logic";

type Side = { usage: Usage; output: string; model: string };

function costText(model: string, usd: number, shown: string): string {
  if (usd > 0) return shown;
  return modelFace(model).free ? "Free" : "Not priced";
}

function Bar({ label, side, text, frac, wins }: { label: string; side: "a" | "b"; text: string; frac: number; wins: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-5 shrink-0 text-center font-display text-[18px] leading-none text-muted" aria-hidden>
        {side.toUpperCase()}
      </span>
      <div
        role="meter"
        aria-label={`${label}, side ${side.toUpperCase()}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(frac * 100)}
        aria-valuetext={text}
        className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.07]"
      >
        <div
          className="h-full origin-left rounded-full"
          style={{
            width: "100%",
            transform: `scaleX(${frac})`,
            transition: "transform 600ms var(--ease-out)",
            background: side === "a" ? "var(--hue-blue)" : "var(--hue-violet)",
          }}
        />
      </div>
      <span className="flex w-28 shrink-0 items-center justify-end gap-1.5 text-sm tabular-nums text-foreground">
        {wins ? <Icon name="check" className="h-3.5 w-3.5 text-ok-soft" /> : null}
        {text}
      </span>
    </div>
  );
}

export function DuelMetrics({ a, b }: { a: Side; b: Side }) {
  // When neither side has a price, a cost line would only say so twice.
  const priced = a.usage.cost_usd > 0 || b.usage.cost_usd > 0 || modelFace(a.model).free || modelFace(b.model).free;
  const rows = compareRows({ usage: a.usage, output: a.output }, { usage: b.usage, output: b.output }).filter((r) => r.key !== "cost" || priced);
  const label = (r: CompareRow) =>
    r.key === "speed" ? "Time" : r.key === "words" ? "Length in words" : r.key === "tokens" ? "Tokens" : "Cost";

  return (
    <div className="room-panel p-5 sm:p-6">
      <h3 className="text-base font-medium text-foreground">How they compare</h3>
      <p className="mt-0.5 text-[13px] text-muted">A check mark means better on that line. Length has no winner.</p>
      <dl className="mt-5 space-y-6">
        {rows.map((r) => {
          const secs = (u: Usage) => `${(u.latency_ms / 1000).toFixed(1)} s`;
          const aText = r.key === "cost" ? costText(a.model, a.usage.cost_usd, r.aText) : r.key === "speed" ? secs(a.usage) : r.aText;
          const bText = r.key === "cost" ? costText(b.model, b.usage.cost_usd, r.bText) : r.key === "speed" ? secs(b.usage) : r.bText;
          return (
            <div key={r.key}>
              <dt className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium text-foreground">
                <span>{r.key === "tokens" ? <Term k="tokens">Tokens</Term> : label(r)}</span>
                {r.note ? <span className="text-[13px] font-normal text-muted">{r.note}</span> : null}
              </dt>
              <dd className="space-y-2">
                <Bar label={label(r)} side="a" text={aText} frac={r.aFrac} wins={r.leader === "a"} />
                <Bar label={label(r)} side="b" text={bText} frac={r.bFrac} wins={r.leader === "b"} />
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
