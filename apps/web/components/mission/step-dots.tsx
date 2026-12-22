"use client";

import { Icon, type IconName } from "@/components/landing/icons";

import { agentLabel, dotState, dotTasks, stepNo, type DotState } from "./board-logic";
import type { MissionTask } from "./helpers";
import styles from "./mission.module.css";

const LOOK: Record<DotState, { cls: string; icon: IconName | null; word: string }> = {
  done: { cls: "border-hue-green/70 bg-hue-green/25 text-hue-green", icon: "check", word: "done" },
  working: { cls: "border-[var(--room)] bg-[var(--room)]/30 text-foreground", icon: null, word: "working now" },
  waiting: { cls: "border-hue-amber/80 bg-hue-amber/25 text-hue-amber", icon: "pause", word: "waiting for your OK" },
  failed: { cls: "border-hue-red/80 bg-hue-red/25 text-hue-red", icon: "x", word: "could not finish" },
  skipped: { cls: "border-white/25 bg-white/[0.04] text-muted", icon: "minus", word: "skipped" },
  idle: { cls: "border-white/25 bg-transparent text-muted", icon: null, word: "up next" },
};

/** One dot per step, shaped as well as coloured by its state. Hover shows the name, click opens the step. */
export function StepDots({
  tasks,
  onOpen,
}: {
  tasks: MissionTask[];
  onOpen: (taskId: string) => void;
}) {
  const shown = dotTasks(tasks);
  if (shown.length === 0) return null;
  return (
    <ol aria-label="Steps" className="flex flex-wrap items-center gap-x-0.5">
      {shown.map((t) => {
        const state = dotState(t.status);
        const look = LOOK[state];
        const label = `Step ${stepNo(t.ordinal)}, ${agentLabel(t.agent_slug, t.agent_name)}, ${look.word}: ${t.title}`;
        return (
          <li key={t.id}>
            <button
              type="button"
              title={`Step ${stepNo(t.ordinal)}: ${t.title}`}
              aria-label={label}
              onClick={() => onOpen(t.id)}
              className="kit-focus kit-press group flex h-10 w-8 cursor-pointer items-center justify-center rounded-lg"
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                {state === "working" ? <span aria-hidden className={styles.dotRing} /> : null}
                <span
                  className={`kit-t relative flex h-5 w-5 items-center justify-center rounded-full border-2 group-hover:scale-110 ${look.cls}`}
                >
                  {look.icon ? <Icon name={look.icon} className="h-3 w-3" /> : null}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
