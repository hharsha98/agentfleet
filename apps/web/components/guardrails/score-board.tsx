"use client";

// The score of this visit: how many messages were tried, and how many the guard caught.

import { Button } from "@/components/kit";

import { scoreSentence, summary, type Score } from "./scoreboard";

export function ScoreBoard({ score, onStartOver }: { score: Score; onStartOver: () => void }) {
  const { tried, caught, through } = summary(score);
  const cells = [
    { label: "Tried", value: tried, tone: "text-foreground" },
    { label: "Caught", value: caught, tone: caught > 0 ? "room-ink" : "text-foreground" },
    { label: "Let through", value: through, tone: "text-foreground" },
  ];
  return (
    <section
      aria-label="Score board"
      className="flex flex-1 flex-col justify-between gap-4 rounded-2xl border border-hairline bg-white/[0.03] px-6 py-5"
    >
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-[15px] font-medium text-foreground">Score board</h2>
        {tried > 0 ? (
          <Button size="sm" variant="ghost" onClick={onStartOver}>
            Start over
          </Button>
        ) : null}
      </div>
      <dl className="grid grid-cols-3 gap-3">
        {cells.map((c) => (
          <div key={c.label} className="flex flex-col-reverse gap-1">
            <dt className="text-[13px] text-muted">{c.label}</dt>
            <dd className={`font-display text-5xl leading-none tabular-nums ${c.tone}`}>{c.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] leading-snug text-muted" data-testid="scoreboard" aria-live="polite">
        {scoreSentence(score)}
      </p>
    </section>
  );
}
