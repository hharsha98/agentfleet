"use client";

// The big card at the top of Chat's start screen and of each Studio page:
// who this agent is, what it gives you, and which tools it can use.

import type { ReactNode } from "react";

import { AGENT_VISUALS, AgentGlyph, hueForSlug } from "@/components/agent-visual";
import { HUE_CARD_BORDER } from "@/components/ui/glow";
import { getStudioConfig, hasStudioConfig, toolWords } from "@/lib/studio-presets";

import { modelText } from "./format";

export type HeroAgent = {
  slug: string;
  name: string;
  description?: string;
  model?: string;
  tools?: string[];
};

/** One plain line about what the agent gives you. */
export function agentValueLine(agent: { slug: string; description?: string }): string {
  if (hasStudioConfig(agent.slug)) return getStudioConfig(agent.slug).value;
  return agent.description?.trim() || getStudioConfig(agent.slug).value;
}

export function AgentHero({
  agent,
  heading = "h2",
  action,
  footer,
}: {
  agent: HeroAgent;
  heading?: "h1" | "h2";
  /** A link or button on the right, e.g. "Open studio". */
  action?: ReactNode;
  /** Replaces the default model line. */
  footer?: ReactNode;
}) {
  const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
  const tools = agent.tools && agent.tools.length ? agent.tools.map(toolWords) : ["Answers from the AI model alone"];
  const Heading = heading;
  return (
    <header className={`af-card ${HUE_CARD_BORDER[hue]} bg-surface-1 p-4 sm:p-5`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <AgentGlyph
          slug={agent.slug}
          name={agent.name}
          size="md"
          className="!h-14 !w-14 !rounded-xl [&_svg]:!h-7 [&_svg]:!w-7"
        />
        <div className="min-w-0 flex-1">
          <Heading className="text-xl font-semibold tracking-tight sm:text-2xl">{agent.name}</Heading>
          <p className="mt-1 text-sm leading-relaxed text-muted">{agentValueLine(agent)}</p>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-1.5 p-0" aria-label="What this agent can use">
            {tools.map((t) => (
              <li key={t} className="rounded-full border border-hairline px-2.5 py-0.5 text-[11px] text-muted">
                {t}
              </li>
            ))}
          </ul>
          <div className="mt-3 text-xs text-muted">
            {footer ?? (
              <p>
                Model: <span className="text-foreground/90">{modelText(agent.model)}</span>
              </p>
            )}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </header>
  );
}
