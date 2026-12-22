"use client";

import type { DragEvent, KeyboardEvent } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { HUE_CLASSES } from "@/components/landing/icons";
import { LitCard } from "@/components/room";

import { RETRY_TARGET } from "./board-config";
import { agentLabel, stepCardTitle, stepNo, taskBadge, taskStateText } from "./board-logic";
import { agentHue } from "./agent-hue";
import type { MissionTask } from "./helpers";
import styles from "./mission.module.css";

const BADGE: Record<"amber" | "red" | "muted" | "green", string> = {
  amber: "border-hue-amber/40 bg-hue-amber/15 text-warn-soft",
  red: "border-hue-red/40 bg-hue-red/15 text-danger-soft",
  muted: "border-white/15 bg-white/[0.05] text-muted",
  green: "border-hue-green/40 bg-hue-green/15 text-ok-soft",
};

/**
 * One step on the board. The whole card opens the details. Finished and
 * failed cards can be dragged back to "Up next"; the same move is the
 * "Run this step again" button in the details, so a keyboard needs no drag.
 */
export function StepCard({
  task,
  tasks,
  nowMs,
  dragging,
  readOnly,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  task: MissionTask;
  tasks: MissionTask[];
  nowMs: number;
  dragging: boolean;
  readOnly: boolean;
  onOpen: (taskId: string) => void;
  onDragStart: (e: DragEvent<HTMLElement>, task: MissionTask) => void;
  onDragEnd: () => void;
}) {
  // Parked steps are approved with the button above the board, not by dragging.
  const draggable = !readOnly && task.status !== "review" && RETRY_TARGET[task.status] != null;
  const working = task.status === "in_progress";
  const badge = taskBadge(task);
  const name = agentLabel(task.agent_slug, task.agent_name);
  const title = stepCardTitle(task);
  const hue = HUE_CLASSES[agentHue(task.agent_slug)];

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onOpen(task.id);
    }
  }

  return (
    <div data-flip={task.id}>
      <LitCard
        role="button"
        tabIndex={0}
        aria-label={`Step ${stepNo(task.ordinal)}: ${title}. ${taskStateText(task, tasks, nowMs)}. Open the details.`}
        draggable={draggable}
        onDragStart={draggable ? (e) => onDragStart(e, task) : undefined}
        onDragEnd={draggable ? onDragEnd : undefined}
        onClick={() => onOpen(task.id)}
        onKeyDown={onKey}
        data-selected={working ? "true" : undefined}
        className={`${styles.pop} block cursor-pointer p-3.5 ${draggable ? "active:cursor-grabbing" : ""} ${
          dragging ? "opacity-40" : ""
        } ${task.status === "failed" ? "!border-hue-red/45" : ""} ${task.status === "review" ? "!border-hue-amber/50" : ""} ${
          task.status === "skipped" || task.status === "superseded" ? "opacity-70" : ""
        }`}
      >
        <div className="flex items-center gap-2.5">
          <AgentGlyph slug={task.agent_slug} name={name} size="md" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className={`truncate text-[13px] font-medium ${hue.icon}`}>{name}</p>
            <p className="text-xs text-muted">Step {stepNo(task.ordinal)}</p>
          </div>
          {badge ? (
            <span className={`shrink-0 rounded-full border px-2 py-1 text-xs font-medium leading-none ${BADGE[badge.tone]}`}>
              {badge.text}
            </span>
          ) : null}
        </div>
        <p className="mt-3 line-clamp-2 text-[15px] leading-snug text-foreground">{title}</p>
        <p
          aria-live={working ? "polite" : undefined}
          className={`mt-2 line-clamp-2 text-[13px] leading-snug ${working ? "text-foreground/90" : "text-muted"}`}
        >
          {taskStateText(task, tasks, nowMs)}
        </p>
        {working ? <div aria-hidden className={`${styles.workBar} mt-3`} /> : null}
      </LitCard>
    </div>
  );
}
