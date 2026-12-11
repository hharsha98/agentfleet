"use client";

import type { DragEvent } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button } from "@/components/kit";
import { HUE_CLASSES } from "@/components/landing/icons";
import { Reveal } from "@/components/landing/reveal";
import { Term } from "@/components/term";
import type { Task } from "@/components/workflow/types";

import { RETRY_TARGET, TASK_BORDER } from "./board-config";
import {
  formatCost,
  formatDuration,
  latestActivity,
  plainTaskFailure,
  taskElapsedMs,
  type MissionTask,
} from "./helpers";
import { LiveLine, ResultBlock, agentHue, taskAgentName } from "./live-parts";
import { TaskStatusPill } from "./status-pills";

/**
 * One task on the board. Cards can only be dragged FROM a status that has a
 * legal re-queue target (failed, review, done) TO the "To do" column.
 *
 * Accessibility: native drag and drop has no keyboard path, so the same moves
 * also exist as real buttons: "Approve & run" (review) and "Retry this step"
 * (failed). Both are plain buttons, reachable by keyboard.
 */
export function TaskCard({
  task,
  tasks,
  delay,
  isDragging,
  nowMs,
  readOnly = false,
  onApprove,
  onRetry,
  onDragStart,
  onDragEnd,
}: {
  task: MissionTask;
  tasks: MissionTask[];
  delay: number;
  isDragging: boolean;
  /** Live clock (or the replay's virtual clock) for the running timer. */
  nowMs: number;
  /** True while a recording is replayed: nothing on the board may act. */
  readOnly?: boolean;
  onApprove: (taskId: string) => void;
  onRetry: (taskId: string) => void;
  onDragStart: (e: DragEvent<HTMLDivElement>, task: Task) => void;
  onDragEnd: () => void;
}) {
  const draggable = !readOnly && RETRY_TARGET[task.status] != null;
  const activity = latestActivity(task);
  const elapsed = taskElapsedMs(task, nowMs);
  const cost = formatCost(task.cost_usd);
  const doneOrdinals = new Set(tasks.filter((t) => t.status === "done").map((t) => t.ordinal));
  const waitingOn = (task.depends_on ?? []).filter((d) => !doneOrdinals.has(d)).length;
  const hue = agentHue(task.agent_slug);
  const agentName = taskAgentName(task);
  const heal = task.heal_log ?? [];

  return (
    <Reveal delay={delay}>
      <div
        draggable={draggable}
        onDragStart={draggable ? (e) => onDragStart(e, task) : undefined}
        onDragEnd={draggable ? onDragEnd : undefined}
        aria-grabbed={draggable ? isDragging : undefined}
        className={`kit-t rounded-xl border bg-surface-1 p-3 text-sm shadow-[var(--e1)] hover:border-white/20 ${
          TASK_BORDER[task.status] ?? "border-hairline"
        } ${draggable ? "cursor-grab active:cursor-grabbing" : ""} ${isDragging ? "opacity-40" : ""}`}
      >
        {/* Who is doing it, and which step it is. The step number is printed
            verbatim (no +1): it is the same integer "Replaced by step 7" and
            "Waiting on N tasks" point at. */}
        <div className="flex items-center gap-2">
          <AgentGlyph slug={task.agent_slug} name={agentName} size="sm" />
          <span className={`min-w-0 flex-1 truncate text-xs font-medium ${HUE_CLASSES[hue].icon}`}>
            {agentName}
          </span>
          <span className="shrink-0 text-xs tabular-nums text-muted">Step {task.ordinal}</span>
        </div>

        <p className="mt-2 leading-snug">{task.title}</p>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <TaskStatusPill status={task.status} />
          {elapsed != null ? (
            <span className="text-xs tabular-nums text-muted">
              {task.status === "in_progress" ? "" : "took "}
              <span className={task.status === "in_progress" ? "text-foreground" : ""}>
                {formatDuration(elapsed)}
              </span>
            </span>
          ) : null}
        </div>

        {draggable && task.status !== "failed" ? (
          <p className="mt-2 text-[11px] text-muted">
            {task.status === "review"
              ? "Drag to To do to run it without approving"
              : "Drag to To do to run it again"}
          </p>
        ) : null}

        {/* Only "todo" is waiting on something that may still complete. A
            skipped task's blocker has already failed for good. */}
        {task.status === "todo" && waitingOn > 0 ? (
          <p className="mt-2 text-xs tabular-nums text-muted">
            Waiting on {waitingOn} task{waitingOn === 1 ? "" : "s"}
          </p>
        ) : null}

        {task.status === "skipped" ? (
          <p className="mt-2 text-xs text-muted">Skipped because a step it needed did not finish.</p>
        ) : null}

        {task.status === "superseded" ? (
          <p className="mt-2 text-xs text-muted">
            {task.superseded_by != null
              ? `Replaced by step ${task.superseded_by}`
              : "Replaced by a repair plan"}
          </p>
        ) : null}

        {task.status === "in_progress" ? (
          <div className="mt-2" aria-live="polite">
            {activity ? (
              <LiveLine message={activity.message} />
            ) : (
              <p className="text-xs text-muted">{agentName} is starting up…</p>
            )}
          </div>
        ) : null}

        {task.status === "review" && !readOnly ? (
          <Button size="sm" className="mt-3 w-full" icon="check" onClick={() => onApprove(task.id)}>
            Approve &amp; run
          </Button>
        ) : null}

        {task.status === "failed" ? (
          <div className="mt-3 rounded-lg border border-hue-red/30 bg-hue-red/[0.06] p-2.5">
            <p className="text-xs font-medium text-danger-soft">This step could not finish</p>
            <p className="mt-1 break-words text-xs leading-snug text-foreground/90">
              {plainTaskFailure(task.error)}
            </p>
            {task.error ? (
              <details className="mt-1.5">
                <summary className="kit-focus cursor-pointer text-xs text-muted">
                  Technical detail
                </summary>
                <p className="mt-1 break-words font-mono text-[11px] text-muted">{task.error}</p>
              </details>
            ) : null}
            {!readOnly ? (
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                className="mt-2.5 w-full"
                onClick={() => onRetry(task.id)}
              >
                Retry this step
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* Self-heal story: attempts > 1 means the orchestrator diagnosed and
            retried at least once. */}
        {task.attempts > 1 ? (
          <details className="mt-2">
            <summary className="kit-focus cursor-pointer text-xs text-muted">
              {task.status === "failed"
                ? `Gave up after ${task.attempts} attempts`
                : task.status === "superseded"
                  ? `Re-planned after ${task.attempts} attempts`
                  : `Healed after ${task.attempts} attempts`}
            </summary>
            <ul className="mt-1 max-h-40 space-y-1.5 overflow-y-auto text-[11px] leading-relaxed text-muted">
              {heal.map((h) => (
                <li key={h.attempt}>
                  <span className="flex flex-wrap gap-x-2">
                    <span className="text-foreground">Attempt {h.attempt}</span>
                    {h.classification ? <span>{h.classification}</span> : null}
                    {h.model ? <span>{h.model}</span> : null}
                    <span className={h.resolved ? "text-ok-soft" : "text-muted"}>
                      {h.resolved ? "fixed" : "unresolved"}
                    </span>
                  </span>
                  <span className="mt-0.5 block break-words">{h.error}</span>
                  {h.diagnosis?.startsWith("Stopping:") ? (
                    <span className="mt-0.5 block break-words text-warn-soft">{h.diagnosis}</span>
                  ) : null}
                  {h.diagnosis?.startsWith("Re-planned") ? (
                    <span className="mt-0.5 block break-words text-muted">{h.diagnosis}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {task.result ? <ResultBlock text={task.result} /> : null}

        {task.tokens_in > 0 || task.tokens_out > 0 ? (
          <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-hairline pt-2 text-[11px] tabular-nums text-muted">
            <span>
              {task.tokens_in} in, {task.tokens_out} out <Term k="tokens">tok</Term>
            </span>
            {task.latency_ms != null ? (
              <span>
                {task.latency_ms < 1000 ? `${task.latency_ms}ms` : formatDuration(task.latency_ms)}
              </span>
            ) : null}
            {cost ? <span>{cost}</span> : null}
          </p>
        ) : null}
      </div>
    </Reveal>
  );
}
