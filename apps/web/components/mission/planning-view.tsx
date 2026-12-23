"use client";

import { Stage, Story, type StoryItem } from "@/components/room";

import { plannerSentence, shortGoalTitle } from "./board-logic";
import type { MissionRun } from "./helpers";

/** Before any step exists: the planner at work, with its real live lines. */
export function PlanningView({ run }: { run: MissionRun }) {
  const events = (run.live ?? []).filter((e) => e.message).slice(-6);
  const items: StoryItem[] = events.map((e, i) => ({
    id: `${e.t}-${i}`,
    text: plannerSentence(e.message),
    agentSlug: "orchestrator",
    tone: i === events.length - 1 && run.status === "planning" ? "live" : e.kind === "error" ? "warn" : "info",
  }));
  return (
    <div className="space-y-8">
      <Stage
        ariaLabel="The planner is working out the steps"
        caption={items.at(-1)?.text ?? "The planner reads your goal and decides which agents are needed."}
        height="clamp(240px, 28vw, 320px)"
        rings={2}
        tilt={false}
        nodes={[
          { id: "goal", label: "Your goal", icon: "rocket", x: 20, y: 46, state: "done", caption: shortGoalTitle(run.goal) },
          {
            id: "planner",
            label: "The planner",
            icon: "list-checks",
            size: "lg",
            x: 54,
            y: 46,
            state: "active",
            caption: "The planner decides how many steps are needed and which agent suits each one.",
          },
          { id: "board", label: "The board", icon: "layers", x: 86, y: 46, state: "idle", caption: "The steps appear here as soon as the plan is ready." },
        ]}
        links={[
          { from: "goal", to: "planner", state: "done" },
          { from: "planner", to: "board", state: "active" },
        ]}
      />
      <div className="mx-auto max-w-[760px]">
        {items.length === 0 ? (
          <p className="text-center text-[15px] text-muted">Waiting for the first update.</p>
        ) : items.length === 1 ? null : ( // one event is already the picture's caption
          <Story items={items} ariaLabel="What the planner is doing" />
        )}
      </div>
    </div>
  );
}
