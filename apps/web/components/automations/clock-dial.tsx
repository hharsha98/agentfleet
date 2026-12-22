"use client";

// The 24-hour dial: midnight at the top, going clockwise. The hand is the real
// time now, every switched-on job is a glowing dot at its time, and the next
// one to run is the bright one. A strip of seven days under the dial filters it.

import { useMemo, useState } from "react";

import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";

import { CaptionBar } from "./caption-bar";
import { closed, displayName } from "./job-text";
import {
  describeCronLocal,
  dialAngle,
  formatWhen,
  untilText,
  zoneLabel,
  zonedParts,
  DAY_NAMES,
  timeText,
} from "./cron-sentence";
import {
  dialPoints,
  soonest,
  unwrapHand,
  crowded,
  foldStacks,
  stackIndexes,
  weekStrip,
  type DialJob,
  type DialPoint,
} from "./dial-points";

const CX = 50;
const CY = 50;
const RING = 35;
const STEP = 7; // how far a stacked dot moves toward the centre

function polar(angle: number, radius: number): { x: number; y: number } {
  const a = (angle * Math.PI) / 180;
  return { x: CX + radius * Math.sin(a), y: CY - radius * Math.cos(a) };
}

/** An SVG arc along the ring from midnight to `angle` degrees. */
function arcPath(angle: number, radius: number): string {
  const end = polar(angle, radius);
  const large = angle > 180 ? 1 : 0;
  return `M ${CX} ${CY - radius} A ${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
}

export function ClockDial({
  jobs,
  now,
  zone,
  selectedId,
  onSelect,
  onAdd,
  planned,
  loading,
}: {
  jobs: DialJob[];
  now: Date;
  zone: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  /** The server does not start jobs by itself, so say "Planned for", not "Next". */
  planned: boolean;
  loading: boolean;
}) {
  const ref = now.getTime();
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  const strip = useMemo(() => weekStrip(ref, zone), [ref, zone]);
  const day = dayIndex === null ? null : (strip[dayIndex] ?? null);
  const next = useMemo(() => soonest(jobs, ref), [jobs, ref]);
  const nextId = next?.job.id;
  // The next job comes first, so it always gets its own bright dot.
  const points = useMemo(
    () =>
      dialPoints(jobs, ref, zone, day).sort(
        (a, b) => Number(b.jobId === nextId) - Number(a.jobId === nextId),
      ),
    [jobs, ref, zone, day, nextId],
  );
  const stacks = useMemo(() => stackIndexes(points), [points]);
  const spots = useMemo(() => foldStacks(points, stacks), [points, stacks]);

  const clock = zonedParts(ref, zone);
  const handAngle = dialAngle(clock.hour, clock.minute);
  // Derived state: count the full turns so the hand rotates forward over midnight.
  const [hand, setHand] = useState({ last: handAngle, turns: 0 });
  const nextHand = unwrapHand(hand, handAngle);
  if (nextHand !== hand) setHand(nextHand);
  const handTurn = nextHand.last + 360 * nextHand.turns;
  const jobName = (id: string) =>
    displayName(jobs.find((j) => j.id === id)?.name ?? "").name;

  function captionFor(p: DialPoint | undefined): string {
    if (p) {
      const job = jobs.find((j) => j.id === p.jobId);
      const words = job ? describeCronLocal(job.cron, zone, ref) : "";
      const shown = displayName(p.name);
      return `${closed(`${shown.name}${shown.sample ? " (sample)" : ""}`)} ${words}${p.faint ? "" : `, at ${p.time}`}. Press to open it.`;
    }
    if (loading) return "Looking for your jobs.";
    if (jobs.length === 0)
      return "Nothing is scheduled yet. Finish the sentence below and its dot lands here.";
    if (next) {
      const shown = displayName(next.job.name);
      const name = `${shown.name}${shown.sample ? " (sample)" : ""}`;
      return planned
        ? `Planned for ${formatWhen(next.at, ref, zone)}: ${closed(name)} This server does not start jobs by itself, press Run now.`
        : `Next: ${name}, in ${untilText(next.at, ref)} (${formatWhen(next.at, ref, zone)}).`;
    }
    return "None of your jobs has a coming run.";
  }

  const hovered = spots.find((s) => s.p.key === hoverKey);
  const caption =
    hovered && hovered.more.length > 0
      ? `${hovered.more.length + 1} more jobs run around ${hovered.p.time}. Press to see them in the list.`
      : captionFor(hovered?.p);

  return (
    <div
      role="group"
      aria-label="A 24-hour dial of your scheduled jobs"
      className="room-stage"
      data-tour="dial"
    >
      <div className="px-4 pt-4 sm:px-8 sm:pt-5">
        <div className="relative mx-auto aspect-square w-full max-w-[320px]">
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            className="absolute inset-0 h-full w-full"
            fill="none"
          >
            <defs>
              <radialGradient id="dial-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="var(--room)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--room)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx={CX} cy={CY} r={46} fill="url(#dial-glow)" />
            <circle
              cx={CX}
              cy={CY}
              r={RING}
              stroke="rgb(255 255 255 / 0.14)"
              strokeWidth={0.5}
            />
            <circle
              cx={CX}
              cy={CY}
              r={RING - 15}
              stroke="rgb(255 255 255 / 0.07)"
              strokeWidth={0.4}
              strokeDasharray="0.8 2.2"
            />
            {/* The part of today that is already behind us. */}
            <path
              d={arcPath(Math.max(handAngle, 0.5), RING)}
              stroke="color-mix(in oklab, var(--room) 70%, transparent)"
              strokeWidth={1.1}
              strokeLinecap="round"
              opacity={0.55}
            />
            {Array.from({ length: 24 }, (_, h) => {
              const major = h % 3 === 0;
              const a = polar(h * 15, RING + (major ? 1.2 : 1.2));
              const b = polar(h * 15, RING + (major ? 3.6 : 2.4));
              return (
                <line
                  key={h}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={
                    major ? "rgb(255 255 255 / 0.42)" : "rgb(255 255 255 / 0.2)"
                  }
                  strokeWidth={major ? 0.5 : 0.35}
                />
              );
            })}
            {/* The hand: the real time now. */}
            <g
              style={{
                transform: `rotate(${handTurn}deg)`,
                transformOrigin: `${CX}px ${CY}px`,
                transition: "transform 600ms var(--ease-out)",
              }}
            >
              <line
                x1={CX}
                y1={CY - 25}
                x2={CX}
                y2={CY - RING + 1}
                stroke="color-mix(in oklab, var(--room) 60%, white)"
                strokeWidth={0.7}
                strokeLinecap="round"
              />
              <circle
                cx={CX}
                cy={CY - RING}
                r={1.3}
                fill="color-mix(in oklab, var(--room) 60%, white)"
              />
            </g>
          </svg>

          {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => {
            const p = polar(h * 15, RING + 7);
            return (
              <span
                key={h}
                aria-hidden
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[12px] leading-none text-white/55"
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
              >
                {String(h).padStart(2, "0")}
              </span>
            );
          })}

          {/* The middle: the time now, in serif. */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display text-[40px] leading-none text-foreground sm:text-[44px]">
              {timeText(clock.hour, clock.minute)}
            </span>
            <span className="mt-1.5 text-[13px] leading-[1.35] text-muted">
              {DAY_NAMES[clock.weekday]}
              <span className="block">{zoneLabel(zone)}</span>
            </span>
          </div>

          {/* The dots are real buttons laid over the picture. */}
          {spots.map(({ p, slot, more }) => {
            // The day label sits inside the ring, or outside when other dots stand there.
            const side = p.dayLabel && crowded(points, stacks, points.indexOf(p)) ? 1 : -1;
            const pos = polar(p.angle, RING - slot * STEP);
            const isNext =
              !day && !p.faint && next !== null && p.jobId === next.job.id;
            const selected =
              selectedId === p.jobId || more.some((q) => q.jobId === selectedId);
            const label = more.length > 0
              ? `${more.length + 1} more jobs around ${p.time}. Show them in the list`
              : p.faint
              ? `${p.name}, every hour`
              : `${p.name} at ${p.time}${p.dayLabel ? `, ${p.dayLabel}` : ""}${isNext ? ", runs next" : ""}`;
            return (
              <button
                key={p.key}
                type="button"
                aria-label={label}
                aria-pressed={selected}
                onClick={() => onSelect(p.jobId)}
                onPointerEnter={() => setHoverKey(p.key)}
                onPointerLeave={() => setHoverKey(null)}
                onFocus={() => setHoverKey(p.key)}
                onBlur={() => setHoverKey(null)}
                data-faint={p.faint || undefined}
                className="dial-dot kit-focus group absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
                style={{
                  left: `${pos.x}%`,
                  top: `${pos.y}%`,
                  opacity: p.past ? 0.45 : 1,
                }}
              >
                <span
                  aria-hidden
                  className="room-node-in flex items-center justify-center rounded-full text-[12px] font-medium leading-none text-[#0c0c12] transition-transform duration-150 ease-[var(--ease-out)] group-hover:scale-125 group-active:scale-90"
                  style={{
                    width: p.faint ? 7 : more.length > 0 ? 26 : isNext ? 20 : 14,
                    height: p.faint ? 7 : isNext || more.length > 0 ? 20 : 14,
                    background: p.faint
                      ? "color-mix(in oklab, var(--room) 70%, transparent)"
                      : isNext
                        ? "color-mix(in oklab, var(--room) 45%, white)"
                        : "var(--room)",
                    boxShadow: p.faint
                      ? "none"
                      : `0 0 ${isNext ? 22 : 12}px ${isNext ? 5 : 2}px color-mix(in oklab, var(--room) ${isNext ? 85 : 60}%, transparent)${
                          selected
                            ? ", 0 0 0 3px #0c0c12, 0 0 0 5px color-mix(in oklab, var(--room) 90%, white)"
                            : ""
                        }`,
                  }}
                >
                  {more.length > 0 ? `+${more.length + 1}` : null}
                </span>
                {p.dayLabel && !p.faint && more.length === 0 ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-1/2 whitespace-nowrap rounded bg-[#0c0c12]/85 px-1 text-[12px] leading-4 text-muted"
                    style={{
                      transform: `translate(calc(-50% + ${(side * Math.sin((p.angle * Math.PI) / 180) * 28).toFixed(1)}px), calc(-50% + ${(-side * Math.cos((p.angle * Math.PI) / 180) * 20).toFixed(1)}px))`,
                    }}
                  >
                    {p.dayLabel}
                  </span>
                ) : null}
                {hoverKey === p.key && !p.faint ? (
                  <span
                    aria-hidden
                    className="stage-label pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max max-w-[9rem] -translate-x-1/2 px-1.5 py-0.5 text-center text-[12px] leading-tight text-foreground"
                  >
                    {more.length > 0 ? `${more.length + 1} more jobs` : jobName(p.jobId)}
                  </span>
                ) : null}
              </button>
            );
          })}

          {jobs.length === 0 && !loading ? (
            <div className="absolute inset-x-0 bottom-[14%] flex justify-center">
              <button
                type="button"
                onClick={onAdd}
                className="kit-focus inline-flex h-10 items-center gap-2 rounded-lg border border-dashed border-[color-mix(in_oklab,var(--room)_60%,transparent)] bg-[#0c0c12]/70 px-3.5 text-sm text-foreground transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--room)_14%,#0c0c12)]"
              >
                <Icon name="plus" className="h-4 w-4" />
                Add your first job
              </button>
            </div>
          ) : null}
        </div>

        {/* The seven days. "All" shows every job at its time of day. */}
        <div
          role="group"
          aria-label="Show one day"
          className="mt-3 flex justify-center gap-1 sm:gap-2"
        >
          <LitButton
            selected={dayIndex === null}
            onClick={() => setDayIndex(null)}
            className="flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1 text-[12px] leading-tight text-foreground sm:max-w-[60px]"
          >
            <span>All</span>
            <span className="text-[12px] text-muted">week</span>
          </LitButton>
          {strip.map((d) => (
            <LitButton
              key={d.index}
              selected={dayIndex === d.index}
              aria-label={`${d.isToday ? "Today" : d.label} ${d.number}`}
              onClick={() => setDayIndex(dayIndex === d.index ? null : d.index)}
              className="flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1 text-[12px] leading-tight text-foreground sm:max-w-[60px]"
            >
              <span>{d.isToday ? "Today" : d.label}</span>
              <span className="text-[12px] text-muted">{d.number}</span>
            </LitButton>
          ))}
        </div>
      </div>

      <CaptionBar className="mt-3">{caption}</CaptionBar>
    </div>
  );
}
