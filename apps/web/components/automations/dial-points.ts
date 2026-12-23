// Where the jobs sit on the 24-hour dial. Pure logic, no React.

import {
  DAY_SHORT,
  cronToSentence,
  dialAngle,
  formatWhen,
  localClock,
  localDayStart,
  nextRuns,
  ordinal,
  sortedDays,
  timeText,
  zonedParts,
  type Sentence,
} from "./cron-sentence";

export type DialJob = { id: string; name: string; cron: string };

export type DialPoint = {
  key: string;
  jobId: string;
  name: string;
  /** "09:00" */
  time: string;
  angle: number;
  /** Small label for jobs that do not run every day, such as "Mon". */
  dayLabel: string;
  /** An hourly job gets 24 faint ticks instead of one dot. */
  faint: boolean;
  /** Only when a single day is shown: this run is already behind us. */
  past: boolean;
};

export type DayChoice = { index: number; label: string; number: number; isToday: boolean; start: number };

/** The next seven local days, today first. */
export function weekStrip(ref: number, zone: string): DayChoice[] {
  return Array.from({ length: 7 }, (_, i) => {
    const start = localDayStart(ref, zone, i);
    const p = zonedParts(start + 3_600_000 * 2, zone);
    return { index: i, label: i === 0 ? "Today" : DAY_SHORT[p.weekday], number: p.day, isToday: i === 0, start };
  });
}

/** "Mon", "Mon & Thu", "Mon to Fri", "3 days", "1st of month", or "" for every day. */
export function dayLabelFor(s: Sentence): string {
  switch (s.cadence) {
    case "daily":
    case "hourly":
      return "";
    case "weekdays":
      return "Mon to Fri";
    case "monthly":
      return `${ordinal(s.dayOfMonth)} of month`;
    case "weekly": {
      const days = sortedDays(s.days);
      if (days.length === 7) return "";
      if (days.length <= 2) return days.map((d) => DAY_SHORT[d]).join(" & ");
      return `${days.length} days`;
    }
  }
}

function point(job: DialJob, hour: number, minute: number, extra: Partial<DialPoint>): DialPoint {
  return {
    key: `${job.id}-${timeText(hour, minute)}`,
    jobId: job.id,
    name: job.name,
    time: timeText(hour, minute),
    angle: dialAngle(hour, minute),
    dayLabel: "",
    faint: false,
    past: false,
    ...extra,
  };
}

/**
 * The points to draw. With no `day`, every job sits at its time of day. With a
 * `day` from weekStrip, only the runs that really happen on that day.
 */
export function dialPoints(jobs: DialJob[], ref: number, zone: string, day: DayChoice | null): DialPoint[] {
  const out: DialPoint[] = [];
  for (const job of jobs) {
    if (day) {
      const end = localDayStart(ref, zone, day.index + 1);
      const runs = nextRuns(job.cron, day.start - 1, 100).filter((at) => at < end);
      const hourly = runs.length > 6;
      for (const at of runs) {
        const c = localClock(at, zone);
        out.push({ ...point(job, c.hour, c.minute, { faint: hourly, past: at <= ref }), key: `${job.id}-${at}` });
      }
      continue;
    }
    const s = cronToSentence(job.cron, zone, ref);
    if (s?.cadence === "hourly") {
      for (let h = 0; h < 24; h++) out.push({ ...point(job, h, s.minute, { faint: true }), key: `${job.id}-h${h}` });
    } else if (s) {
      out.push(point(job, s.hour, s.minute, { dayLabel: dayLabelFor(s) }));
    } else {
      // A schedule the friendly builder does not know: show the times it really has coming up.
      const seen = new Set<string>();
      for (const at of nextRuns(job.cron, ref, 12)) {
        const c = localClock(at, zone);
        const t = timeText(c.hour, c.minute);
        if (seen.has(t)) continue;
        seen.add(t);
        out.push(point(job, c.hour, c.minute, { dayLabel: "" }));
      }
    }
  }
  return out;
}

/** How many dots already sit within a few degrees before this one: 0 for the first, 1 for the next, ... */
export function stackIndexes(points: DialPoint[], gapDegrees = 5): number[] {
  const placed: { angle: number; slot: number }[] = [];
  return points.map((p) => {
    if (p.faint) return 0;
    const near = placed.filter((q) => apart(q.angle, p.angle) <= gapDegrees);
    let slot = 0;
    while (near.some((q) => q.slot === slot)) slot++;
    placed.push({ angle: p.angle, slot });
    return slot;
  });
}

export type DialSpot = { p: DialPoint; slot: number; more: DialPoint[] };

/**
 * What is really drawn. Many jobs at the same time would run into the clock in the
 * middle, so a stack has at most `max` places and the last one stands for the rest ("+3").
 */
export function foldStacks(points: DialPoint[], slots: number[], max = 3, gapDegrees = 5): DialSpot[] {
  const out: DialSpot[] = [];
  points.forEach((p, i) => {
    const slot = Math.min(slots[i] ?? 0, max - 1);
    const host = p.faint || slot < max - 1 ? undefined : out.find((o) => !o.p.faint && o.slot === slot && apart(o.p.angle, p.angle) <= gapDegrees);
    if (host) host.more.push(p);
    else out.push({ p, slot, more: [] });
  });
  return out;
}

/** Degrees between two places on the dial, the short way round. */
function apart(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * True when other dots are stacked toward the centre right beside this one, so a
 * label inside the ring would seem to belong to them. Hours with a printed number
 * (every third one) keep their label inside: outside, it would cover the number.
 */
export function crowded(points: DialPoint[], slots: number[], i: number): boolean {
  const here = points[i].angle;
  const past = here % 45;
  if (past < 8 || past > 37) return false;
  return points.some((q, j) => j !== i && !q.faint && (slots[j] ?? 0) > 0 && apart(q.angle, here) < 30);
}

/** The soonest coming run among the jobs: which job and when. */
export function soonest(jobs: DialJob[], ref: number): { job: DialJob; at: number } | null {
  let best: { job: DialJob; at: number } | null = null;
  for (const job of jobs) {
    const at = nextRuns(job.cron, ref, 1)[0];
    if (at !== undefined && (!best || at < best.at)) best = { job, at };
  }
  return best;
}

/**
 * The hand's angle only ever grows (0..360, then 360..720): at midnight it must not
 * spin backwards all the way round. `last` is the plain angle of the previous tick.
 */
export function unwrapHand(prev: { last: number; turns: number }, angle: number): { last: number; turns: number } {
  if (angle === prev.last) return prev;
  return { last: angle, turns: angle < prev.last - 180 ? prev.turns + 1 : prev.turns };
}

/** "tomorrow at 08:00": when a job first runs, worded like the dial does. Null when no run is found. */
export function firstRunText(cron: string, ref: number, zone: string): string | null {
  const hit = soonest([{ id: "first", name: "", cron }], ref);
  if (!hit) return null;
  // "tomorrow 08:00" reads better as "tomorrow at 08:00"; long dates ("Thu 7 Jan, 09:00") keep their comma.
  return formatWhen(hit.at, ref, zone).replace(/ (\d{2}:\d{2})$/, " at $1");
}
