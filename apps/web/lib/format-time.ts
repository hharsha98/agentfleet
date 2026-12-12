// One shared way to show a clock time with its time zone, so a recorded run
// never reads as "21:24" with no hint of which 21:24. Pure helper, no React.

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/** Parses an API timestamp to epoch ms. Text with no zone offset is read as UTC. */
export function parseZonedMs(value: string | number | Date | null | undefined): number | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = value.trim();
  if (!text) return null;
  const ms = Date.parse(HAS_ZONE.test(text) || !text.includes("T") ? text : `${text}Z`);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * "9 Dec, 22:24 CET": the day and clock time in the viewer's own time zone,
 * with the zone abbreviation. Returns "" when the value is not a usable date.
 * `timeZone` exists for tests; leave it out in the app to use the viewer's zone.
 */
export function formatLocalTime(
  value: string | number | Date | null | undefined,
  timeZone?: string,
): string {
  const ms = parseZonedMs(value);
  if (ms == null) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
    ...(timeZone ? { timeZone } : {}),
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")} ${get("month")}, ${get("hour")}:${get("minute")} ${get("timeZoneName")}`;
}
