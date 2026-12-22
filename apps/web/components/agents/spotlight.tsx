"use client";

// The spotlight: one agent, big. A stage with the agent in the middle and its
// real tools around it, what it is good at, two things to try, a saved real
// result when there is one, and the big "Open" button. The technical actions
// (settings, keys, red-team, versions, delete) sit behind the three-dots menu.

import { getStudioConfig } from "@/lib/studio-presets";
import { relativeTime } from "@/components/dash/format";
import type { Agent } from "@/components/builder/builder-logic";
import { Button, LinkButton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitLink, OverflowMenu, RecordedTag, type OverflowItem } from "@/components/room";
import { HUE_CLASS } from "@/lib/rooms";

import { shortTitle, wordsFor } from "./agent-copy";
import { hueOf } from "./agent-orb";
import { AgentStage } from "./agent-stage";
import type { RecordedSample } from "./sample";

export type AgentAction = "edit" | "keys" | "redteam" | "versions" | "delete";

export function Spotlight({
  agent,
  lastUsed,
  sample,
  onAction,
  onCopy,
  stageHeight = "clamp(280px, 26vw, 330px)",
  hideOpen = false,
  hint,
}: {
  agent: Agent;
  lastUsed?: string;
  sample: RecordedSample | null;
  onAction: (action: AgentAction) => void;
  onCopy: () => void;
  stageHeight?: string;
  /** The sheet shows its own Open button in the footer. */
  hideOpen?: boolean;
  hint?: string;
}) {
  const words = wordsFor(agent);
  const presets = getStudioConfig(agent.slug).presets.slice(0, 2);
  const items: OverflowItem[] = [
    agent.is_builtin
      ? { label: "View settings", icon: "eye", hint: "See how it is set up. Built-in agents cannot be changed.", onSelect: () => onAction("edit") }
      : { label: "Edit settings", icon: "sliders", hint: "Change its instructions, tools and model.", onSelect: () => onAction("edit") },
    { label: "API keys", icon: "key", hint: "Let another program use this agent.", onSelect: () => onAction("keys") },
    { label: "Red-team test", icon: "shield", hint: "Attack it with 8 known tricks.", onSelect: () => onAction("redteam") },
    { label: "Versions", icon: "history", hint: "Save it as it is, go back any time.", onSelect: () => onAction("versions") },
    ...(agent.is_builtin ? [] : [{ label: "Delete agent", icon: "trash" as const, tone: "danger" as const, onSelect: () => onAction("delete") }]),
  ];
  const used = lastUsed ? relativeTime(new Date(lastUsed), new Date()) : null;

  return (
    <div className={`${HUE_CLASS[hueOf(agent.slug)]} min-w-0`}>
      <AgentStage
        slug={agent.slug}
        name={agent.name}
        summary={words.promise}
        tools={agent.tools}
        mcp={agent.mcp_servers}
        height={stageHeight}
        hint={hint}
      />

      <div className="mt-6 px-1">
        <h2 className="font-display text-[34px] font-normal leading-[1.05] tracking-[-0.01em] text-foreground sm:text-[40px]">
          {agent.name}
        </h2>
        <p className="room-ink mt-1.5 text-[15px]">{words.promise}</p>
        <p className="mt-3 max-w-[56ch] text-[15px] leading-relaxed text-muted">{words.about}</p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {hideOpen ? null : (
            <LinkButton href={`/agents/${agent.slug}`} variant="primary" size="lg" iconRight="arrow-right" data-tour="open">
              Open {shortTitle(agent.name, 28)}
            </LinkButton>
          )}
          <LinkButton href={`/chat?agent=${agent.slug}`} variant="ghost" size="md" icon="chat">
            Chat
          </LinkButton>
          <Button variant="ghost" size="md" icon="layers" onClick={onCopy}>
            Make a copy
          </Button>
          <div data-tour="menu">
            <OverflowMenu label={`More about ${agent.name}`} items={items} />
          </div>
        </div>

        <div className="mt-7 grid gap-7 border-t border-hairline pt-6 sm:grid-cols-2">
          <section aria-labelledby={`good-${agent.slug}`}>
            <h3 id={`good-${agent.slug}`} className="text-[13px] font-medium text-muted">
              Good at
            </h3>
            <ul className="mt-2.5 space-y-2">
              {words.goodAt.map((g) => (
                <li key={g} className="flex items-start gap-2.5 text-sm leading-snug text-foreground">
                  <Icon name="check" className="room-ink mt-0.5 h-4 w-4 shrink-0" />
                  {g}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby={`try-${agent.slug}`}>
            <h3 id={`try-${agent.slug}`} className="text-[13px] font-medium text-muted">
              Try asking
            </h3>
            <ul className="mt-2.5 space-y-2">
              {presets.map((p) => (
                <li key={p.title}>
                  <LitLink
                    href={`/agents/${agent.slug}?prompt=${encodeURIComponent(p.prompt)}`}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-foreground no-underline"
                  >
                    <span className="min-w-0">{p.title}</span>
                    <Icon name="arrow-right" className="h-4 w-4 shrink-0 text-muted" />
                  </LitLink>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {sample ? (
          <section aria-label="A saved result" className="mt-7 border-t border-hairline pt-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h3 className="text-[13px] font-medium text-muted">What it wrote once</h3>
              <RecordedTag capturedAt={sample.capturedAt} durationMs={sample.durationMs} />
            </div>
            <p className="mt-2.5 text-[13px] text-muted">Asked: {shortTitle(sample.prompt, 90)}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-foreground">{sample.text}</p>
          </section>
        ) : null}

        <p className="mt-6 flex items-center gap-2 text-[13px] text-muted">
          <Icon name="clock" className="h-4 w-4" />
          {used ? `You last used it ${used}.` : "You have not used it yet."}
        </p>
      </div>
    </div>
  );
}
