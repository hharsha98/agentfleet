"use client";

import { Stage, waves, type StageLink, type StageNode } from "@/components/room";

import { agentRole } from "./agent-roles";
import { agentLabel, shortGoalTitle } from "./board-logic";
import { teamWaves } from "./recipes";

/**
 * "Your team": the goal in the middle of the picture and the agents that will
 * probably work on it. It is a guess, and says so. Nothing pulses: nobody is working yet.
 */
export function TeamStage({ team, goal }: { team: string[]; goal: string }) {
  const levels = teamWaves(team);
  const pos = waves(levels, { from: 14, to: 86, top: 24, bottom: 66 });
  const nodes: StageNode[] = [
    {
      id: "goal",
      label: "Your goal",
      icon: "rocket",
      size: "lg",
      x: pos.goal.x,
      y: pos.goal.y,
      caption: goal.trim() ? shortGoalTitle(goal) : "Say what you want done and the likely team appears here.",
    },
    ...team.map((slug): StageNode => ({
      id: slug,
      label: agentLabel(slug),
      agentSlug: slug,
      x: pos[slug]?.x ?? 50,
      y: pos[slug]?.y ?? 50,
      caption: `${agentLabel(slug)}: ${agentRole(slug)}`,
    })),
  ];
  const links: StageLink[] = [];
  for (let i = 1; i < levels.length; i++) {
    for (const to of levels[i]) for (const from of levels[i - 1]) links.push({ from, to });
  }
  return (
    <Stage
      nodes={nodes}
      links={links}
      ariaLabel="The agents that will probably work on your goal"
      caption="Likely team. The planner decides when it starts."
      height="clamp(300px, 30vw, 380px)"
      rings={0}
    />
  );
}
