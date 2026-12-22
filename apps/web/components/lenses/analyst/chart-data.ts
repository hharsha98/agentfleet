// Everything the Data Analyst lens works out from the real rows, in plain
// functions: which table to use, which column is the label and which the
// number, a sensible chart, a headline sentence, sorting and CSV. The headline
// is computed from the rows, never written by an AI.

import type { Cell, ToolData } from "@/lib/tool-data";
import { parseToolData } from "@/lib/tool-data";

export type TableData = Extract<ToolData, { kind: "table" }>;
export type ChartKind = "bar" | "line" | "donut" | "table";

export type Series = {
  labelColumn: string;
  valueColumn: string;
  labels: string[];
  values: number[];
  /** The labels are dates or months, so order matters. */
  timeline: boolean;
};

/** The structured result a step carries (the studio adds `data` to steps). */
export function stepTable(step: { tool?: string; data?: unknown }): TableData | undefined {
  const parsed = parseToolData(step.data);
  return parsed?.kind === "table" ? parsed : undefined;
}

/** The last table any step returned. */
export function lastTable(steps: readonly { tool?: string; data?: unknown }[]): TableData | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    const t = stepTable(steps[i]);
    if (t && t.rows.length > 0) return t;
  }
  return undefined;
}

/** The SQL the agent ran in the step that produced the last table. */
export function lastQuery(steps: readonly { tool?: string; data?: unknown; args?: Record<string, unknown> }[]): string | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    if (stepTable(steps[i])) {
      const q = steps[i].args?.query;
      return typeof q === "string" && q.trim() ? q.trim() : undefined;
    }
  }
  return undefined;
}

const DATE_RE = /^\d{4}-\d{2}(-\d{2})?([T ].*)?$/;
const MONTH_NAME_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}$/i;

export function isDateLabel(s: string): boolean {
  return DATE_RE.test(s) || MONTH_NAME_RE.test(s);
}

const isNum = (c: Cell): c is number => typeof c === "number" && Number.isFinite(c);

/** Short label for a date: 2025-03-01 becomes 2025-03. */
export function shortLabel(s: string): string {
  const m = /^(\d{4}-\d{2})-\d{2}/.exec(s);
  return m ? m[1] : s;
}

export function toSeries(table: TableData): Series | null {
  if (table.columns.length < 2 || table.rows.length === 0) return null;
  const numeric = table.columns
    .map((_, i) => i)
    .filter((i) => i > 0 && table.rows.every((r) => isNum(r[i])));
  if (numeric.length === 0) return null;
  const v = numeric[0];
  const labels = table.rows.map((r) => (r[0] === null ? "(none)" : shortLabel(String(r[0]))));
  return {
    labelColumn: table.columns[0],
    valueColumn: table.columns[v],
    labels,
    values: table.rows.map((r) => r[v] as number),
    timeline: labels.every(isDateLabel),
  };
}

export function defaultChart(series: Series | null, rowCount: number): ChartKind {
  if (!series) return "table";
  if (series.timeline && series.labels.length >= 3) return "line";
  if (rowCount > 30) return "table";
  return "bar";
}

/** Which charts make sense for these rows. The table is always possible. */
export function chartChoices(series: Series | null): ChartKind[] {
  if (!series) return ["table"];
  const out: ChartKind[] = ["bar"];
  if (series.labels.length >= 3) out.push("line");
  if (series.labels.length >= 2 && series.labels.length <= 6 && series.values.every((x) => x >= 0) && series.values.some((x) => x > 0)) {
    out.push("donut");
  }
  out.push("table");
  return out;
}

export type SortOrder = "original" | "high" | "low";

export function sortSeries(series: Series, order: SortOrder): Series {
  if (order === "original") return series;
  const idx = series.values.map((_, i) => i).sort((a, b) => (order === "high" ? series.values[b] - series.values[a] : series.values[a] - series.values[b]));
  return { ...series, labels: idx.map((i) => series.labels[i]), values: idx.map((i) => series.values[i]) };
}

/** "Mar 2025" or "2025-03(-01)" as a number that sorts by date; NaN when it is neither. */
function dateKey(label: string): number {
  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(label);
  if (iso) return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3] ?? 0);
  const named = /^([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec(label);
  if (!named) return NaN;
  const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[1].toLowerCase());
  return month < 0 ? NaN : Number(named[2]) * 10000 + (month + 1) * 100;
}

/** A timeline in date order (a line drawn in value order would zigzag). Other series stay as they are. */
export function timelineOrder(series: Series): Series {
  if (!series.timeline) return series;
  const keys = series.labels.map(dateKey);
  if (keys.some(Number.isNaN)) return series;
  const idx = series.labels.map((_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b);
  return { ...series, labels: idx.map((i) => series.labels[i]), values: idx.map((i) => series.values[i]) };
}

/** Where each bar sits, in percent of the track, so bars grow from a zero line in both directions. */
export function barSpans(values: number[]): { zero: number; bars: { left: number; width: number; negative: boolean }[] } {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const zero = (-lo / span) * 100 || 0;
  return {
    zero,
    bars: values.map((v) => {
      const width = (Math.abs(v) / span) * 100;
      return v < 0 ? { left: zero - width, width, negative: true } : { left: zero, width, negative: false };
    }),
  };
}

/** An axis number: whole numbers for big ranges, decimals kept for small ones. */
export function formatTick(value: number, span: number): string {
  const digits = span >= 100 ? 0 : span >= 10 ? 1 : 2;
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function formatNumber(n: number): string {
  if (Number.isInteger(n)) return n.toLocaleString("en-US");
  return n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 10 ? 2 : 1 });
}

/** One plain sentence about the rows, computed here. Empty when nothing safe can be said. */
export function headline(series: Series | null): string {
  if (!series || series.values.length === 0) return "";
  const { labels, values, timeline } = series;
  const total = values.reduce((a, b) => a + b, 0);
  let top = 0;
  values.forEach((v, i) => {
    if (v > values[top]) top = i;
  });
  if (timeline && values.length >= 2) {
    const last = values[values.length - 1];
    const prev = values[values.length - 2];
    const base = `The highest is ${labels[top]} with ${formatNumber(values[top])}.`;
    if (prev !== 0) {
      const pct = Math.round(((last - prev) / Math.abs(prev)) * 100);
      const dir = pct > 0 ? "higher" : pct < 0 ? "lower" : "the same";
      return pct === 0 ? `${base} The latest, ${labels[labels.length - 1]}, is the same as the one before.` : `${base} The latest, ${labels[labels.length - 1]}, is ${Math.abs(pct)}% ${dir} than the one before.`;
    }
    return base;
  }
  if (values.length === 1) return `${labels[0]} is ${formatNumber(values[0])}.`;
  const allPositive = values.every((v) => v >= 0) && total > 0;
  const lead = `${labels[top]} is the highest with ${formatNumber(values[top])}.`;
  return allPositive ? `${lead} That is ${Math.round((values[top] / total) * 100)}% of the total.` : lead;
}

function csvCell(c: Cell): string {
  if (c === null) return "";
  const s = String(c);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(table: TableData): string {
  return [table.columns.map((c) => csvCell(c)).join(","), ...table.rows.map((r) => r.map(csvCell).join(","))].join("\n");
}

/** "total_revenue" becomes "Total revenue". */
export function friendlyColumn(name: string): string {
  const s = name.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
