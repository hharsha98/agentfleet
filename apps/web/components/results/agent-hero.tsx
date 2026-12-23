"use client";

// The one plain line about what an agent gives you, shown on Chat's start screen.

import { getStudioConfig, hasStudioConfig } from "@/lib/studio-presets";

/** One plain line about what the agent gives you. */
export function agentValueLine(agent: { slug: string; description?: string }): string {
  if (hasStudioConfig(agent.slug)) return getStudioConfig(agent.slug).value;
  return agent.description?.trim() || getStudioConfig(agent.slug).value;
}
