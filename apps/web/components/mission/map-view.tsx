"use client";

import { Stage, waves, type StageLink, type StageNode } from "@/components/room";

import { agentLabel, linkStateOf, stageStateOf, stepLevels, stepNo, taskStateText } from "./board-logic";
import { shortGoalTitle } from "./board-logic";
import type { MissionRun, MissionTask } from "./helpers";

/** Who hands work to whom. Working steps glow, light runs along the links, a click opens the step. */
export function MapView({
  run,
  tasks,
  nowMs,
  onOpen,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
  onOpen: (taskId: string) => void;
}) {
  const levels = stepLevels(tasks);
  const pos = waves([["goal"], ...levels], { from: 10, to: 90, top: 20, bottom: 74 });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const byOrdinal = new Map(tasks.map((t) => [t.ordinal, t]));
  const working = tasks.some((t) => t.status === "in_progress");

  const nodes: StageNode[] = [
    {
      id: "goal",
      label: "Your goal",
      icon: "rocket",
      size: "lg",
      x: pos.goal.x,
      y: pos.goal.y,
      state: run.status === "planning" || working ? "active" : "done",
      caption: shortGoalTitle(run.goal),
    },
    ...tasks.map((t): StageNode => {
      const p = pos[t.id] ?? { x: 50, y: 50 };
      return {
        id: t.id,
        label: `${stepNo(t.ordinal)}. ${agentLabel(t.agent_slug, t.agent_name)}`,
        agentSlug: t.agent_slug,
        x: p.x,
        y: p.y,
        state: stageStateOf(t.status),
        caption: `Step ${stepNo(t.ordinal)}: ${t.title}. ${taskStateText(t, tasks, nowMs)}. Click to open it.`,
      };
    }),
  ];

  const links: StageLink[] = [];
  for (const t of tasks) {
    const deps = (t.depends_on ?? []).map((o) => byOrdinal.get(o)).filter((d): d is MissionTask => !!d);
    if (deps.length === 0) {
      links.push({ from: "goal", to: t.id, state: t.status === "in_progress" || t.status === "done" ? "done" : "idle" });
    } else {
      for (const d of deps) links.push({ from: d.id, to: t.id, state: linkStateOf(d, t), bend: 6 });
    }
  }

  return (
    <Stage
      nodes={nodes}
      links={links}
      ariaLabel="Map of the steps and who hands work to whom"
      caption="Each tile is one step. A line shows one step handing its result to the next. Click a tile to open it."
      height="clamp(340px, 40vw, 460px)"
      selectedId={null}
      onSelect={(id) => {
        if (byId.has(id)) onOpen(id);
      }}
    />
  );
}
