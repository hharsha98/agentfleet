// Evidence board logic: which sources the answer really used, grouping by
// website, the "used only" filter, and the research brief request.

import { urlKey, urlKeysIn } from "@/components/results/source-match";
import type { Source } from "@/components/studio/tool-meta";

export type EvidenceSource = Source & { used: boolean };

/** A source counts as used when its link appears in the answer text. */
export function markUsed(sources: readonly Source[], answer: string): EvidenceSource[] {
  const keys = urlKeysIn(answer);
  return sources.map((s) => ({ ...s, used: keys.has(urlKey(s.url)) }));
}

export type DomainGroup = { domain: string; sources: EvidenceSource[] };

/** Groups keep the order in which each website first appears. */
export function groupByDomain(sources: readonly EvidenceSource[]): DomainGroup[] {
  const groups = new Map<string, DomainGroup>();
  for (const s of sources) {
    const domain = s.domain || "unknown";
    const g = groups.get(domain) ?? { domain, sources: [] };
    g.sources.push(s);
    groups.set(domain, g);
  }
  return [...groups.values()];
}

/** Best first: sources the answer used come before the rest; ties keep their order. */
export function bestFirst(sources: readonly EvidenceSource[]): EvidenceSource[] {
  return sources
    .map((s, i) => ({ s, i, k: (s.used ? 0 : 2) + (s.snippet ? 0 : 1) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.s);
}

/** A website only gets its own group from three sources up; the rest is one plain list. */
export function arrange(sources: readonly EvidenceSource[]): { groups: DomainGroup[]; rest: EvidenceSource[] } {
  const all = groupByDomain(sources);
  const big = all.filter((g) => g.sources.length >= 3).map((g) => ({ ...g, sources: bestFirst(g.sources) }));
  const bigNames = new Set(big.map((g) => g.domain));
  return { groups: big, rest: bestFirst(sources.filter((s) => !bigNames.has(s.domain || "unknown"))) };
}

export function summary(sources: readonly EvidenceSource[]): string {
  const used = sources.filter((s) => s.used).length;
  const n = sources.length;
  return `Found ${n} ${n === 1 ? "source" : "sources"}, used ${used}`;
}

// -- The bench ---------------------------------------------------------------

export const OUTPUTS = [
  { id: "short", label: "Short answer", text: "a short answer of one or two paragraphs", icon: "chat" },
  { id: "report", label: "Report", text: "a structured report with headings", icon: "scroll-text" },
  { id: "table", label: "Comparison table", text: "a comparison table, one row per option", icon: "layers" },
  { id: "timeline", label: "Timeline", text: "a timeline of dated events, oldest first", icon: "clock" },
] as const;
export const DEPTHS = [
  { id: "quick", label: "Quick look", text: "Do a quick look: two or three sources are enough." },
  { id: "normal", label: "Normal", text: "" },
  { id: "thorough", label: "Thorough", text: "Be thorough: check at least eight different sources and say where they disagree." },
] as const;
export const RECENCY = [
  { id: "any", label: "Any time", text: "" },
  { id: "year", label: "This year", text: "Only use sources published in the last 12 months." },
  { id: "month", label: "Last month", text: "Only use sources published in the last 30 days." },
] as const;

export type OutputId = (typeof OUTPUTS)[number]["id"];
export type DepthId = (typeof DEPTHS)[number]["id"];
export type RecencyId = (typeof RECENCY)[number]["id"];

export type ResearchKind = "plain" | "companies" | "pages";

export type ResearchBrief = {
  question: string;
  output: OutputId;
  depth: DepthId;
  recency: RecencyId;
  /** Company names or page addresses, up to three. */
  items: string[];
};

export const MAX_ITEMS = 3;

/** Which extra field an agent's bench shows. */
export function kindFor(slug: string): ResearchKind {
  if (slug === "market-intelligence" || slug === "competitor-monitor") return "companies";
  if (slug === "web-navigator") return "pages";
  return "plain";
}

export const DEFAULT_QUESTIONS: Record<string, string> = {
  "deep-research": "What is the state of solid-state batteries, and when could they reach cars?",
  "market-intelligence": "How do these companies compare on pricing and focus?",
  "clinical-research": "What does recent research say about vitamin D and sleep?",
  "patent-scout": "Which companies hold patents on silicon anode batteries?",
  "competitor-monitor": "What changed for these companies recently?",
  "web-navigator": "What does each of these pages say about pricing?",
};

export const DEFAULT_ITEMS: Record<ResearchKind, string[]> = {
  plain: [],
  companies: ["Stripe", "Adyen"],
  pages: ["https://example.com"],
};

/** A web address the agent can read: http or https, with a real host. */
export function checkPage(raw: string): { ok: boolean; url: string } {
  const text = raw.trim();
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const u = new URL(withScheme);
    const ok = (u.protocol === "https:" || u.protocol === "http:") && /\.[a-z]{2,}$/i.test(u.hostname);
    return { ok, url: ok ? u.toString() : text };
  } catch {
    return { ok: false, url: text };
  }
}

export function composeResearchRequest(slug: string, b: ResearchBrief): string {
  const kind = kindFor(slug);
  const out = OUTPUTS.find((o) => o.id === b.output) ?? OUTPUTS[1];
  const depth = DEPTHS.find((d) => d.id === b.depth) ?? DEPTHS[1];
  const recency = RECENCY.find((r) => r.id === b.recency) ?? RECENCY[0];
  const question = b.question.trim() || DEFAULT_QUESTIONS[slug] || DEFAULT_QUESTIONS["deep-research"];
  const items = b.items.map((i) => i.trim()).filter(Boolean).slice(0, MAX_ITEMS);
  const subject =
    kind === "companies" && items.length
      ? `Companies: ${items.join(", ")}.`
      : kind === "pages" && items.length
        ? `Read these pages: ${items.join(", ")}.`
        : "";
  return [
    `Research question: ${question}`,
    subject,
    `Write ${out.text}.`,
    depth.text,
    recency.text,
    "Cite every claim with a link to its source, written out in full so I can open it.",
  ]
    .filter(Boolean)
    .join(" ");
}
