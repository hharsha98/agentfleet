"use client";

// Who used it: the agents of the last 7 days, busiest first. Press one to open it.

import Link from "next/link";
import { useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";

import { barFractions, formatUsd, rankAgents, type UsagePerAgent } from "./logic";

/** How many are listed before "Show all". */
const AT_FIRST = 6;

export function AgentBars({ agents }: { agents: UsagePerAgent[] }) {
  const [all, setAll] = useState(false);
  if (agents.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center">
        <p className="text-sm font-medium text-foreground">No agent used anything in the last 7 days</p>
        <p className="mx-auto mt-1 max-w-xs text-[13px] text-muted">Chat with an agent or run a mission and it shows up here.</p>
        <Link href="/chat" className="kit-focus mt-3 inline-flex items-center gap-1 rounded text-sm text-foreground underline underline-offset-4">
          Try an agent
        </Link>
      </div>
    );
  }
  const ranked = rankAgents(agents);
  const fractions = barFractions(ranked.map((a) => a.tokens));
  const shown = all ? ranked : ranked.slice(0, AT_FIRST);
  return (
    <>
      <ul className="space-y-2">
        {shown.map((a, i) => (
          <li key={a.agent_slug}>
            <Link
              href={`/agents/${encodeURIComponent(a.agent_slug)}`}
              className="kit-focus group flex items-center gap-3 rounded-xl border border-transparent px-2 py-2.5 transition-colors hover:border-hairline hover:bg-white/[0.03]"
            >
              <AgentGlyph slug={a.agent_slug} name={a.agent_name} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="truncate text-sm font-medium text-foreground">{a.agent_name.replace(/\s*\u2192\s*/g, " to ")}</p>
                  <p className="text-[13px] tabular-nums text-muted">
                    <span className="text-foreground">{a.tokens.toLocaleString("en-US")}</span> used, {Math.round(a.share * 100)}% of the total
                    {a.cost_usd > 0 ? `, ${formatUsd(a.cost_usd)}` : ""}
                    {`, ${a.messages.toLocaleString("en-US")} ${a.messages === 1 ? "question" : "questions"}`}
                  </p>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full w-full origin-left rounded-full bg-hue-blue"
                    style={{ transform: `scaleX(${fractions[i]})`, transition: "transform 600ms var(--ease-out)" }}
                  />
                </div>
              </div>
              <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
      {ranked.length > AT_FIRST ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="kit-t kit-focus mt-3 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:text-foreground"
        >
          {all ? "Show fewer" : `Show all ${ranked.length}`}
          <Icon name="chevron-down" className={`h-4 w-4 transition-transform ${all ? "rotate-180" : ""}`} />
        </button>
      ) : null}
    </>
  );
}
