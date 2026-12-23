// The order of a workflow in plain words, for the strip under the canvas:
// "First Deep Research and Market Intelligence work at the same time, then
// Fact Checker, then Creative Writer." Built from the rounds (steps that can
// run together), so it is always true to the links.
import { orderSteps, type WorkflowGraph } from "./graph-model";

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function orderSentence(g: WorkflowGraph, nameOf: (slug: string) => string): string {
  if (g.nodes.length === 0) return "Add a step and the order shows up here in plain words.";
  const order = orderSteps(g);
  if (order.hasLoop) {
    return "Some steps wait for each other in a loop, so none of them can go first. Check the links.";
  }

  // Two steps of the same agent would read as one name, so number them.
  const counts: Record<string, number> = {};
  for (const n of g.nodes) counts[n.agent_slug] = (counts[n.agent_slug] ?? 0) + 1;
  const label = (n: { id: string; agent_slug: string }) =>
    counts[n.agent_slug] > 1
      ? `${nameOf(n.agent_slug)} (step ${order.numberById[n.id]})`
      : nameOf(n.agent_slug);

  if (g.nodes.length === 1) return `Only ${label(g.nodes[0])} runs, all on its own.`;

  const parts = order.rounds.map((round, i) => {
    const names = round.map(label);
    if (i === 0) {
      return names.length === 1 ? `First ${names[0]}` : `First ${joinNames(names)} work at the same time`;
    }
    return names.length === 1 ? `then ${names[0]}` : `then ${joinNames(names)} at the same time`;
  });
  return `${parts.join(", ")}.`;
}
