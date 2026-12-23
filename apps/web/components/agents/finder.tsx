"use client";

// "What do you need done?": one big text field, six example chips, and a plain
// answer line that updates as you type. The ranking itself is in lib/agent-finder.ts.

import { useId } from "react";

import type { Agent } from "@/components/builder/builder-logic";
import { IconButton, LinkButton, Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";
import { FINDER_EXAMPLES, FINDER_NO_MATCH, type FinderMatch } from "@/lib/agent-finder";

export function AgentFinder({
  query,
  onQuery,
  matches,
  agents,
  onBuild,
}: {
  query: string;
  onQuery: (text: string) => void;
  matches: FinderMatch[];
  agents: Agent[];
  onBuild: (idea: string) => void;
}) {
  const inputId = useId();
  const text = query.trim();
  const best = matches[0];
  const bestAgent = best ? agents.find((a) => a.slug === best.slug) : undefined;

  return (
    <div className="room-panel p-5 sm:p-6" data-tour="finder">
      <label htmlFor={inputId} className="text-[13px] font-medium text-muted">
        Not sure who to pick? Tell us the job.
      </label>
      <div className="relative mt-2">
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 room-ink" />
        <input
          id={inputId}
          type="text"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="What do you need done?"
          autoComplete="off"
          spellCheck={false}
          className="kit-focus kit-t block h-14 w-full rounded-xl border border-white/12 bg-black/25 pl-12 pr-12 text-[17px] text-foreground placeholder:text-muted focus:border-[color-mix(in_oklab,var(--room)_60%,transparent)]"
        />
        {query ? (
          <span className="absolute right-2 top-1/2 -translate-y-1/2">
            <IconButton icon="x" size="sm" aria-label="Clear" onClick={() => onQuery("")} />
          </span>
        ) : null}
      </div>

      <div role="group" aria-label="Examples" className="mt-3.5 flex flex-wrap gap-2">
        {FINDER_EXAMPLES.map(({ label, request }) => (
          <LitButton
            key={label}
            selected={text.toLowerCase() === request.toLowerCase()}
            onClick={() => onQuery(request)}
            className="min-h-10 rounded-full px-3.5 py-2 text-[13px] text-foreground"
          >
            {label}
          </LitButton>
        ))}
      </div>

      <div aria-live="polite" className="mt-4 min-h-[3.25rem] border-t border-hairline pt-4">
        {!text ? (
          <p className="text-sm leading-snug text-muted">
            Type what you want in your own words, or tap an example. The best fit moves to the front.
          </p>
        ) : best && bestAgent ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            <p className="min-w-0 flex-1 text-sm leading-snug text-foreground">
              <span className="text-muted">Best match: </span>
              <span className="font-medium">{bestAgent.name}</span>
              <span className="text-muted">. {best.reason}.</span>
              {matches.length > 1 ? (
                <span className="text-muted"> {matches.length - 1} more could help.</span>
              ) : null}
            </p>
            <LinkButton
              href={`/agents/${bestAgent.slug}?prompt=${encodeURIComponent(text)}`}
              variant="secondary"
              size="sm"
              iconRight="arrow-right"
            >
              Give it this job
            </LinkButton>
          </div>
        ) : (
          <div>
            <p className="text-sm font-medium text-foreground">{FINDER_NO_MATCH.title}</p>
            <p className="mt-1 text-sm leading-snug text-muted">{FINDER_NO_MATCH.body}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon="plus" onClick={() => onBuild(text)}>
                Build one for this
              </Button>
              <LinkButton href={`/missions?goal=${encodeURIComponent(text)}`} variant="secondary" size="sm">
                Ask the planner
              </LinkButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
