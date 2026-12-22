"use client";

// History: every earlier exam of this agent as one line of grades, oldest on
// the left. A dot (or a row below) opens that report.

import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { EmptyRoom, LitButton } from "@/components/room";
import { formatLocalTime } from "@/lib/format-time";

import { gradePoints, gradeText, pointPercent, verdictFor, type GradePoint } from "./exam-logic";
import type { RunSummary } from "./logic";

const W = 600;
const H = 160;
const PAD_X = 28;
const PAD_Y = 18;

function position(i: number, n: number, pct: number): { x: number; y: number } {
  const x = n === 1 ? W / 2 : PAD_X + (i * (W - 2 * PAD_X)) / (n - 1);
  const y = PAD_Y + ((100 - pct) * (H - 2 * PAD_Y)) / 100;
  return { x, y };
}

export function History({
  runs,
  loading,
  error,
  opening,
  agentName,
  onOpen,
  onRetry,
  onStart,
}: {
  runs: RunSummary[];
  loading: boolean;
  error: string | null;
  opening: string | null;
  agentName: string;
  onOpen: (run: RunSummary) => void;
  onRetry: () => void;
  onStart: () => void;
}) {
  if (loading) return <div aria-busy="true" className="h-48 rounded-2xl bg-white/[0.04]" />;
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          {error}
        </p>
        <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  const points = gradePoints(runs);
  if (points.length === 0) {
    return (
      <EmptyRoom
        picture="evals"
        title="Not examined yet"
        body={`${agentName} has not taken an exam. After the first one, every grade shows up here as a line you can follow.`}
        action={
          <Button icon="play" onClick={onStart}>
            Start the exam
          </Button>
        }
      />
    );
  }

  const byId = new Map(runs.map((r) => [r.id, r]));
  const coords = points.map((p, i) => position(i, points.length, pointPercent(p)));
  const newestFirst = [...points].reverse();

  function open(p: GradePoint) {
    const run = byId.get(p.id);
    if (run) onOpen(run);
  }

  return (
    <div>
      <div className="room-panel p-4 sm:p-6">
        <p className="text-sm text-muted">Share of questions passed, one dot per exam</p>
        <div className="relative mt-3 h-40">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-40 w-full" aria-hidden preserveAspectRatio="none">
            {[0, 50, 100].map((v) => {
              const y = PAD_Y + ((100 - v) * (H - 2 * PAD_Y)) / 100;
              return <line key={v} x1={0} x2={W} y1={y} y2={y} stroke="rgb(255 255 255 / 0.08)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />;
            })}
            {points.length > 1 ? (
              <polyline
                points={coords.map((c) => `${c.x},${c.y}`).join(" ")}
                fill="none"
                stroke="var(--room)"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          {points.map((p, i) => (
            <div key={p.id} className="absolute -translate-x-1/2" style={{ left: `${(coords[i].x / W) * 100}%`, top: `calc(${(coords[i].y / H) * 100}% ${pointPercent(p) >= 50 ? "+ 14px" : "- 32px"})` }}>
              <span className="whitespace-nowrap text-xs tabular-nums text-muted">{gradeText(p.passed, p.total)}</span>
            </div>
          ))}
          {points.map((p, i) => (
            <button
              key={p.id + "-dot"}
              type="button"
              onClick={() => open(p)}
              aria-label={`${gradeText(p.passed, p.total)} on ${formatLocalTime(p.at)}. Open this report.`}
              className="kit-focus absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
              style={{ left: `${(coords[i].x / W) * 100}%`, top: `${(coords[i].y / H) * 100}%` }}
            >
              <span
                className={`block h-3.5 w-3.5 rounded-full border-2 border-[#0e0e14] transition-transform duration-200 hover:scale-125 ${
                  p.sample ? "bg-white/50" : "bg-[var(--room)]"
                }`}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted">
          <span>{formatLocalTime(points[0].at)}</span>
          {points.length > 1 ? <span>{formatLocalTime(points[points.length - 1].at)}</span> : null}
        </div>
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {newestFirst.map((p) => {
          const v = verdictFor(p.passed, p.total);
          return (
            <li key={p.id}>
              <LitButton
                onClick={() => open(p)}
                disabled={opening !== null}
                className="flex min-h-[64px] w-full items-center gap-3 rounded-xl px-4 py-3"
              >
                <span className="font-display text-[28px] leading-none text-foreground tabular-nums">{gradeText(p.passed, p.total)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">
                    {v.word}
                    {p.sample ? ", example run" : ""}
                  </span>
                  <span className="block truncate text-[13px] text-muted">{formatLocalTime(p.at)}</span>
                </span>
                <Icon name={opening === p.id ? "refresh" : "chevron-right"} className="h-4 w-4 shrink-0 text-muted" />
              </LitButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
