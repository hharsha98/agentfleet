// Pure logic for the Usage page: tolerant parsing, gauges, limit inputs. No React.

import { num } from "@/components/dash/format";

export type UsageToday = { tokens: number; cost_usd: number; messages: number; unpriced_messages: number };
export type UsagePerAgent = { agent_slug: string; agent_name: string; tokens: number; cost_usd: number; messages: number };
export type UsageSummary = { today: UsageToday; per_agent: UsagePerAgent[]; excludes_sample_data: boolean };
export type UsageDaily = { date: string; tokens: number; cost_usd: number; excludes_sample_data: boolean };
export type Budget = {
  id: string;
  agent_id: string | null;
  agent_slug: string | null;
  daily_token_limit: number | null;
  daily_usd_limit: number | null;
};

/** Reads GET /usage/summary. Returns null when it has no usable `today` block. */
export function cleanSummary(data: unknown): UsageSummary | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const t = d.today as Record<string, unknown> | undefined;
  if (!t || typeof t !== "object") return null;
  const perAgent = Array.isArray(d.per_agent) ? d.per_agent : [];
  return {
    today: {
      tokens: num(t.tokens) ?? 0,
      cost_usd: num(t.cost_usd) ?? 0,
      messages: num(t.messages) ?? 0,
      unpriced_messages: num(t.unpriced_messages) ?? 0,
    },
    per_agent: perAgent
      .filter((a) => a && typeof a.agent_slug === "string")
      .map((a) => ({
        agent_slug: a.agent_slug,
        agent_name: typeof a.agent_name === "string" ? a.agent_name : a.agent_slug,
        tokens: num(a.tokens) ?? 0,
        cost_usd: num(a.cost_usd) ?? 0,
        messages: num(a.messages) ?? 0,
      })),
    excludes_sample_data: d.excludes_sample_data === true,
  };
}

/** Reads GET /usage/daily (a plain list; the flag is on each item). */
export function cleanDaily(data: unknown): UsageDaily[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x) => x && typeof x.date === "string")
    .map((x) => ({
      date: x.date,
      tokens: num(x.tokens) ?? 0,
      cost_usd: num(x.cost_usd) ?? 0,
      excludes_sample_data: x.excludes_sample_data === true,
    }));
}

export function cleanBudgets(data: unknown): Budget[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((b) => b && typeof b.id === "string")
    .map((b) => ({
      id: b.id,
      agent_id: typeof b.agent_id === "string" ? b.agent_id : null,
      agent_slug: typeof b.agent_slug === "string" ? b.agent_slug : null,
      daily_token_limit: num(b.daily_token_limit),
      daily_usd_limit: num(b.daily_usd_limit),
    }));
}

/** True when the summary flag or any daily item says seeded sample data is excluded. */
export function samplesExcluded(summary: UsageSummary | null, daily: UsageDaily[]): boolean {
  return summary?.excludes_sample_data === true || daily.some((d) => d.excludes_sample_data);
}

export type GaugeState = "ok" | "warn" | "over";

export type Gauge = {
  /** 0..1, for the bar length. */
  fraction: number;
  /** Real percentage, can pass 100. */
  percent: number;
  state: GaugeState;
};

/** Used against a cap. Null when there is no cap (a missing cap is not the same as zero). */
export function gauge(used: number, cap: number | null): Gauge | null {
  if (cap === null) return null;
  // A cap of zero blocks everything, so it reads as full.
  if (cap <= 0) return { fraction: 1, percent: 100, state: "over" };
  const ratio = Math.max(0, used) / cap;
  return {
    fraction: Math.min(1, ratio),
    percent: Math.round(ratio * 100),
    state: ratio >= 1 ? "over" : ratio >= 0.8 ? "warn" : "ok",
  };
}

export type LimitParse = { ok: true; value: number | null } | { ok: false; error: string };

/** Turns a budget box into a number. Blank means no cap. */
export function parseLimit(text: string, kind: "tokens" | "usd"): LimitParse {
  const t = text.trim().replace(/,/g, "");
  if (t === "") return { ok: true, value: null };
  if (kind === "tokens") {
    if (!/^\d+$/.test(t)) return { ok: false, error: "Use a whole number, like 50000." };
    return { ok: true, value: Number(t) };
  }
  const money = t.replace(/^\$/, "");
  if (!/^\d+(\.\d+)?$/.test(money)) return { ok: false, error: "Use an amount like 1.50." };
  return { ok: true, value: Number(money) };
}

/** Bar length 0..1 for each row, relative to the biggest. Zero rows stay at zero. */
export function barFractions(values: number[]): number[] {
  const max = Math.max(0, ...values);
  if (max <= 0) return values.map(() => 0);
  return values.map((v) => (v <= 0 ? 0 : Math.max(0.02, v / max)));
}

/** Dollar text. A true zero reads "$0.00"; anything else keeps enough decimals to be exact. */
export function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (Math.abs(n) >= 0.0001) return `$${n.toFixed(4)}`;
  return `$${n.toPrecision(2)}`;
}

/** "Dec 5" style label for a YYYY-MM-DD date, no time zone shift. */
export function shortDate(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(m[1]) - 1] ?? m[1]} ${Number(m[2])}`;
}

// ---------- The big gauge, in words ----------

/** About how many more questions like today's fit under the token cap. Null when it cannot be told. */
export function moreQuestions(used: number, cap: number | null, messages: number): number | null {
  if (cap === null || cap <= 0 || messages <= 0 || used <= 0) return null;
  const perQuestion = used / messages;
  const left = cap - used;
  if (left <= 0) return 0;
  const n = left / perQuestion;
  // "About" numbers read better rounded: exact below 10, to 5 up to 100, to 50 above that.
  if (n < 10) return Math.max(1, Math.floor(n));
  if (n < 100) return Math.round(n / 5) * 5;
  return Math.round(n / 50) * 50;
}

export type GaugeWords = { headline: string; detail: string };

/** One headline and one sentence for the big gauge. */
export function gaugeWords(g: Gauge | null, more: number | null, used: number, resetNote: string): GaugeWords {
  if (!g) {
    return {
      headline: used > 0 ? "No daily limit is set" : "Nothing used yet today",
      detail: used > 0 ? "Everyone can keep going until the model or the demo stops them." : "The count starts when an agent answers its first question.",
    };
  }
  if (g.state === "over") {
    return { headline: "The daily limit is reached", detail: `Agents answer with a short limit message until the count starts again. ${resetNote}` };
  }
  const left = more === null ? "" : more === 0 ? "Less than one more question fits." : `About ${more.toLocaleString("en-US")} more questions like today's fit.`;
  if (g.state === "warn") return { headline: "Close to the daily limit", detail: `${left} ${resetNote}`.trim() };
  return { headline: used > 0 ? "Plenty left" : "Nothing used yet today", detail: `${left} ${resetNote}`.trim() };
}

// ---------- The chart ----------

export type DayRow = { date: string; tokens: number; cost_usd: number };

/** The last `n` days, oldest first. Dates the API did not send are not invented. */
export function lastDays(daily: UsageDaily[], n: number): DayRow[] {
  const sorted = [...daily].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.slice(-n).map((d) => ({ date: d.date, tokens: d.tokens, cost_usd: d.cost_usd }));
}

/** Bar heights 0..1 for the chosen measure. A day with nothing stays at zero. */
export function dayFractions(rows: DayRow[], metric: "tokens" | "cost"): number[] {
  return barFractions(rows.map((r) => (metric === "tokens" ? r.tokens : r.cost_usd)));
}

/** The day label read out for one bar. */
export function daySentence(r: DayRow, metric: "tokens" | "cost"): string {
  if (metric === "tokens") return `${shortDate(r.date)}: ${r.tokens.toLocaleString("en-US")} tokens`;
  return `${shortDate(r.date)}: ${r.cost_usd > 0 ? formatUsd(r.cost_usd) : "not priced"}`;
}

export function sumDays(rows: DayRow[]): { tokens: number; cost_usd: number; busyDays: number } {
  return rows.reduce(
    (a, r) => ({ tokens: a.tokens + r.tokens, cost_usd: a.cost_usd + r.cost_usd, busyDays: a.busyDays + (r.tokens > 0 ? 1 : 0) }),
    { tokens: 0, cost_usd: 0, busyDays: 0 },
  );
}

// ---------- "What would this cost elsewhere?" ----------

/** Example prices per one million tokens. They are made up for the picture, never a vendor's real prices. */
export const PRICE_LEVELS = [
  { id: "small", label: "Small model", per1m: 0.5, hint: "Fast and cheap" },
  { id: "mid", label: "Everyday model", per1m: 3, hint: "A good all-rounder" },
  { id: "large", label: "Top model", per1m: 15, hint: "Best answers, highest price" },
] as const;

export const QUESTION_STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000] as const;

export const LENGTH_STEPS = [
  { id: "short", label: "Short answers", tokens: 400 },
  { id: "medium", label: "Medium answers", tokens: 1200 },
  { id: "long", label: "Long answers", tokens: 3500 },
] as const;

/** Cost for a 30-day month. */
export function monthlyCost(questionsPerDay: number, tokensPerQuestion: number, per1m: number): number {
  if (![questionsPerDay, tokensPerQuestion, per1m].every((n) => Number.isFinite(n) && n >= 0)) return 0;
  return (questionsPerDay * tokensPerQuestion * 30 * per1m) / 1_000_000;
}

/** "$12" for round amounts, cents for small ones, "$1,200" with thousands. */
export function priceText(n: number): string {
  if (n === 0) return "$0";
  if (n < 1) return `$${n.toFixed(2)}`;
  if (n < 100) return `$${n.toFixed(2).replace(/\.00$/, "")}`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

/** An editable price box: a plain number, at most a thousand dollars per million. */
export function parsePrice(text: string): number | null {
  const t = text.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n <= 1000 ? n : null;
}

/** Agents ranked by tokens, busiest first, with each one's share of the total. */
export function rankAgents(rows: UsagePerAgent[]): (UsagePerAgent & { share: number })[] {
  const total = rows.reduce((a, r) => a + r.tokens, 0);
  return [...rows].sort((a, b) => b.tokens - a.tokens).map((r) => ({ ...r, share: total > 0 ? r.tokens / total : 0 }));
}

// ------------------------------------------------------------ limit preview

/** The top of the "what would happen" slider: twice today's use, in whole thousands (at least 1,000). */
export function previewMax(todayTokens: number): number {
  return Math.max(1000, Math.ceil((Math.max(0, todayTokens) * 2) / 1000) * 1000);
}

/** How much of today's use would fit under a daily limit; the rest would be turned away. */
export function previewFit(todayTokens: number, limit: number): { fits: number; over: number } {
  const used = Math.max(0, todayTokens);
  const fits = Math.min(used, Math.max(0, limit));
  return { fits, over: used - fits };
}
