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
