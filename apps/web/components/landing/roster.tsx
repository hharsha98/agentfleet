// The seventeen built-in agents, grouped the way the Agents page groups them.
// Each card is the tile, the name and the same one line the app shows
// (softLineFor), nothing else. Names and groups: ./roster-data.

import { AGENT_VISUALS, AgentGlyph, hueForSlug } from "@/components/agent-visual";
import { LitLink } from "@/components/room/lit";

import { AGENT_COUNT, capitalize, numberWord } from "./copy";
import { HUE_CLASSES } from "./icons";
import { Reveal } from "./reveal";
import { rosterGroups } from "./roster-data";
import { SectionHeader } from "./section-header";

const GROUPS = rosterGroups();

export function Roster() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <Reveal className="mb-12 flex flex-col gap-4">
        <SectionHeader
          eyebrow="The team"
          hue="cyan"
          title={`${capitalize(numberWord(AGENT_COUNT))} specialists, ready to start`}
          tagline="Pick one and give it a job, or build your own."
        />
        <p className="max-w-xl text-xs text-muted">
          Under the hood: sixteen run on LangGraph, the Fact Checker on Pydantic AI.
        </p>
      </Reveal>

      <div className="flex flex-col gap-10">
        {GROUPS.map((group) => (
          <Reveal key={group.label}>
            <h3 className="mb-3 px-1 text-xs text-muted">{group.label}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.agents.map((agent) => {
                const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
                return (
                  <LitLink
                    key={agent.slug}
                    href={`/agents/${agent.slug}`}
                    hue={hue}
                    className="flex min-h-[4.5rem] cursor-pointer items-center gap-3.5 p-4"
                  >
                    <AgentGlyph slug={agent.slug} name={agent.name} size="md" />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className={`font-medium tracking-tight ${HUE_CLASSES[hue].icon}`}>{agent.name}</span>
                      <span className="text-sm text-muted">{agent.line}</span>
                    </span>
                  </LitLink>
                );
              })}
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
