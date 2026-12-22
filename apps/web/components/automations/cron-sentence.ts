// "Every weekday at 09:00" <-> the server's cron text. Pure logic, no React.
//
// The server reads cron in UTC. Visitors think in their own clock, so every
// conversion here takes a time zone name (an IANA name such as "Europe/Berlin")
// and a reference moment. The offset of a zone changes twice a year, so the
// conversion uses the offset that applies at the NEXT run after `ref`. After a
// clock change a saved schedule keeps its UTC time, so it can drift by an hour
// in local time; the page says so in its Details fold.

export type Cadence = "hourly" | "daily" | "weekdays" | "weekly" | "monthly";

export type Sentence = {
  cadence: Cadence;
  /** Local time of day. For "hourly" only the minute counts. */
  hour: number;
  minute: number;
  /** Local weekdays for "weekly": 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** Local day of the month for "monthly" (1 to 27). */
  dayOfMonth: number;
};

export const DEFAULT_SENTENCE: Sentence = { cadence: "daily", hour: 9, minute: 0, days: [1], dayOfMonth: 1 };

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Monday first, for pickers. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const CUSTOM_TEXT = "Custom schedule";

const MINUTE = 60_000;
const DAY_MS = 86_400_000;

function two(n: number): string {
  return String(n).padStart(2, "0");
}

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}

export function timeText(hour: number, minute: number): string {
  return `${two(clamp(hour, 0, 23))}:${two(clamp(minute, 0, 59))}`;
}

// ---- time zones -----------------------------------------------------------

/** The visitor's own zone, or UTC when the browser will not say. */
export function localZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    });
    formatters.set(zone, f);
  }
  return f;
}

/** The wall clock in `zone` at the instant `ms`. Falls back to UTC for an unknown zone. */
export function zonedParts(ms: number, zone: string): Parts {
  let f: Intl.DateTimeFormat;
  try {
    f = formatterFor(zone);
  } catch {
    f = formatterFor("UTC");
  }
  const out: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(ms))) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    weekday: DAY_SHORT.indexOf(out.weekday as (typeof DAY_SHORT)[number]),
  };
}

/** How far the zone's clock is ahead of UTC at `ms`, in milliseconds. */
export function offsetMs(ms: number, zone: string): number {
  const p = zonedParts(ms, zone);
  const floored = ms - (((ms % MINUTE) + MINUTE) % MINUTE);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - floored;
}

/** The instant at which the wall clock in `zone` shows this date and time. */
function localToUtc(y: number, mo: number, d: number, h: number, mi: number, zone: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetMs(guess, zone);
  const second = guess - offsetMs(first, zone);
  return second;
}

/** The first moment after `ref` at which the local clock shows `hour:minute` on a day that `fits`. */
function nextLocal(
  ref: number,
  zone: string,
  hour: number,
  minute: number,
  fits: (day: Parts) => boolean,
): number | null {
  const start = zonedParts(ref, zone);
  const base = Date.UTC(start.year, start.month - 1, start.day);
  for (let i = 0; i <= 400; i++) {
    const date = new Date(base + i * DAY_MS);
    const y = date.getUTCFullYear();
    const mo = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    const day: Parts = { year: y, month: mo, day: d, hour, minute, weekday: date.getUTCDay() };
    if (!fits(day)) continue;
    const at = localToUtc(y, mo, d, hour, minute, zone);
    if (at > ref) return at;
  }
  return null;
}

// ---- sentence to cron -----------------------------------------------------

function dowField(days: Iterable<number>): string {
  const set = [...new Set(days)].sort((a, b) => a - b);
  if (set.length === 7) return "*";
  if (set.join(",") === "1,2,3,4,5") return "1-5";
  return set.join(",");
}

/** The cron text (UTC) for a sentence said in `zone`. Always five fields. */
export function sentenceToCron(s: Sentence, zone: string, ref: number = Date.now()): string {
  const hour = clamp(s.hour, 0, 23);
  const minute = clamp(s.minute, 0, 59);

  if (s.cadence === "hourly") {
    const shiftMinutes = Math.round(offsetMs(ref, zone) / MINUTE) % 60;
    return `${(((minute - shiftMinutes) % 60) + 60) % 60} * * * *`;
  }

  if (s.cadence === "daily") {
    const at = nextLocal(ref, zone, hour, minute, () => true) ?? ref;
    const u = new Date(at);
    return `${u.getUTCMinutes()} ${u.getUTCHours()} * * *`;
  }

  if (s.cadence === "monthly") {
    const dom = clamp(s.dayOfMonth, 1, 27);
    const at = nextLocal(ref, zone, hour, minute, (d) => d.day === dom) ?? ref;
    const u = new Date(at);
    // The 1st at a very early local time is the LAST day of the month in UTC.
    const dayField = dom === 1 && u.getUTCDate() > 27 ? "L" : String(u.getUTCDate());
    return `${u.getUTCMinutes()} ${u.getUTCHours()} ${dayField} * *`;
  }

  const localDays = s.cadence === "weekdays" ? [1, 2, 3, 4, 5] : s.days.length ? s.days.map((d) => clamp(d, 0, 6)) : [1];
  const utcDays: number[] = [];
  let first: Date | null = null;
  for (const d of localDays) {
    const at = nextLocal(ref, zone, hour, minute, (day) => day.weekday === d) ?? ref;
    const u = new Date(at);
    first ??= u;
    utcDays.push(u.getUTCDay());
  }
  const u = first ?? new Date(ref);
  return `${u.getUTCMinutes()} ${u.getUTCHours()} * * ${dowField(utcDays)}`;
}

// ---- cron fields ----------------------------------------------------------

type Field = { values: Set<number>; star: boolean; last?: boolean };

function parseField(text: string, min: number, max: number, allowLast = false): Field | null {
  if (text === "*") return { values: new Set(Array.from({ length: max - min + 1 }, (_, i) => min + i)), star: true };
  if (allowLast && text === "L") return { values: new Set(), star: false, last: true };
  const values = new Set<number>();
  for (const piece of text.split(",")) {
    const m = /^(\*|\d{1,2})(?:-(\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(piece);
    if (!m) return null;
    const step = m[3] ? Number(m[3]) : 1;
    if (step < 1) return null;
    let from: number;
    let to: number;
    if (m[1] === "*") {
      from = min;
      to = max;
    } else {
      from = Number(m[1]);
      to = m[2] ? Number(m[2]) : m[3] ? max : from;
    }
    if (from < min || to > max || from > to) return null;
    for (let v = from; v <= to; v += step) values.add(v);
  }
  return values.size ? { values, star: false } : null;
}

type Parsed = { minute: Field; hour: Field; dom: Field; month: Field; dow: Field };

function parseCron(cron: string): Parsed | null {
  const parts = cron.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5) return null;
  const minute = parseField(parts[0], 0, 59);
  const hour = parseField(parts[1], 0, 23);
  const dom = parseField(parts[2], 1, 31, true);
  const month = parseField(parts[3], 1, 12);
  const dowRaw = parseField(parts[4], 0, 7);
  if (!minute || !hour || !dom || !month || !dowRaw) return null;
  const dow: Field = { values: new Set([...dowRaw.values].map((d) => d % 7)), star: dowRaw.star };
  return { minute, hour, dom, month, dow };
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The next `count` run times (UTC instants) of a cron text after `ref`. Empty for text it cannot read. */
export function nextRuns(cron: string, ref: number, count: number): number[] {
  const p = parseCron(cron);
  if (!p) return [];
  const out: number[] = [];
  const start = new Date(ref);
  const base = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const hours = [...p.hour.values].sort((a, b) => a - b);
  const minutes = [...p.minute.values].sort((a, b) => a - b);
  for (let i = 0; i <= 800 && out.length < count; i++) {
    const day = new Date(base + i * DAY_MS);
    if (!p.month.values.has(day.getUTCMonth() + 1)) continue;
    const dayOfMonth = day.getUTCDate();
    const domHit = p.dom.last
      ? dayOfMonth === lastDayOfMonth(day.getUTCFullYear(), day.getUTCMonth() + 1)
      : p.dom.values.has(dayOfMonth);
    const dowHit = p.dow.values.has(day.getUTCDay());
    // Classic cron: when both day fields are restricted, either one may match.
    const bothRestricted = !p.dom.star && !p.dow.star;
    const dayOk = bothRestricted ? domHit || dowHit : domHit && dowHit;
    if (!dayOk) continue;
    for (const h of hours) {
      for (const m of minutes) {
        const at = base + i * DAY_MS + h * 3_600_000 + m * MINUTE;
        if (at > ref) {
          out.push(at);
          if (out.length >= count) return out;
        }
      }
    }
  }
  return out;
}

// ---- cron to sentence -----------------------------------------------------

/** The sentence a cron text says in `zone`, or null for a shape the friendly builder does not know. */
export function cronToSentence(cron: string, zone: string, ref: number = Date.now()): Sentence | null {
  const p = parseCron(cron);
  if (!p) return null;
  const single = (f: Field) => (f.star || f.last || f.values.size !== 1 ? null : [...f.values][0]);
  if (!p.month.star) return null;
  const minute = single(p.minute);
  if (minute === null) return null;

  // Every hour at a fixed minute.
  if (p.hour.star) {
    if (!p.dom.star || !p.dow.star) return null;
    const shift = Math.round(offsetMs(ref, zone) / MINUTE) % 60;
    return { ...DEFAULT_SENTENCE, cadence: "hourly", hour: 0, minute: (((minute + shift) % 60) + 60) % 60 };
  }
  const hour = single(p.hour);
  if (hour === null) return null;

  // One run per matching UTC day: find its next real occurrence and read it on the local clock.
  const local = (at: number | null): Parts | null => (at === null ? null : zonedParts(at, zone));

  if (!p.dom.star || p.dom.last) {
    if (!p.dow.star) return null;
    const dom = p.dom.last ? "L" : single(p.dom);
    if (dom === null) return null;
    const runs = nextRuns(cron, ref, 1);
    const at = local(runs[0] ?? null);
    if (!at || at.day > 27) return null;
    return { ...DEFAULT_SENTENCE, cadence: "monthly", hour: at.hour, minute: at.minute, dayOfMonth: at.day };
  }

  // Daily or weekly: read the local weekday of the next run on each matching UTC weekday.
  const utcDays = p.dow.star ? [0, 1, 2, 3, 4, 5, 6] : [...p.dow.values];
  const localDays = new Set<number>();
  let clock: Parts | null = null;
  for (const d of utcDays) {
    const runs = nextRuns(`${minute} ${hour} * * ${d}`, ref, 1);
    const at = local(runs[0] ?? null);
    if (!at) return null;
    clock ??= at;
    localDays.add(at.weekday);
  }
  if (!clock) return null;
  const days = [...localDays].sort((a, b) => a - b);
  const base = { hour: clock.hour, minute: clock.minute, dayOfMonth: 1 };
  if (days.length === 7) return { ...base, cadence: "daily", days: [1] };
  if (days.join(",") === "1,2,3,4,5") return { ...base, cadence: "weekdays", days: [1, 2, 3, 4, 5] };
  return { ...base, cadence: "weekly", days };
}

// ---- words ----------------------------------------------------------------

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st, 22nd. */
export function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
}

/** The days of a weekly sentence in a natural order: Monday first. */
export function sortedDays(days: number[]): number[] {
  return WEEK_ORDER.filter((d) => days.includes(d));
}

/** "Every weekday at 09:00". */
export function describeSentence(s: Sentence): string {
  const time = timeText(s.hour, s.minute);
  switch (s.cadence) {
    case "hourly":
      return s.minute === 0 ? "Every hour, on the hour" : `Every hour, ${s.minute} minutes past`;
    case "daily":
      return `Every day at ${time}`;
    case "weekdays":
      return `Every weekday at ${time}`;
    case "weekly": {
      const days = sortedDays(s.days.length ? s.days : [1]);
      return `Every ${joinNames(days.map((d) => DAY_NAMES[d]))} at ${time}`;
    }
    case "monthly":
      return `On the ${ordinal(s.dayOfMonth)} of every month at ${time}`;
  }
}

/** The plain words for a cron text on the visitor's clock, or "Custom schedule". */
export function describeCronLocal(cron: string, zone: string, ref: number = Date.now()): string {
  const s = cronToSentence(cron, zone, ref);
  return s ? describeSentence(s) : CUSTOM_TEXT;
}

/** A friendly zone name for display: "Europe/Berlin" becomes "Berlin time". */
export function zoneLabel(zone: string): string {
  if (zone === "UTC" || zone === "Etc/UTC") return "UTC";
  const city = zone.split("/").pop() ?? zone;
  return `${city.replace(/_/g, " ")} time`;
}

/** "today 09:00", "tomorrow 09:00", "Thursday 09:00", then "Thu 7 Jan, 09:00". */
export function formatWhen(at: number, ref: number, zone: string): string {
  const a = zonedParts(at, zone);
  const r = zonedParts(ref, zone);
  const diff = Math.round((Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(r.year, r.month - 1, r.day)) / DAY_MS);
  const time = timeText(a.hour, a.minute);
  if (diff <= 0) return `today ${time}`;
  if (diff === 1) return `tomorrow ${time}`;
  if (diff < 7) return `${DAY_NAMES[a.weekday]} ${time}`;
  const month = new Date(Date.UTC(a.year, a.month - 1, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return `${DAY_SHORT[a.weekday]} ${a.day} ${month}, ${time}`;
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** "3 hours 12 minutes", "5 minutes", "2 days 4 hours", "less than a minute". */
export function untilText(at: number, ref: number): string {
  const diff = at - ref;
  if (diff < MINUTE) return "less than a minute";
  const minutes = Math.floor(diff / MINUTE);
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${plural(hours, "hour")} ${plural(rest, "minute")}` : plural(hours, "hour");
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${plural(days, "day")} ${plural(restHours, "hour")}` : plural(days, "day");
}

/** True when the server's rule lets a job run every hour (the shared demo allows one run an hour). */
export function hourlyAllowed(minGapSeconds: number | null | undefined): boolean {
  return typeof minGapSeconds !== "number" || minGapSeconds <= 3600;
}

// ---- the dial -------------------------------------------------------------

/** Degrees on a 24-hour dial: midnight at the top, going clockwise. */
export function dialAngle(hour: number, minute: number): number {
  return ((hour * 60 + minute) / 1440) * 360;
}

/** Local time of day (hour and minute) of an instant. */
export function localClock(at: number, zone: string): { hour: number; minute: number; weekday: number } {
  const p = zonedParts(at, zone);
  return { hour: p.hour, minute: p.minute, weekday: p.weekday };
}

/** The instant at which the local day `plusDays` from `ref` begins (00:00 on the zone's clock). */
export function localDayStart(ref: number, zone: string, plusDays = 0): number {
  const p = zonedParts(ref, zone);
  const date = new Date(Date.UTC(p.year, p.month - 1, p.day) + plusDays * DAY_MS);
  return localToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), 0, 0, zone);
}
