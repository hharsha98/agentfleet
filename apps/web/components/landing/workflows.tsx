// Landing section: one REAL recorded mission (public/recorded/missions) shown
// as a chain of steps. Steps, agents, per-step times, the total and the final
// status are all read from the recording via buildMissionSummary. Server
// component, so the JSON never ships to the browser. The whole diagram is one
// Link to /missions, where the same run can be replayed.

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
          className={`flex items-center gap-1 text-[11px] ${step.done ? "text-hue-green" : "text-muted"}`}
        >
          {step.done ? <Icon name="check" className="h-3 w-3" /> : null}
          {step.done ? "Done" : "Not finished"}
        </span>
      </div>
      <span className="text-xs font-medium tracking-tight text-foreground">
        {step.title}
      </span>
      <span
        className={`w-fit rounded-full border px-1.5 py-0.5 text-[10px] ${HUE_CLASSES[look.hue].tile} ${HUE_CLASSES[look.hue].icon}`}
      >
        {step.agentName}
      </span>
      {step.durationLabel ? (
        <span className="text-[11px] tabular-nums text-muted">{step.durationLabel}</span>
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
          hue="amber"
          title="Chain agents into automated pipelines"
          tagline="The orchestrator sequences the steps, hands each one to the right agent, and runs the whole chain unattended."
        />
        <Link
          href="/missions"
          className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-accent underline-offset-4 transition-colors duration-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Open the mission board
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </Reveal>

      <Reveal delay={80}>
        <Link
          href="/missions"
          aria-label="Open the mission board"
          className="block cursor-pointer rounded-xl transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div className="mb-4 flex flex-col gap-1 border-b border-hairline pb-3">
            <span className="text-xs font-medium text-accent">
              A real mission, recorded {MISSION.dateLabel ?? "on the live app"}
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
            Step times are how long each agent ran. The total also covers
            planning and one approval step, which the recording script clicked.
          </p>
        </Link>
      </Reveal>

      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <NumberedCard
          n={1}
          hue="amber"
          title="Dependency chains"
          description="Steps declare what they depend on. The orchestrator won't start a step until everything it needs has finished."
        />
        <NumberedCard
          n={2}
          hue="amber"
          title="One-click execution"
          description="Launch a whole pipeline from one goal. No manual hand-off between steps, no copy-pasting output between agents."
        />
        <NumberedCard
          n={3}
          hue="amber"
          title="Visual task board"
          description="Every pipeline run shows up as tasks on the mission board, so you can watch, approve, or retry any step as it happens."
        />
      </div>
    </section>
  );
}
