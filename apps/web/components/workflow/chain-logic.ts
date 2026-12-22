// Plain functions behind the Workflows list page: how a chain is laid out as
// rounds, what the preview says in each round, and which saved workflows are
// real and which are empty drafts.

import { orderSteps, type WorkflowGraph } from "./graph-model";

export type ChainStep = { id: string; slug: string; number: number; job: string };

/** The chain as rounds, left to right. Steps in one round run at the same time. */
export function chainRounds(graph: WorkflowGraph, jobs: Record<string, string> = {}): ChainStep[][] {
  const order = orderSteps(graph);
  // A loop has no rounds; show the steps in a row rather than nothing.
  const rounds = order.hasLoop ? order.steps.map((s) => [s]) : order.rounds;
  return rounds.map((round) =>
    round.map((s) => ({ id: s.id, slug: s.agent_slug, number: order.numberById[s.id] ?? 0, job: jobs[s.id] ?? "" })),
  );
}

/** "Deep Research collects facts" for one step. Falls back to the agent's name alone. */
export function stepCaption(step: ChainStep, nameOf: (slug: string) => string): string {
  const name = nameOf(step.slug);
  return step.job ? `${name} ${step.job}` : name;
}

/**
 * One caption per round for the preview. A lone step reads "1. Fact Checker
 * checks the claim"; steps that run together read "2 and 3. Both run at the
 * same time: ...".
 */
export function previewCaptions(rounds: ChainStep[][], nameOf: (slug: string) => string): string[] {
  return rounds.map((round) => {
    if (round.length === 1) return `${round[0].number}. ${stepCaption(round[0], nameOf)}`;
    const numbers = round.map((s) => s.number);
    const head = numbers.length === 2 ? `${numbers[0]} and ${numbers[1]}` : `${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
    return `${head}. At the same time: ${round.map((s) => stepCaption(s, nameOf)).join(", and ")}`;
  });
}

export type Summary = { id: string; name: string; node_count: number };

/** Saved workflows with at least one step, and the empty drafts apart. */
export function splitDrafts<T extends Summary>(list: T[]): { real: T[]; empty: T[] } {
  const real: T[] = [];
  const empty: T[] = [];
  for (const w of list) (w.node_count > 0 ? real : empty).push(w);
  return { real, empty };
}

/** A search that matches any word of the query against the name and the description. */
export function matchesQuery(item: { name: string; description?: string }, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${item.name} ${item.description ?? ""}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export const SEARCH_FROM = 6;

/** "14 empty drafts", "1 empty draft". */
export function draftsLine(n: number): string {
  return `${n} empty ${n === 1 ? "draft" : "drafts"}`;
}

export type CleanupResult = { deleted: number; kept: number };

/** The sentence shown after "Delete all empty drafts" has finished. */
export function cleanupSentence({ deleted, kept }: CleanupResult): string {
  if (deleted === 0 && kept === 0) return "There was nothing to delete.";
  const gone = `Deleted ${deleted} empty ${deleted === 1 ? "draft" : "drafts"}.`;
  if (kept === 0) return gone;
  return `${gone} ${kept} could not be deleted, because ${kept === 1 ? "it belongs" : "they belong"} to the demo.`;
}
