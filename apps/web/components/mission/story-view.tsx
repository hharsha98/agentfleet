"use client";

import { Story } from "@/components/room";

import { buildStory } from "./board-logic";
import type { MissionRun, MissionTask } from "./helpers";

/** Everything that happened, across all agents, as plain sentences with times. */
export function StoryView({ run, tasks, nowMs }: { run: MissionRun; tasks: MissionTask[]; nowMs: number }) {
  const items = buildStory(run, tasks, nowMs);
  return (
    <div className="mx-auto max-w-[760px]">
      <Story items={items} ariaLabel="What happened in this mission" max={12} />
    </div>
  );
}
