"use client";

import { AgentGlyph } from "@/components/agent-visual";

import { barFractions, formatUsd, type UsagePerAgent } from "./logic";

/** One bar per agent for the last 7 days, scaled by tokens. */
export function AgentBars({ agents }: { agents: UsagePerAgent[] }) {
  if (agents.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center">
        <p className="text-sm font-semibold">No agent activity in the last 7 days</p>
        <p className="mx-auto mt-1 max-w-xs text-[13px] text-muted">Chat with an agent or run a mission and it shows up here.</p>
      </div>
    );
  }
  const fractions = barFractions(agents.map((a) => a.tokens));
  return (
    <ul className="space-y-3">
      {agents.map((a, i) => (
        <li key={a.agent_slug} className="flex items-center gap-3">
          <AgentGlyph slug={a.agent_slug} name={a.agent_name} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="truncate text-sm font-medium">{a.agent_name}</p>
              <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[13px] tabular-nums text-muted">
                <div className="flex items-baseline gap-1.5">
                  <dd className="text-foreground">{a.tokens.toLocaleString("en-US")}</dd>
                  <dt>tokens</dt>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <dd className="text-foreground">{formatUsd(a.cost_usd)}</dd>
                  <dt>cost</dt>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <dd className="text-foreground">{a.messages.toLocaleString("en-US")}</dd>
                  <dt>{a.messages === 1 ? "message" : "messages"}</dt>
                </div>
              </dl>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="kit-t h-full w-full origin-left rounded-full bg-hue-blue"
                style={{ transform: `scaleX(${fractions[i]})` }}
              />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
