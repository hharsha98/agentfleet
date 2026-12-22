// Landing section: one REAL recorded mission (public/recorded/missions) shown
// as a chain of steps. Steps, agents, per-step times, the total and the final
// status are all read from the recording via buildMissionSummary. Server
// component, so the JSON never ships to the browser. The whole diagram is one
// Link to /missions?demo=1, where the same recorded mission plays again.

import Link from "next/link";
import { Fragment } from "react";

import { NumberedCard } from "@/components/explainer";
import recording from "@/public/recorded/missions/frameworks.json";

import { HUE_CLASSES, Icon, IconTile, type Hue, type IconName } from "./icons";
import {
  buildMissionSummary,
  type MissionRecording,
  type MissionStepRow,
} from "./recording-rows";
import { Reveal } from "./reveal";
import { SectionHeader } from "./section-header";

const MISSION = buildMissionSummary(recording as unknown as MissionRecording);

// Look of each agent in the roster (apps/api/scripts/seed_agents.py).
const AGENT_LOOK: Record<string, { icon: IconName; hue: Hue }> = {
  "deep-research": { icon: "search", hue: "blue" },
  "web-navigator": { icon: "globe", hue: "cyan" },
  "creative-writer": { icon: "sparkle", hue: "violet" },
};
const FALLBACK_LOOK: { icon: IconName; hue: Hue } = { icon: "bot", hue: "blue" };

function StepArrow({ delay }: { delay: number }) {
  return (
    <div aria-hidden className="hidden items-center justify-center px-1 sm:flex">
      <svg viewBox="0 0 40 12" className="h-3 w-8 shrink-0">
        <path
          d="M2 6h30M26 2l6 4-6 4"
          fill="none"
          stroke="var(--accent)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
          className="animate-dash-draw"
          style={{ animationDelay: `${delay}s` }}
        />
      </svg>
    </div>
  );
}

function StepCard({ step, i }: { step: MissionStepRow; i: number }) {
  const look = AGENT_LOOK[step.agentSlug] ?? FALLBACK_LOOK;
  return (
    <div className="flex flex-1 flex-col gap-2 rounded-lg border border-hairline bg-surface-1 p-3">
      <div className="flex items-center justify-between">
        {/* Sequential light-up: each tile's pulse is staggered so the row
            reads as steps completing one after another. */}
        <div className="animate-pulse-node" style={{ animationDelay: `${i * 1.8}s` }}>
          <IconTile icon={look.icon} hue={look.hue} />
        </div>
        <span
          className={`flex items-center gap-1 text-xs ${step.done ? "text-hue-green" : "text-muted"}`}
        >
          {step.done ? <Icon name="check" className="h-3 w-3" /> : null}
          {step.done ? "Done" : "Not finished"}
        </span>
      </div>
      <span className="text-xs font-medium tracking-tight text-foreground">
        {step.title}
      </span>
      <span
        className={`w-fit rounded-full border px-1.5 py-0.5 text-xs ${HUE_CLASSES[look.hue].tile} ${HUE_CLASSES[look.hue].icon}`}
      >
        {step.agentName}
      </span>
      {step.durationLabel ? (
        <span className="text-xs tabular-nums text-muted">{step.durationLabel}</span>
      ) : null}
    </div>
  );
}

export function Workflows() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <Reveal className="mb-8 flex flex-col gap-3">
        <SectionHeader
          eyebrow="Workflows"
          hue="cyan"
          title="When it works once, make it a routine"
          tagline="Link agents into a chain and run it again with one click. This is a real run, step by step."
        />
        <Link
          href="/workflows"
          className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-[color-mix(in_oklab,var(--accent)_55%,white)] underline-offset-4 transition-colors duration-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Open Workflows
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </Reveal>

      <Reveal delay={80}>
        <Link
          href="/missions?demo=1"
          aria-label="Watch the recorded mission again"
          className="block cursor-pointer rounded-xl transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div className="mb-4 flex flex-col gap-1 border-b border-hairline pb-3">
            <span className="text-xs font-medium text-[color-mix(in_oklab,var(--accent)_55%,white)]">
              Recorded run, {MISSION.dateLabel ?? "from the live app"}
            </span>
            <span className="text-sm text-foreground/80">
              Goal: &ldquo;{MISSION.goal}&rdquo;
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch sm:gap-0">
            {MISSION.steps.map((step, i) => (
              <Fragment key={step.title}>
                <StepCard step={step} i={i} />
                {i < MISSION.steps.length - 1 ? <StepArrow delay={i * 1.2} /> : null}
              </Fragment>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-hairline pt-4 text-xs tabular-nums text-muted">
            <span>
              Steps <span className="text-foreground">{MISSION.steps.length}</span>
            </span>
            <span>
              Agents used{" "}
              <span className="text-foreground">
                {new Set(MISSION.steps.map((s) => s.agentSlug)).size}
              </span>
            </span>
            {MISSION.totalLabel ? (
              <span>
                Total time <span className="text-foreground">{MISSION.totalLabel}</span>
              </span>
            ) : null}
            <span>
              Status{" "}
              <span className={MISSION.statusOk ? "text-hue-green" : "text-foreground"}>
                {MISSION.statusLabel}
              </span>
            </span>
          </div>
          <p className="mt-3 text-xs text-muted">
            Each step shows how long that agent worked. The total also covers
            planning and one approval, which was clicked for the recording.
          </p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[color-mix(in_oklab,var(--accent)_55%,white)]">
            Watch it again
            <Icon name="arrow-right" className="h-3.5 w-3.5" />
          </span>
        </Link>
      </Reveal>

      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <NumberedCard
          n={1}
          hue="cyan"
          title="First this, then that"
          description="A step starts when the ones before it are done."
        />
        <NumberedCard
          n={2}
          hue="cyan"
          title="One click"
          description="No copying results from one agent to the next."
        />
        <NumberedCard
          n={3}
          hue="cyan"
          title="Nothing gets lost"
          description="Every run keeps its result and its steps."
        />
      </div>
    </section>
  );
}
