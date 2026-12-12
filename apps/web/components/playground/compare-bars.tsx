"use client";

import { Icon } from "@/components/landing/icons";

import { compareRows, type CompareRow, type Usage } from "./compare";

type Result = { usage: Usage; output: string };

function Bar({ side, frac, text, win }: { side: "A" | "B"; frac: number; text: string; win: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-4 shrink-0 text-xs font-semibold text-muted" aria-hidden>
        {side}
      </span>
      <div className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={`kit-t h-full w-full origin-left rounded-full ${side === "A" ? "bg-accent" : "bg-hue-cyan"}`}
          style={{ transform: `scaleX(${frac})` }}
        />
      </div>
      <span className="w-20 shrink-0 text-right text-sm tabular-nums text-foreground">
        {text}
        {win ? <span className="sr-only"> (better)</span> : null}
      </span>
    </div>
  );
}

function Row({ row }: { row: CompareRow }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h4 className="text-sm font-medium">{row.label}</h4>
        {row.note ? (
          <p className="flex items-center gap-1 text-[13px] text-muted">
            {row.leader === "a" || row.leader === "b" ? <Icon name="check" className="h-3.5 w-3.5 text-hue-green" /> : null}
            {row.note}
          </p>
        ) : null}
      </div>
      <Bar side="A" frac={row.aFrac} text={row.aText} win={row.leader === "a"} />
      <Bar side="B" frac={row.bFrac} text={row.bText} win={row.leader === "b"} />
    </div>
  );
}

/** Hero of the Playground: paired bars comparing the two real results. */
export function CompareBars({ a, b }: { a: Result; b: Result }) {
  const rows = compareRows(a, b);
  return (
    <section aria-label="Side by side comparison" className="af-card rounded-xl bg-surface-1 p-4 sm:p-6">
      <h3 className="text-lg font-semibold tracking-tight">How A and B compare</h3>
      <p className="mt-0.5 text-[13px] text-muted">
        Measured on this one run. Speed, tokens and cost: shorter bars are better.
      </p>
      <div className="mt-5 space-y-5">
        {rows.map((r) => (
          <Row key={r.key} row={r} />
        ))}
      </div>
    </section>
  );
}
