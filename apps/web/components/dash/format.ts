// Small pure helpers shared by Playground, Templates, Automations and Usage.
// No React in here, so they run under `npx tsx --test components/dash/format.test.ts`.

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/** Parses an API timestamp. The server sometimes sends no zone: treat that as UTC. */
export function parseApiDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim();
  const d = new Date(HAS_ZONE.test(text) ? text : `${text}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** "in 2 days", "3 hours ago", "just now". Rounds down. */
export function relativeTime(target: Date, now: Date): string {
  const diff = target.getTime() - now.getTime();
  const abs = Math.abs(diff);
  if (abs < MINUTE) return diff > 0 ? "in less than a minute" : "just now";
  let text: string;
  if (abs < HOUR) text = plural(Math.floor(abs / MINUTE), "minute");
  else if (abs < DAY) text = plural(Math.floor(abs / HOUR), "hour");
  else text = plural(Math.floor(abs / DAY), "day");
  return diff > 0 ? `in ${text}` : `${text} ago`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function two(n: number): string {
  return String(n).padStart(2, "0");
}

/** "Fri 12 Dec, 08:30 UTC". */
export function formatUtc(date: Date): string {
  return `${DAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}, ${two(date.getUTCHours())}:${two(date.getUTCMinutes())} UTC`;
}

/** "2026-12-11" for the UTC day of a date. */
export function utcDayKey(date: Date): string {
  return `${date.getUTCFullYear()}-${two(date.getUTCMonth() + 1)}-${two(date.getUTCDate())}`;
}

/** Turns an API `detail` (string, object with message, or a list of messages) into text. */
export function detailText(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((d) => (typeof d === "string" ? d : typeof d?.msg === "string" ? d.msg : ""))
      .filter(Boolean);
    if (parts.length) return parts.join(". ");
  }
  if (detail && typeof detail === "object") {
    const msg = (detail as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }
  return fallback;
}

export const BUSY_TEXT = "The service is busy. Try again in a minute.";

/** "about 12 minutes", from a Retry-After value in seconds ("" when unknown). */
export function waitText(retryAfter: string | null | undefined): string {
  const seconds = Number(retryAfter);
  if (!retryAfter || !Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return "less than a minute";
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `about ${plural(minutes, "minute")}`;
  return `about ${plural(Math.ceil(minutes / 60), "hour")}`;
}

/** The per-visitor limit on actions that start AI work (API 429 with a "Rate limit exceeded" detail). */
export function rateLimitText(retryAfter: string | null | undefined): string {
  const wait = waitText(retryAfter);
  return (
    "You've reached the limit this public demo allows each visitor for starting AI work." +
    (wait ? ` You can start more in ${wait}.` : " Try again a little later.")
  );
}

/**
 * The friendly per-visitor limit sentence when a response is the API's
 * "Rate limit exceeded" 429, else null (so callers keep their own text for
 * every other failure). Pure: pass the status, body `detail` and Retry-After.
 */
export function limitMessage(
  status: number | null,
  detail: unknown,
  retryAfter: string | null | undefined,
): string | null {
  if (status !== 429 || typeof detail !== "string") return null;
  return /rate limit exceeded/i.test(detail) ? rateLimitText(retryAfter) : null;
}

/**
 * One friendly sentence for a failed response. A 429 from the per-visitor
 * limit says how long to wait (Retry-After); any other 429 reads as "busy".
 * Other statuses (e.g. the demo's 409 "holds 25 schedules" cap) show the
 * API's own plain message.
 */
export async function failureText(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  if (res.status === 429) {
    const detail = typeof body?.detail === "string" ? body.detail : "";
    return /rate limit exceeded/i.test(detail) ? rateLimitText(res.headers.get("Retry-After")) : BUSY_TEXT;
  }
  return detailText(body?.detail, `${fallback} (error ${res.status})`);
}

/** Reads `run_id` from a 202 body, or null. */
export function runIdFrom(body: unknown): string | null {
  const id = (body as { run_id?: unknown } | null)?.run_id;
  return typeof id === "string" && id ? id : null;
}

/** Link to a run on the Missions page. */
export function missionHref(runId: string): string {
  return `/missions?run=${encodeURIComponent(runId)}`;
}

/** A finite number, else null. */
export function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 1,234 for small numbers, 12k and 1.2M for big ones. */
export function compactNumber(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `${Math.round(n / 1000)}k`;
  return Math.round(n).toLocaleString("en-US");
}

/** Money with enough decimals for tiny model costs. */
export function formatMoney(n: number): string {
  if (n === 0) return "$0.00";
  if (Math.abs(n) < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}
