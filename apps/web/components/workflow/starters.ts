// The three ideas on an empty canvas. Two are small ready-made chains with
// instructions to fill in (the [square brackets] ask for your own words); the
// third just opens the step picker.
import { EMPTY_GRAPH, addStep, tidy, type WorkflowGraph } from "./graph-model";

export type StarterStep = {
  slug: string;
  title: string;
  instruction: string;
  /** Positions in this list of the steps whose result this step uses. */
  after: number[];
};

export type Starter = {
  id: "research-check-write" | "watch-a-competitor" | "one-step";
  title: string;
  blurb: string;
  steps: StarterStep[];
  /** For the small picture on the card. */
  slugs: string[];
};

export const STARTERS: readonly Starter[] = [
  {
    id: "research-check-write",
    title: "Research, check, write",
    blurb: "Gather facts, check them, then write them up.",
    slugs: ["deep-research", "fact-checker", "creative-writer"],
    steps: [
      {
        slug: "deep-research",
        title: "Research the topic",
        instruction: "Research [your topic] and list the key facts. Give a source link for every fact.",
        after: [],
      },
      {
        slug: "fact-checker",
        title: "Check the facts",
        instruction:
          "Check every fact from the earlier step against a source. Mark each one confirmed or unclear.",
        after: [0],
      },
      {
        slug: "creative-writer",
        title: "Write it up",
        instruction: "Write a 200-word summary using only the confirmed facts. Plain prose, no bullet points.",
        after: [1],
      },
    ],
  },
  {
    id: "watch-a-competitor",
    title: "Watch a competitor",
    blurb: "Two lookups side by side, then one short update.",
    slugs: ["competitor-monitor", "market-intelligence", "creative-writer"],
    steps: [
      {
        slug: "competitor-monitor",
        title: "See what they announced",
        instruction: "Find what [competitor] announced in the last month. Give a link for each item.",
        after: [],
      },
      {
        slug: "market-intelligence",
        title: "See how the market moved",
        instruction: "Find recent funding, pricing and product news for [competitor] and its closest rivals.",
        after: [],
      },
      {
        slug: "creative-writer",
        title: "Write the update",
        instruction: "Write a five-line update for my team from the two earlier steps. Most important change first.",
        after: [0, 1],
      },
    ],
  },
  {
    id: "one-step",
    title: "Start with one step",
    blurb: "Pick an agent and build from there.",
    slugs: ["orchestrator"],
    steps: [],
  },
];

/**
 * The graph for a starter. Steps whose agent is not in `knownSlugs` are left
 * out (an agent could have been deleted), and the rest are tidied into columns.
 */
export function buildStarter(starter: Starter, knownSlugs: readonly string[]): WorkflowGraph {
  let g = EMPTY_GRAPH;
  const ids: (string | null)[] = [];
  starter.steps.forEach((s, i) => {
    if (!knownSlugs.includes(s.slug)) {
      ids.push(null);
      return;
    }
    const id = `s${i + 1}`;
    ids.push(id);
    g = addStep(g, { agent_slug: s.slug, title: s.title, instruction: s.instruction }, { id }).graph;
  });
  starter.steps.forEach((s, i) => {
    const to = ids[i];
    if (!to) return;
    for (const from of s.after) {
      const source = ids[from];
      if (source) g = { ...g, edges: [...g.edges, { id: `e${from + 1}-${i + 1}`, source, target: to }] };
    }
  });
  return tidy(g).graph;
}
