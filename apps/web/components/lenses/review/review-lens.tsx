"use client";

// Findings sorted by how serious they are, next to the code they are about.
// Point at a finding and its lines light up in the code. Needs the numbered
// code that the bench put into the request; without it only the list shows.

import { useMemo, useState } from "react";

import { Chip, CopyButton, ScrollBox } from "@/components/kit";

import { capitalFirst } from "../shared/sentence";
import type { LensProps } from "../types";
import { SEVERITIES, clampLines, codeFromRequest, countsText, parseReview, sortFindings, type Finding, type Severity } from "./findings";

const DOT: Record<Severity, string> = {
  High: "bg-hue-red",
  Medium: "bg-hue-amber",
  Low: "bg-hue-blue",
};
const BAR: Record<Severity, string> = {
  High: "color-mix(in oklab, var(--hue-red) 22%, transparent)",
  Medium: "color-mix(in oklab, var(--hue-amber) 20%, transparent)",
  Low: "color-mix(in oklab, var(--hue-blue) 20%, transparent)",
};

function lineText(f: Finding, total: number): string {
  if (f.from === undefined) return "";
  // With the code at hand, a huge range reads as the real end of the code.
  const to = f.to !== undefined && total > 0 ? Math.min(f.to, Math.max(total, f.from)) : f.to;
  return f.from === to ? `line ${f.from}` : `lines ${f.from} to ${to}`;
}

const covers = (f: Finding | null | undefined, n: number) => !!f && f.from !== undefined && f.to !== undefined && n >= f.from && n <= f.to;

export function ReviewLens({ run }: LensProps) {
  const review = useMemo(() => parseReview(run.answer), [run.answer]);
  const findings = useMemo(() => sortFindings(review.findings), [review.findings]);
  const code = useMemo(() => codeFromRequest(run.prompt), [run.prompt]);
  const [only, setOnly] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  if (findings.length === 0) return null;
  const jumpTo = (i: number) => {
    setOnly(null);
    setActive(i);
    window.setTimeout(() => {
      const el = document.getElementById(`finding-${i}`);
      el?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el?.focus({ preventScroll: true });
    }, 0);
  };

  const labels = [...new Set(findings.map((f) => f.label))];
  const shown = findings.map((f, i) => ({ f, i })).filter(({ f }) => !only || f.label === only);
  const activeFinding = active !== null ? findings[active] : null;
  // Every finding leaves a faint mark on its lines; the active one is stronger.
  const marks = new Map<number, Severity>();
  findings.forEach((f) => {
    if (f.from === undefined || f.to === undefined) return;
    // "lines 1 to 9999999999" must not loop for ever: only real lines get a mark.
    const range = clampLines(f.from, f.to, code?.length ?? 0);
    if (!range) return;
    for (let n = range.from; n <= range.to; n++) {
      const cur = marks.get(n);
      if (!cur || SEVERITIES.indexOf(f.severity) < SEVERITIES.indexOf(cur)) marks.set(n, f.severity);
    }
  });

  return (
    <section className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl text-foreground">{findings.length === 1 ? "1 finding" : `${findings.length} findings`}</h2>
        <p className="text-sm text-muted">{countsText(findings)}</p>
      </div>
      {review.summary ? <p className="max-w-[70ch] text-[15px] leading-relaxed text-foreground">{review.summary}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Chip selected={only === null} onClick={() => setOnly(null)}>
          All
        </Chip>
        {labels.map((l) => (
          <Chip key={l} selected={only === l} onClick={() => setOnly(only === l ? null : l)}>
            {l} ({findings.filter((f) => f.label === l).length})
          </Chip>
        ))}
      </div>

      {code && marks.size > 0 ? (
        <div className="min-w-0 rounded-xl border border-hairline bg-[#0d0d13]">
          <p className="border-b border-hairline px-4 py-2.5 text-[13px] text-muted">Your code. Tap a dot to jump to its finding.</p>
          <ScrollBox label="Your code" className="w-0 min-w-full py-2 font-mono text-[13px] leading-[22px]">
            {code.map((text, idx) => {
              const n = idx + 1;
              const sev = marks.get(n);
              const strong = covers(activeFinding, n);
              const owner = findings.findIndex((f) => covers(f, n));
              return (
                <div
                  key={n}
                  className="flex min-w-max"
                  style={{ background: strong && activeFinding ? BAR[activeFinding.severity] : undefined, boxShadow: strong ? "inset 3px 0 0 var(--room)" : undefined }}
                >
                  <span className="relative w-14 shrink-0 select-none pr-3 text-right text-white/55">
                    {sev && owner >= 0 ? (
                      <button
                        type="button"
                        aria-label={`Line ${n}: ${findings[owner].severity} finding. Jump to it.`}
                        onClick={() => jumpTo(owner)}
                        className="kit-focus absolute -top-1.5 left-0 flex h-10 w-9 items-center justify-center sm:-top-[3px] sm:h-7"
                      >
                        <span className={`h-2 w-2 rounded-full ${strong ? "ring-2 ring-white/60" : ""} ${DOT[sev]}`} />
                      </button>
                    ) : null}
                    {n}
                  </span>
                  <span className="whitespace-pre pr-4 text-foreground/90">{text || " "}</span>
                </div>
              );
            })}
          </ScrollBox>
        </div>
      ) : null}

      <ul className="grid gap-3 @[900px]:grid-cols-2">
        {shown.map(({ f, i }) => (
          <li
            key={i}
            id={`finding-${i}`}
            tabIndex={0}
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            className={`kit-t kit-focus rounded-xl border p-4 ${active === i ? "border-white/35 bg-[#1a1a23]" : "border-hairline bg-[#14141b]"}`}
          >
            <p className="flex items-center gap-2 text-[13px] text-muted">
              <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${DOT[f.severity]}`} />
              <span className="font-medium text-foreground">{f.label}</span>
              {lineText(f, code?.length ?? 0) ? <span>{lineText(f, code?.length ?? 0)}</span> : null}
            </p>
            <p className="mt-2 text-[15px] leading-relaxed text-foreground">{capitalFirst(f.problem)}.</p>
            {f.fix ? (
              <div className="mt-3 space-y-2 border-t border-hairline pt-3">
                <p className="text-sm leading-relaxed text-muted">
                  <span className="font-medium text-foreground">Fix: </span>
                  {capitalFirst(f.fix)}
                </p>
                <CopyButton text={f.fix} label="Copy the fix" />
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      {review.strengths.length > 0 || review.suggestions.length > 0 ? (
        <div className="grid gap-3 @[900px]:grid-cols-2">
          {review.strengths.length > 0 ? <Notes title="What is good" tone="good" items={review.strengths} /> : null}
          {review.suggestions.length > 0 ? <Notes title="Suggestions" tone="idea" items={review.suggestions} /> : null}
        </div>
      ) : null}
    </section>
  );
}

function Notes({ title, tone, items }: { title: string; tone: "good" | "idea"; items: string[] }) {
  return (
    <section className="rounded-xl border border-hairline bg-[#14141b] p-4">
      <h3 className="font-display text-xl text-foreground">{title}</h3>
      <ul className="mt-3 space-y-2">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2.5 text-[14.5px] leading-relaxed text-foreground">
            <span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${tone === "good" ? "bg-hue-green" : "bg-hue-blue"}`} />
            <span>{capitalFirst(t)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
