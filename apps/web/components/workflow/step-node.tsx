"use client";

// One step on the canvas: a big, readable card with the agent's tile, the
// step's name, the first line of its instruction, its place in the order, and
// two link dots with a generous hit area. React Flow draws and moves it; this
// file only decides how it looks.

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";

import { firstLine, type StepNode } from "./graph-model";
import styles from "./builder.module.css";

export type StepNodeData = {
  step: StepNode;
  agentName: string;
  /** The number printed on the card, 1 for the first step to run. */
  number: number;
  /** A plain sentence when the last check marked this step, else undefined. */
  problem?: string;
  onAddAfter: (id: string) => void;
};

export type StepFlowNode = Node<StepNodeData, "step">;

export function StepNodeView({ id, data, selected }: NodeProps<StepFlowNode>) {
  const { step, agentName, number, problem, onAddAfter } = data;
  const visual = AGENT_VISUALS[step.agent_slug];
  const hue = visual?.hue ?? hueForSlug(step.agent_slug || id);
  const instruction = firstLine(step.instruction);
  const title = step.title.trim() || agentName;
  const showAgent = title !== agentName;

  return (
    <div
      className={styles.node}
      style={{ "--node": `var(--hue-${hue})` } as CSSProperties}
      data-selected={selected ? "true" : undefined}
      data-invalid={problem ? "true" : undefined}
      data-node-invalid={problem ? "true" : undefined}
      title={problem}
    >
      <Handle type="target" position={Position.Left} className={styles.handle} aria-label="Link in: this step uses the result of another" />

      <span className={styles.number} aria-hidden>
        {number}
      </span>

      <div className={styles.head}>
        <span className="stage-tile flex h-11 w-11 shrink-0 items-center justify-center" style={{ borderRadius: 14 }}>
          <span className="h-[22px] w-[22px]" style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
            <Icon name={visual?.icon ?? "bot"} className="block h-full w-full" />
          </span>
        </span>
        <div className="min-w-0">
          <p className={`${styles.title} truncate`}>{title}</p>
          {showAgent ? <p className={`${styles.agent} truncate`}>{agentName}</p> : null}
        </div>
      </div>

      {instruction ? (
        <p className={styles.instruction}>{instruction}</p>
      ) : (
        <p className={styles.missing}>
          <Icon name="pencil" className="h-3.5 w-3.5 shrink-0" />
          Say what this step should do
        </p>
      )}

      <div className={styles.foot}>
        {step.needs_approval ? (
          <span className={styles.chip}>
            <Icon name="pause" className="h-3 w-3" />
            Asks you first
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          className={`${styles.after} nodrag nopan`}
          aria-label={`Add a step after ${title}`}
          title="Add a step after this one"
          onClick={(e) => {
            e.stopPropagation();
            onAddAfter(id);
          }}
        >
          <Icon name="plus" className="h-4 w-4" />
        </button>
      </div>

      <Handle type="source" position={Position.Right} className={styles.handle} aria-label="Link out: drag to another step so it uses this result" />
    </div>
  );
}
