// Friendly schedule choices <-> cron text. Pure logic, no React.
// Every time is UTC: the server evaluates cron in UTC.

export type Frequency = "hourly" | "daily" | "weekdays" | "weekly" | "custom";

export type ScheduleDraft = {
  frequency: Frequency;
  hour: number; // 0 to 23 (ignored for hourly)
  minute: number; // 0 to 59
  days: number[]; // weekly: 0 = Sunday ... 6 = Saturday
  custom: string; // raw cron for "custom"
};

export const DEFAULT_DRAFT: ScheduleDraft = {
  frequency: "daily",
  hour: 9,
  minute: 0,
  days: [1],
  custom: "",
};

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Display order for the weekday chips: Monday first. */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}

function two(n: number): string {
  return String(n).padStart(2, "0");
}

/** The cron text for the friendly choices. Always five fields (custom is passed through trimmed). */
export function buildCron(draft: ScheduleDraft): string {
  const minute = clamp(draft.minute, 0, 59);
  const hour = clamp(draft.hour, 0, 23);
  switch (draft.frequency) {
    case "hourly":
      return `${minute} * * * *`;
    case "daily":
      return `${minute} ${hour} * * *`;
    case "weekdays":
      return `${minute} ${hour} * * 1-5`;
    case "weekly": {
      const days = [...new Set(draft.days.map((d) => clamp(d, 0, 6)))].sort((a, b) => a - b);
      return `${minute} ${hour} * * ${(days.length ? days : [1]).join(",")}`;
    }
    case "custom":
      return draft.custom.trim().replace(/\s+/g, " ");
  }
}

/** Returns an error sentence when custom cron is not five space-separated parts, else null. */
export function validateCustom(cron: string): string | null {
  const parts = cron.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5) return "Use five parts: minute, hour, day, month, weekday. Example: 0 9 * * *";
  if (!parts.every((p) => /^[0-9*/,\-A-Za-z?LW#]+$/.test(p))) return "Some characters are not allowed in a cron schedule.";
  return null;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function parseDays(field: string): number[] | null {
  if (field === "*") return [];
  if (field === "1-5") return [1, 2, 3, 4, 5];
  if (!/^[0-7](,[0-7])*$/.test(field)) return null;
  const days = [...new Set(field.split(",").map((d) => Number(d) % 7))].sort((a, b) => a - b);
  return days;
}

/** A plain sentence such as "Runs every weekday at 08:30 UTC". Unknown shapes fall back to the raw text. */
export function describeCron(cron: string): string {
  const parts = cron.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5) return "Runs on a custom schedule (UTC)";
  const [min, hour, dom, month, dow] = parts;
  const isNum = (s: string) => /^\d{1,2}$/.test(s);
  const fallback = `Runs on a custom schedule (UTC): ${parts.join(" ")}`;

  if (dom !== "*" || month !== "*") return fallback;

  if (/^\*\/\d{1,2}$/.test(min) && hour === "*" && dow === "*") {
    const n = Number(min.slice(2));
    return n > 0 ? `Runs every ${n} minutes` : fallback;
  }
  if (min === "*" && hour === "*" && dow === "*") return "Runs every minute";

  if (!isNum(min) || Number(min) > 59) return fallback;
  const m = Number(min);

  if (hour === "*") {
    if (dow !== "*") return fallback;
    return m === 0 ? "Runs every hour, on the hour (UTC)" : `Runs every hour at ${m} minutes past (UTC)`;
  }
  if (!isNum(hour) || Number(hour) > 23) return fallback;
  const time = `${two(Number(hour))}:${two(m)} UTC`;

  const days = parseDays(dow);
  if (days === null) return fallback;
  if (days.length === 0 || days.length === 7) return `Runs every day at ${time}`;
  if (dow === "1-5") return `Runs every weekday at ${time}`;
  if (days.length === 2 && days[0] === 0 && days[1] === 6) return `Runs every weekend day at ${time}`;
  return `Runs every ${joinNames(days.map((d) => DAY_NAMES[d]))} at ${time}`;
}

/** Sentence for the draft being built, with a gentle note when custom text is incomplete. */
export function describeDraft(draft: ScheduleDraft): string {
  if (draft.frequency === "custom") {
    const cron = buildCron(draft);
    if (!cron) return "Type a cron schedule to see what it means.";
    if (validateCustom(cron)) return "This does not look like a full cron schedule yet.";
    return describeCron(cron);
  }
  return describeCron(buildCron(draft));
}

/** A short schedule name taken from the goal, used when the visitor leaves the name empty. */
export function deriveName(goal: string): string {
  const text = goal.replace(/\s+/g, " ").trim();
  if (!text) return "Automation";
  if (text.length <= 48) return text;
  const cut = text.slice(0, 48);
  const space = cut.lastIndexOf(" ");
  return `${(space > 24 ? cut.slice(0, space) : cut).trim()}...`;
}

export const GOAL_EXAMPLES = [
  "Summarize the most important AI news for me",
  "Check open support tickets and flag the urgent ones",
  "Write a short status update from this week's missions",
];
