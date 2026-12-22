"use client";

// The builder on a phone: no canvas, but the same graph. The steps are a
// vertical list of cards in the order they run. Open a card to change its
// agent, its instruction and which steps it waits for; move it up or down;
// add a step at the bottom. Everything goes through the same functions as the
// canvas, so a workflow built here looks right on a computer and the other way
// round.

import { useState, type CSSProperties } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Button, IconButton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";

import { firstLine, inputsOf, type StepOrder, type StepPatch, type WorkflowGraph } from "./graph-model";
import { StarterGlyphs } from "./starter-glyphs";
import { STARTERS, type Starter } from "./starters";
import { StepForm } from "./step-form";

function runsAfter(graph: WorkflowGraph, order: StepOrder, id: string): string {
  const numbers = inputsOf(graph, id)
    .map((s) => order.numberById[s])
    .filter((n): n is number => n !== undefined)
    .sort((a, b) => a - b);
  if (numbers.length === 0) return "Starts right away";
  return `After step ${numbers.join(" and ")}`;
}

export function PhoneEditor({
  graph,
  order,
  nameOf,
  descriptionOf,
  openId,
  onOpen,
  onPatch,
  onSetInput,
  onChangeAgent,
  onRemove,
  onMove,
  onAdd,
  onStarter,
}: {
  graph: WorkflowGraph;
  order: StepOrder;
  nameOf: (slug: string) => string;
  descriptionOf: (slug: string) => string | undefined;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onPatch: (id: string, patch: StepPatch, key?: string) => void;
  onSetInput: (id: string, sourceId: string, on: boolean) => void;
  onChangeAgent: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onAdd: () => void;
  onStarter: (s: Starter) => void;
}) {
  const [hint, setHint] = useState(true);

  if (graph.nodes.length === 0) {
    return (
      <section aria-label="Steps" className="mt-4">
        <h2 className="font-display text-[30px] leading-tight text-foreground">Where do you want to start?</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">Pick an idea and change it as you like.</p>
        <ul className="mt-5 space-y-3">
          {STARTERS.map((s) => (
            <li key={s.id}>
              <LitButton onClick={() => onStarter(s)} className="flex w-full flex-col gap-4 rounded-2xl bg-[#14141b] p-4">
                <StarterGlyphs slugs={s.slugs} />
                <span>
                  <span className="block text-[15px] font-medium text-foreground">{s.title}</span>
                  <span className="mt-1 block text-[13px] leading-snug text-muted">{s.blurb}</span>
                </span>
              </LitButton>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section aria-label="Steps" className="mt-4">
      {hint ? (
        <p className="mb-3 flex items-start gap-2 rounded-xl border border-hairline bg-white/[0.03] px-3 py-2.5 text-[13px] leading-snug text-muted">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 room-ink" />
          <span className="flex-1">Steps run from the top. Open a step to change it or to choose which steps it waits for.</span>
          <button type="button" aria-label="Hide this tip" onClick={() => setHint(false)} className="kit-focus -m-3 p-3 text-muted">
            <Icon name="x" className="h-4 w-4" />
          </button>
        </p>
      ) : null}

      <ol className="space-y-3">
        {order.steps.map((step, i) => {
          const visual = AGENT_VISUALS[step.agent_slug];
          const hue = visual?.hue ?? hueForSlug(step.agent_slug);
          const open = openId === step.id;
          const name = nameOf(step.agent_slug);
          const title = step.title.trim() || name;
          const preview = firstLine(step.instruction);
          return (
            <li
              key={step.id}
              id={`step-${step.id}`}
              data-selected={open ? "true" : undefined}
              className="lit rounded-2xl"
              style={{ "--room": `var(--hue-${hue})` } as CSSProperties}
            >
              <div className="flex items-stretch">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => onOpen(open ? null : step.id)}
                  className="kit-focus-inset flex min-h-[72px] min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl p-3.5 text-left"
                >
                  <span className="font-display w-6 shrink-0 text-center text-[24px] leading-none tabular-nums text-muted">{i + 1}</span>
                  <span className="stage-tile flex h-11 w-11 shrink-0 items-center justify-center" style={{ "--node": `var(--hue-${hue})` } as CSSProperties}>
                    <span className="h-[22px] w-[22px]" style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
                      <Icon name={visual?.icon ?? "bot"} className="block h-full w-full" />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-foreground">{title}</span>
                    <span className="block truncate text-[13px] text-muted">{runsAfter(graph, order, step.id)}</span>
                    {open ? null : (
                      <span className={`mt-0.5 block truncate text-[13px] ${preview ? "text-foreground/70" : "text-warn-soft"}`}>
                        {preview || "Say what this step should do"}
                      </span>
                    )}
                  </span>
                  <Icon name="chevron-down" className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                </button>
              </div>

              {open ? (
                <div className="border-t border-hairline px-3.5 pb-4 pt-4">
                  <div className="mb-5 flex items-center gap-2">
                    <IconButton
                      icon="arrow-right"
                      aria-label={`Move step ${i + 1} up`}
                      variant="secondary"
                      className="-rotate-90"
                      disabled={i === 0}
                      onClick={() => onMove(step.id, -1)}
                    />
                    <IconButton
                      icon="arrow-right"
                      aria-label={`Move step ${i + 1} down`}
                      variant="secondary"
                      className="rotate-90"
                      disabled={i === order.steps.length - 1}
                      onClick={() => onMove(step.id, 1)}
                    />
                    <span className="text-[13px] text-muted">Move this step earlier or later</span>
                  </div>
                  <StepForm
                    step={step}
                    graph={graph}
                    order={order}
                    nameOf={nameOf}
                    description={descriptionOf(step.agent_slug)}
                    onPatch={(patch, key) => onPatch(step.id, patch, key)}
                    onSetInput={(src, on) => onSetInput(step.id, src, on)}
                    onChangeAgent={() => onChangeAgent(step.id)}
                    onRemove={() => onRemove(step.id)}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Button variant="secondary" icon="plus" className="mt-4 w-full" size="lg" onClick={onAdd}>
        Add a step
      </Button>
    </section>
  );
}
