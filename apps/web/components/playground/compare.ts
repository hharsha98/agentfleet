// Pure logic for the Playground: comparison rows, model names, word counts. No React.

import { formatMoney } from "@/components/dash/format";

export type Usage = {
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  latency_ms: number;
};

export type Side = "a" | "b";

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Reads a usage block from the API, tolerating missing fields. */
export function cleanUsage(raw: unknown): Usage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    tokens_in: n(r.tokens_in),
    tokens_out: n(r.tokens_out),
    cost_usd: n(r.cost_usd),
    latency_ms: n(r.latency_ms),
  };
}

/** "Llama 3.3 70b instruct fp8 fast" from "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast". */
export function modelLabel(id: string): string {
  const last = id.split("/").filter(Boolean).pop() ?? id;
  const base = last.replace(/:free$/i, "").replace(/[-_]+/g, " ").trim();
  if (!base) return id;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** Only an explicit ":free" suffix counts as free. We never guess. */
export function isFreeModel(id: string): boolean {
  return /:free$/i.test(id);
}

/** The provider part of an id, for a small caption. Empty when there is none. */
export function modelProvider(id: string): string {
  const parts = id.split("/");
  return parts.length > 1 ? parts[0] : "";
}

export function formatLatency(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export type CompareRow = {
  key: "speed" | "tokens" | "cost" | "words";
  label: string;
  aText: string;
  bText: string;
  /** Bar length 0..1 relative to the larger of the pair. */
  aFrac: number;
  bFrac: number;
  /** Winner when lower is better. "none" for rows with no winner. */
  leader: Side | "tie" | "none";
  /** One plain sentence, or null. */
  note: string | null;
};

function fractions(a: number, b: number): [number, number] {
  const max = Math.max(a, b);
  if (max <= 0) return [0, 0];
  const f = (v: number) => (v <= 0 ? 0 : Math.max(0.03, v / max));
  return [f(a), f(b)];
}

/** Lower wins. `better` is the comparison word, e.g. "faster". */
function lowerBetter(a: number, b: number, same: string, better: string): { leader: Side | "tie"; note: string } {
  if (a === b) return { leader: "tie", note: same };
  const leader: Side = a < b ? "a" : "b";
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  if (low <= 0) return { leader, note: `${leader.toUpperCase()} is ${better}` };
  const ratio = high / low;
  if (ratio < 1.05) return { leader: "tie", note: `About the same ${same.replace(/^Same /, "")}` };
  return { leader, note: `${leader.toUpperCase()} is ${ratio.toFixed(1)}x ${better}` };
}

type Result = { usage: Usage; output: string };

/** The four paired bars. Speed, tokens and cost: lower is better. Length has no winner. */
export function compareRows(a: Result, b: Result): CompareRow[] {
  const ta = a.usage.tokens_in + a.usage.tokens_out;
  const tb = b.usage.tokens_in + b.usage.tokens_out;
  const wa = wordCount(a.output);
  const wb = wordCount(b.output);
  const diff = Math.abs(wa - wb);

  const speed = lowerBetter(a.usage.latency_ms, b.usage.latency_ms, "Same speed", "faster");
  const tokens = lowerBetter(ta, tb, "Same token count", "leaner");
  const cost = lowerBetter(a.usage.cost_usd, b.usage.cost_usd, "Same cost", "cheaper");
  const [sa, sb] = fractions(a.usage.latency_ms, b.usage.latency_ms);
  const [toa, tob] = fractions(ta, tb);
  const [ca, cb] = fractions(a.usage.cost_usd, b.usage.cost_usd);
  const [wfa, wfb] = fractions(wa, wb);

  return [
    {
      key: "speed",
      label: "Speed",
      aText: formatLatency(a.usage.latency_ms),
      bText: formatLatency(b.usage.latency_ms),
      aFrac: sa,
      bFrac: sb,
      leader: speed.leader,
      note: speed.note,
    },
    {
      key: "tokens",
      label: "Tokens (in plus out)",
      aText: ta.toLocaleString("en-US"),
      bText: tb.toLocaleString("en-US"),
      aFrac: toa,
      bFrac: tob,
      leader: tokens.leader,
      note: tokens.note,
    },
    {
      key: "cost",
      label: "Cost",
      aText: formatMoney(a.usage.cost_usd),
      bText: formatMoney(b.usage.cost_usd),
      aFrac: ca,
      bFrac: cb,
      leader: cost.leader,
      note: cost.note,
    },
    {
      key: "words",
      label: "Answer length (words)",
      aText: wa.toLocaleString("en-US"),
      bText: wb.toLocaleString("en-US"),
      aFrac: wfa,
      bFrac: wfb,
      leader: "none",
      note: diff === 0 ? "Same length" : `${wa > wb ? "A" : "B"} wrote ${diff} more ${diff === 1 ? "word" : "words"}`,
    },
  ];
}
