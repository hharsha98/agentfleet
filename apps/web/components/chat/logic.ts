// Pure helpers for the Chat page: agent grouping and search for the left
// rail, the deep-link query, and the composer's rules. No React here.

import {
  AGENT_GROUPS,
  CUSTOM_GROUP,
  agentGroup,
  getStudioConfig,
  hasStudioConfig,
  type AgentGroup,
} from "@/lib/studio-presets";
import { askedText } from "@/lib/asked-text";
import { cutText, encodeText } from "@/lib/text-cut";

/** A link that carries typed text: /path?key=text, cut safely (never half an emoji). */
export function textLink(path: string, key: string, text: string, max: number): string {
  return `${path}?${key}=${encodeText(text, max)}`;
}

export type AgentLike = { id: string; slug: string; name: string; description?: string };

/** One plain line for an agent in the rail. */
export function agentLine(agent: { slug: string; description?: string }): string {
  if (hasStudioConfig(agent.slug)) return getStudioConfig(agent.slug).value;
  return agent.description?.trim() || "An agent made in the builder.";
}

/** Case-insensitive search over name, line and group. Empty query keeps all. */
export function filterAgents<T extends AgentLike>(agents: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return agents;
  return agents.filter((a) => {
    const hay = `${a.name} ${agentLine(a)} ${agentGroup(a.slug)}`.toLowerCase();
    return q.split(/\s+/).every((word) => hay.includes(word));
  });
}

export type AgentGroupList<T> = { group: AgentGroup; agents: T[] };

/** Groups in a fixed order, "Made in the builder" last, empty groups left out. */
export function groupAgents<T extends AgentLike>(agents: T[]): AgentGroupList<T>[] {
  const order: AgentGroup[] = [...AGENT_GROUPS, CUSTOM_GROUP];
  const buckets = new Map<AgentGroup, T[]>();
  for (const a of agents) {
    const g = agentGroup(a.slug);
    buckets.set(g, [...(buckets.get(g) ?? []), a]);
  }
  return order.filter((g) => buckets.has(g)).map((g) => ({ group: g, agents: buckets.get(g) ?? [] }));
}

/** The agent named in the link (?agent=slug); with no link, Deep Research if present; else the first one. */
export function pickInitialAgent<T extends AgentLike>(agents: T[], slug: string | null | undefined): T | null {
  if (slug) {
    const hit = agents.find((a) => a.slug === slug);
    if (hit) return hit;
  } else {
    const demo = agents.find((a) => a.slug === "deep-research");
    if (demo) return demo;
  }
  return agents[0] ?? null;
}

// -- Deep link: /chat?agent=<slug>&prompt=<text> ---------------------------------

export const MAX_PROMPT_CHARS = 2000;

/** A query value may be a string, a list (repeated key) or missing. */
export function queryValue(v: string | string[] | undefined): string {
  const one = Array.isArray(v) ? v[0] : v;
  return typeof one === "string" ? one : "";
}

/** The prompt that arrived in the URL. It is only ever prefilled, never sent. */
export function clampPrompt(raw: string): string {
  return cutText(raw, MAX_PROMPT_CHARS);
}

// -- Composer ------------------------------------------------------------------------

export type ComposerState = {
  canSend: boolean;
  /** Plain words for why Send is off, or null when it is on. */
  reason: string | null;
};

export function composerState(args: {
  hasAgent: boolean;
  streaming: boolean;
  text: string;
}): ComposerState {
  if (!args.hasAgent) return { canSend: false, reason: "Pick an agent first." };
  if (args.streaming) return { canSend: false, reason: "The agent is answering. Press Stop to cancel it." };
  if (!args.text.trim()) return { canSend: false, reason: "Type a message or pick a task above." };
  return { canSend: true, reason: null };
}

/** Enter sends, Shift+Enter makes a new line, and a keystroke that confirms an IME word is left alone. */
export function shouldSubmitOnEnter(e: { key: string; shiftKey: boolean; isComposing?: boolean }): boolean {
  return e.key === "Enter" && !e.shiftKey && !e.isComposing;
}

// -- Conversation list -----------------------------------------------------------------------------

export type ChatListItem = {
  id: string;
  agent_id: string;
  title?: string;
  preview?: string;
  created_at: string;
  answered?: boolean;
  message_count?: number;
  sample?: boolean;
};

/** A short, readable title for a saved chat: the first question, cut at a word. */
export function chatTitle(item: Pick<ChatListItem, "preview" | "title">, max = 48): string {
  const clean = askedText(item.preview || item.title || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Untitled chat";
  if (clean.length <= max) return clean;
  const cut = cutText(clean, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.\-]+$/, "")}...`;
}

export type ChatDayGroup<T> = { label: "Today" | "Yesterday" | "Earlier"; items: T[] };

/** Today, Yesterday, Earlier (in the viewer's own days). Empty groups are left out; the order of items is kept. */
export function groupByDay<T extends { created_at: string }>(items: T[], now: number): ChatDayGroup<T>[] {
  const startOf = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const today = startOf(now);
  const day = 86_400_000;
  const buckets: Record<ChatDayGroup<T>["label"], T[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const it of items) {
    const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(it.created_at);
    const ms = Date.parse(hasZone || !it.created_at.includes("T") ? it.created_at : `${it.created_at}Z`);
    if (Number.isNaN(ms) || ms < today - day) buckets.Earlier.push(it);
    else if (ms < today) buckets.Yesterday.push(it);
    else buckets.Today.push(it);
  }
  return (["Today", "Yesterday", "Earlier"] as const)
    .filter((l) => buckets[l].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

export function filterChats<T extends Pick<ChatListItem, "preview" | "title">>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((i) => chatTitle(i, 200).toLowerCase().includes(q));
}
