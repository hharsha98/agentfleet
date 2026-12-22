"use client";

// "Over time": one point per version of the playbook (a generation), scored on
// fresh emails and on practice emails. Points are buttons. With a single
// version the chart would be a lonely dot, so a kind sentence says so.

import type { ReactNode } from "react";

import { Button } from "@/components/kit";
import { EmptyRoom, RoomPanel } from "@/components/room";

import { statusWord } from "./lab-story";
import type { ChartPoint } from "./lab-logic";

const score = (n: number | null) => (n === null ? "not scored yet" : String(Math.round(n)));
const GRID = [0, 25, 50, 75, 100];

export function LabHistory({
  points,
  selectedKey,
  championKey,
  onSelect,
  onOpenPlaybook,
  empty,
}: {
  points: ChartPoint[];
  selectedKey: string | null;
  championKey: string | null;
  onSelect: (key: string) => void;
  onOpenPlaybook: () => void;
  /** What to press while no version has a score yet. */
  empty?: ReactNode;
}) {
  if (points.length === 0) {
    return (
      <RoomPanel title="Over time">
        <EmptyRoom
          picture="lab"
          title="No playbook yet"
          body="The lab has no versions to show. When a cycle runs, every version of the playbook gets a point here."
        />
      </RoomPanel>
    );
  }

  // No score is not a score of zero, so there is nothing to draw yet.
  if (points.every((p) => p.heldout === null && p.train === null)) {
    return (
      <RoomPanel title="Over time" hint="Every version of the playbook gets a point here. Higher is better.">
        <EmptyRoom
          picture="lab"
          title="No scores yet"
          body="Points appear when a cycle has marked its emails. Then you see whether the lab really got better."
          action={empty}
        />
      </RoomPanel>
    );
  }

  const n = points.length;
  const xOf = (i: number) => (n === 1 ? 50 : 8 + (84 * i) / (n - 1));
  const yOf = (v: number) => 100 - Math.max(0, Math.min(100, v));
  const line = (pick: (p: ChartPoint) => number | null) =>
    points
      .map((p, i) => ({ v: pick(p), i }))
      .filter((d): d is { v: number; i: number } => d.v !== null)
      .map((d, k) => `${k === 0 ? "M" : "L"} ${xOf(d.i)} ${yOf(d.v)}`)
      .join(" ");
  const selected = points.find((p) => p.key === selectedKey) ?? points[points.length - 1];

  return (
    <RoomPanel
      title="Over time"
      hint="Every version of the playbook gets a point. Higher is better. Press a point to look at that version."
    >
      <div className="relative ml-9 h-[260px] sm:h-[300px]">
        {GRID.map((g) => (
          <div key={g} className="absolute inset-x-0" style={{ top: `${yOf(g)}%` }}>
            <span aria-hidden className="absolute -left-9 w-7 -translate-y-1/2 text-right text-xs tabular-nums text-muted">
              {g}
            </span>
            <div className="h-px bg-white/[0.07]" />
          </div>
        ))}
        <svg aria-hidden className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={line((p) => p.train)} fill="none" stroke="rgb(255 255 255 / 0.45)" strokeWidth={1.5} strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
          <path d={line((p) => p.heldout)} fill="none" stroke="color-mix(in oklab, var(--room) 80%, white)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>

        {points.map((p, i) => {
          const on = p.key === selected.key;
          const top = p.heldout !== null ? yOf(p.heldout) : p.train !== null ? yOf(p.train) : 100;
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={on}
              aria-label={`Version ${p.generation}, ${statusWord(p.status)}. Fresh emails ${score(p.heldout)}. Practice emails ${score(p.train)}.`}
              onClick={() => onSelect(p.key)}
              className="kit-focus group absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full"
              style={{ left: `${xOf(i)}%`, top: `${top}%` }}
            >
              <span
                aria-hidden
                className={`block rounded-full border-2 transition-transform duration-150 group-hover:scale-125 group-active:scale-95 ${
                  on ? "h-4 w-4 border-white bg-[var(--room)]" : "h-3 w-3 border-[var(--room)] bg-[#0c0c12]"
                } ${p.pending ? "border-dashed" : ""}`}
                style={{ transitionTimingFunction: "var(--ease-out)" }}
              />
              {p.key === championKey ? (
                <span aria-hidden className="absolute -top-5 whitespace-nowrap text-[11px] text-hue-green">
                  in use
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="relative ml-9 mt-2 h-6" aria-hidden>
        {points.map((p, i) => (
          <span key={p.key} className="absolute -translate-x-1/2 text-xs text-muted" style={{ left: `${xOf(i)}%` }}>
            v{p.generation}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-5 rounded bg-[color-mix(in_oklab,var(--room)_80%,white)]" />
          Fresh emails
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-0 w-5 border-t-2 border-dashed border-white/45" />
          Practice emails
        </span>
      </div>

      {n === 1 ? (
        <p className="mt-6 max-w-[62ch] text-sm leading-relaxed text-foreground/90">
          Only the first playbook exists so far. Run a cycle and a second point appears, so you can see whether the lab really improved it.
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-5" data-testid="history-selected">
        <div>
          <p className="text-base font-medium text-foreground">
            Version {selected.generation} <span className="font-normal text-muted">{statusWord(selected.status)}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            Fresh emails: {score(selected.heldout)}. Practice emails: {score(selected.train)}.
          </p>
        </div>
        <Button variant="secondary" onClick={onOpenPlaybook}>
          See this playbook
        </Button>
      </div>
    </RoomPanel>
  );
}
