import type { TourStep } from "@/components/room";

/** The four stops of "Show me around" in the builder. The targets are data-tour names. */
export const BUILDER_TOUR: TourStep[] = [
  {
    target: "wf-add",
    title: "Add a step",
    body: "Pick an agent. Each one is a small specialist. The new step joins the one you have selected, so a chain builds itself.",
  },
  {
    target: "wf-canvas",
    title: "Link steps by dragging",
    body: "Drag from the dot on a step's right edge to another step. That one then waits and uses the result. Steps with no link between them run at the same time.",
  },
  {
    target: "wf-check",
    title: "Check before you run",
    body: "Check reads your workflow and lists anything that would stop it, in plain words. Press a line to jump to the step.",
  },
  {
    target: "wf-run",
    title: "Run it",
    body: "Run starts a mission. Every step does its job in order, and you watch it happen on the mission board.",
  },
];
