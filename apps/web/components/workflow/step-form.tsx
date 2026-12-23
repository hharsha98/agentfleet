"use client";

// Everything you can change about one step, in plain words. Used by the side
// panel on a computer and inside each step card on a phone, so both edit the
// same things the same way.

import { useId, type CSSProperties } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Button, Toggle } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import { agentPromise, suggestionsFor } from "./agent-copy";
import { descendantsOf, inputsOf, outputsOf, wouldLoop, type StepNode, type StepOrder, type StepPatch, type WorkflowGraph } from "./graph-model";

const LABEL = "text-sm font-medium text-foreground";
const FIELD =
  "kit-t kit-focus-inset w-full rounded-lg border border-hairline bg-surface-0 px-3 py-2.5 text-base leading-relaxed outline-none placeholder:text-zinc-500 sm:text-sm";

export function StepForm({
  step,
  graph,
  order,
  nameOf,
  description,
  onPatch,
  onSetInput,
  onChangeAgent,
  onRemove,
}: {
  step: StepNode;
  graph: WorkflowGraph;
  order: StepOrder;
  nameOf: (slug: string) => string;
  /** The agent's own description, for custom agents with no built-in promise. */
  description?: string;
  onPatch: (patch: StepPatch, key?: string) => void;
  onSetInput: (sourceId: string, on: boolean) => void;
  onChangeAgent: () => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const visual = AGENT_VISUALS[step.agent_slug];
  const hue = visual?.hue ?? hueForSlug(step.agent_slug);
  const agentName = nameOf(step.agent_slug);

  const inputs = new Set(inputsOf(graph, step.id));
  const after = descendantsOf(graph, step.id);
  const others = order.steps.filter((n) => n.id !== step.id);
  const outputs = outputsOf(graph, step.id)
    .map((id) => graph.nodes.find((n) => n.id === id))
    .filter((n): n is StepNode => !!n);
  const ideas = suggestionsFor(step.agent_slug);

  return (
    <div className="space-y-6">
      <section aria-label="Agent">
        <div className="flex items-center gap-3">
          <span
            className="stage-tile flex h-12 w-12 shrink-0 items-center justify-center"
            style={{ "--node": `var(--hue-${hue})` } as CSSProperties}
          >
            <span className="h-6 w-6" style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
              <Icon name={visual?.icon ?? "bot"} className="block h-full w-full" />
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium leading-tight text-foreground">{agentName}</p>
            <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">
              {agentPromise({ slug: step.agent_slug, description })}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={onChangeAgent}>
            Change
          </Button>
        </div>
      </section>

      <section aria-label="Instruction">
        <label htmlFor={`${uid}-do`} className={LABEL}>
          What should this step do?
        </label>
        <textarea
          id={`${uid}-do`}
          value={step.instruction}
          onChange={(e) => onPatch({ instruction: e.target.value }, `instruction:${step.id}`)}
          maxLength={8000}
          rows={5}
          placeholder="Say it the way you would to a colleague."
          className={`${FIELD} mt-2 resize-y`}
        />
        {step.instruction.trim() === "" ? (
          <p className="mt-2 flex items-start gap-2 text-[13px] leading-snug text-warn-soft">
            <Icon name="alert-triangle" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Nothing here yet. The agent only sees the name of the step and may just ask what to do.
          </p>
        ) : null}
        <div className="mt-3">
          <p className="text-[13px] text-muted">Ideas for {agentName}</p>
          <ul className="mt-2 space-y-1.5">
            {ideas.map((idea) => (
              <li key={idea}>
                <button
                  type="button"
                  onClick={() => onPatch({ instruction: idea })}
                  className="kit-t kit-focus kit-press w-full cursor-pointer rounded-lg border border-hairline bg-white/[0.02] px-3 py-2 text-left text-[13px] leading-snug text-foreground/90 hover:border-white/25 hover:bg-white/[0.06]"
                >
                  {idea}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-label="Uses results from">
        <h3 className={LABEL}>Uses results from</h3>
        <p className="mt-1 text-[13px] leading-snug text-muted">
          Switch on the steps this one waits for. With nothing on, it starts right away, at the same time as the other
          steps that have no link.
        </p>
        <div data-testid="connect-select" className="mt-3 divide-y divide-hairline rounded-xl border border-hairline">
          {others.length === 0 ? (
            <p className="px-3 py-3 text-[13px] text-muted">Add another step first, then link them here.</p>
          ) : (
            others.map((n) => {
              const on = inputs.has(n.id);
              const loops = !on && (after.has(n.id) || wouldLoop(graph, n.id, step.id));
              return (
                <div key={n.id} className="px-3 py-1">
                  <Toggle
                    checked={on}
                    onChange={(v) => onSetInput(n.id, v)}
                    label={
                      <span className="block min-w-0">
                        <span className="block truncate text-sm">
                          <span className="tabular-nums text-muted">{order.numberById[n.id]}. </span>
                          {n.title.trim() || nameOf(n.agent_slug)}
                        </span>
                        {loops ? <span className="block text-[12px] leading-tight text-warn-soft">Comes after this step, so this makes a loop</span> : null}
                      </span>
                    }
                  />
                </div>
              );
            })
          )}
        </div>
        <p data-testid="outgoing-edges" className="mt-3 text-[13px] leading-snug text-muted">
          {outputs.length === 0
            ? "No step uses this result yet."
            : `Its result goes to ${outputs.map((n) => `step ${order.numberById[n.id]}`).join(", ")}.`}
        </p>
      </section>

      <section aria-label="Approval">
        <Toggle
          checked={step.needs_approval}
          onChange={(v) => onPatch({ needs_approval: v })}
          label="Ask me before this step continues"
        />
        <p className="ml-14 text-[13px] leading-snug text-muted">The mission stops here until you press Approve.</p>
      </section>

      <details className="group rounded-xl border border-hairline">
        <summary className="kit-focus flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-sm text-foreground [&::-webkit-details-marker]:hidden">
          Details
          <Icon name="chevron-down" className="h-4 w-4 text-muted transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <div className="space-y-2 border-t border-hairline px-3 py-3">
          <label htmlFor={`${uid}-name`} className="text-sm text-foreground">
            Name of this step
          </label>
          <input
            id={`${uid}-name`}
            value={step.title}
            onChange={(e) => onPatch({ title: e.target.value }, `title:${step.id}`)}
            maxLength={200}
            placeholder={agentName}
            className={`${FIELD} h-10 py-0`}
          />
          <p className="text-[13px] leading-snug text-muted">Shown on the mission board. Left empty, it uses the agent&apos;s name.</p>
        </div>
      </details>

      <Button variant="danger" icon="trash" className="w-full" onClick={onRemove}>
        Delete this step
      </Button>
    </div>
  );
}
