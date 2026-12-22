// Turns GET /api/v1/schedules/info into short, modest sentences. Pure logic.

export type ScheduleInfo = {
  runner?: string;
  checks_every_seconds?: number | null;
  demo?: boolean;
  min_gap_seconds?: number | null;
  demo_daily_cap?: number | null;
  fired_today?: number | null;
};

export const NEUTRAL_LINE = "The server checks for due schedules regularly.";

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function everyText(seconds: unknown): string {
  if (!isNum(seconds) || seconds <= 0) return "regularly";
  if (seconds === 60) return "every minute";
  if (seconds < 60) return `every ${Math.round(seconds)} seconds`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "every minute" : `every ${minutes} minutes`;
}

/** Sentences for the "how schedules run" line. Null info (404 or network error) gives the neutral line only. */
export function scheduleInfoLines(info: ScheduleInfo | null | undefined): string[] {
  if (!info || typeof info !== "object") return [NEUTRAL_LINE];
  const lines: string[] = [];
  const running = info.runner === "inprocess" || info.runner === "arq";
  if (running) {
    lines.push(`Schedules start on their own. The server checks for due schedules ${everyText(info.checks_every_seconds)}.`);
  } else if (info.runner === "off") {
    lines.push("On this server, schedules don't start on their own yet. Use Run now to start one.");
  } else {
    return [NEUTRAL_LINE];
  }
  // The daily cap only limits a scheduler that is actually running.
  if (running && info.demo === true && isNum(info.demo_daily_cap)) {
    let line = `On this shared demo, schedules start at most ${info.demo_daily_cap} missions a day in total, to protect the free AI allowance. Run now always works.`;
    if (isNum(info.fired_today)) line += ` Today: ${info.fired_today} of ${info.demo_daily_cap} used.`;
    lines.push(line);
  }
  return lines;
}

/** The ONE line of small print that matters for this server: scheduler off, or the shared daily cap. */
export function relevantInfoLine(info: ScheduleInfo | null | undefined): string | null {
  if (!info || typeof info !== "object") return null;
  if (info.runner === "off") return scheduleInfoLines(info)[0] ?? null;
  const lines = scheduleInfoLines(info);
  return lines.length > 1 ? lines[1] : null;
}

/** True when this server does not start jobs by itself. */
export function runnerIsOff(info: ScheduleInfo | null | undefined): boolean {
  return !!info && info.runner === "off";
}
