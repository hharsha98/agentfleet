"use client";

import { useRef, useState, type DragEvent } from "react";

import { Icon } from "@/components/landing/icons";

import { RETRY_TARGET } from "./board-config";
import { LANES, tasksByLane, type Lane } from "./board-logic";
import type { MissionTask } from "./helpers";
import styles from "./mission.module.css";
import { StepCard } from "./step-card";
import { useFlip } from "./use-flip";

const LANE_DOT: Record<Lane, string> = {
  next: "bg-white/40",
  working: "bg-[var(--room)]",
  done: "bg-hue-green",
};

// On a phone the lanes stack, and the one that is doing something comes first.
const PHONE_ORDER: Record<Lane, string> = { working: "order-1", next: "order-2", done: "order-3" };

/**
 * Exactly three lanes. An empty lane shrinks to a narrow strip with one
 * friendly line. Dragging a finished or failed card onto "Up next" runs that
 * step again (the same thing the "Run this step again" button does).
 */
export function BoardLanes({
  tasks,
  nowMs,
  readOnly,
  sweepKey,
  onOpen,
  onRequeue,
}: {
  tasks: MissionTask[];
  nowMs: number;
  readOnly: boolean;
  /** Changes once when the mission finishes: plays one light sweep. */
  sweepKey: number;
  onOpen: (taskId: string) => void;
  onRequeue: (taskId: string) => void;
}) {
  const lanes = tasksByLane(tasks);
  const [dragging, setDragging] = useState<MissionTask | null>(null);
  const [over, setOver] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  useFlip(host, tasks.map((t) => `${t.id}:${t.status}`).join("|"));

  const legalDrop = !readOnly && dragging != null && RETRY_TARGET[dragging.status] === "todo";
  const columns = LANES.map((l) => (lanes[l.key].length === 0 && !(l.key === "next" && legalDrop) ? "minmax(9.5rem,0.5fr)" : "minmax(0,1fr)")).join(" ");

  function onDragStart(e: DragEvent<HTMLElement>, task: MissionTask) {
    e.dataTransfer.setData("text/plain", task.id);
    e.dataTransfer.effectAllowed = "move";
    setDragging(task);
  }
  function end() {
    setDragging(null);
    setOver(false);
  }

  return (
    <div className={styles.sweepHost}>
      {sweepKey > 0 ? <span key={sweepKey} aria-hidden className={styles.sweep} /> : null}
      <div
        ref={host}
        style={{ "--cols": columns } as React.CSSProperties}
        className="grid grid-cols-1 gap-4 lg:[grid-template-columns:var(--cols)]"
      >
        {LANES.map((lane) => {
          const items = lanes[lane.key];
          const target = lane.key === "next" && legalDrop;
          return (
            <section
              key={lane.key}
              aria-label={`${lane.label}, ${items.length}`}
              onDragOver={target ? (e) => { e.preventDefault(); setOver(true); } : undefined}
              onDragLeave={target ? () => setOver(false) : undefined}
              onDrop={
                target
                  ? (e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData("text/plain");
                      end();
                      if (id) onRequeue(id);
                    }
                  : undefined
              }
              className={`kit-t min-w-0 rounded-2xl p-3 ${PHONE_ORDER[lane.key]} lg:order-none ${
                items.length === 0 && !target ? "py-2 lg:py-3" : ""
              } ${over && target ? "bg-[var(--room)]/15 ring-2 ring-[var(--room)]/60" : "bg-white/[0.025]"}`}
            >
              <div className="flex items-center gap-2 px-1 pb-3 pt-0.5">
                <span aria-hidden className={`h-2 w-2 rounded-full ${LANE_DOT[lane.key]}`} />
                <h3 className="text-sm font-medium text-foreground">{lane.label}</h3>
                <span className="ml-auto text-xs tabular-nums text-muted">{items.length}</span>
              </div>
              {items.length === 0 ? (
                <p className="flex items-center gap-2 px-1 pb-1 text-[13px] leading-snug text-muted">
                  {target ? (
                    <>
                      <Icon name="refresh" className="h-4 w-4 shrink-0" />
                      Drop here to run it again
                    </>
                  ) : (
                    lane.empty
                  )}
                </p>
              ) : (
                <div className="space-y-3">
                  {items.map((t) => (
                    <StepCard
                      key={t.id}
                      task={t}
                      tasks={tasks}
                      nowMs={nowMs}
                      readOnly={readOnly}
                      dragging={dragging?.id === t.id}
                      onOpen={onOpen}
                      onDragStart={onDragStart}
                      onDragEnd={end}
                    />
                  ))}
                  {target ? (
                    <p className="rounded-xl border border-dashed border-[var(--room)]/50 px-3 py-3 text-center text-[13px] text-muted">
                      Drop here to run it again
                    </p>
                  ) : null}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
