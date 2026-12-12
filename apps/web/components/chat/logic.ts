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
  return raw.slice(0, MAX_PROMPT_CHARS);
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
