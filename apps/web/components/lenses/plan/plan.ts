// The orchestrator's plan: a goal split into numbered steps, each handled by
// one agent. Parsed from lines like `1. **Find the facts** (agent: deep-research): ...`.

import { encodeText } from "@/lib/text-cut";

export const KNOWN_AGENTS = [
  "deep-research", "market-intelligence", "clinical-research", "patent-scout", "competitor-monitor", "web-navigator",
  "youtube-research", "fact-checker", "creative-writer", "outreach", "resume-builder", "sql-analytics", "data-analyst",
  "system-architect", "code-reviewer", "meeting-notes", "orchestrator",
] as const;

export type PlanStep = { n: number; title: string; detail: string; agent?: string; agents: string[] };

export function agentName(slug: string): string {
  return slug.split("-").map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
}

/** Role words an orchestrator uses for a specialist ("Researcher: ...", "(writer)"). */
const ROLE_WORDS: [RegExp, string][] = [
  [/\bresearchers?\b/i, "deep-research"],
  [/\bwriters?\b/i, "creative-writer"],
  [/\barchitects?\b/i, "system-architect"],
  [/\b(data )?analysts?\b/i, "data-analyst"],
  [/\bcode reviewers?\b|\breviewer\b/i, "code-reviewer"],
  [/\bfact[- ]?checkers?\b/i, "fact-checker"],
];

function agentsIn(text: string): string[] {
  const found: { slug: string; at: number }[] = [];
  for (const slug of KNOWN_AGENTS) {
    const m = new RegExp(`(^|[^a-z-])${slug}([^a-z-]|$)`, "i").exec(text);
    if (m) found.push({ slug, at: m.index });
  }
  for (const [re, slug] of ROLE_WORDS) {
    const m = re.exec(text);
    if (m && !found.some((f) => f.slug === slug)) found.push({ slug, at: m.index });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.slug);
}

const ITEM = /^\s*(\d+)[.)]\s+(.*\S)\s*$/;
const STEP_HEADING = /^\s{0,3}#{2,5}\s+(?:step\s*)?(\d+)\s*[.):\u2014-]?\s*(.+?)\s*#*\s*$/i;

const clean = (s: string) =>
  s.replace(/\*\*|__|`/g, "").replace(/\(\s*\)/g, "").replace(/\s+/g, " ").replace(/^[\s:,\-\u2014]+|[\s:,\-\u2014(]+$/g, "").trim();

function build(text: string, steps: PlanStep[], extra = ""): void {
  let rest = text;
  const named = KNOWN_AGENTS.find((a) => new RegExp(`(^|[^a-z-])${a}([^a-z-]|$)`, "i").test(rest));
  if (named) rest = rest.replace(new RegExp(`\\(?\\s*(?:agent\\s*:\\s*)?[\`*_]*${named}[\`*_]*\\s*\\)?`, "i"), " ");
  const bold = /^\*\*(.+?)\*\*[\s:\u2014-]*/.exec(rest);
  let title: string;
  let detail: string;
  if (bold) {
    title = bold[1];
    detail = rest.slice(bold[0].length);
  } else {
    const split = /^(.{3,70}?)(?:\s*:\s+|\s+[\u2014-]\s+|\.\s+)(.+)$/.exec(rest);
    title = split ? split[1] : rest;
    detail = split ? split[2] : "";
  }
  if (extra) detail = detail ? `${detail} ${extra}` : extra;
  const t = clean(title).replace(/\.$/, "");
  if (!t) return;
  const agents = agentsIn(text + " " + extra);
  steps.push({ n: steps.length + 1, title: t, detail: clean(detail), agent: agents[0], agents });
}

/**
 * Steps from numbered lines (`1. **Title** (agent: name): what happens`) or from
 * "Step 1: Title" headings with a line or two below. A specialist is shown only
 * when the text names one, by slug or as a role such as "Researcher: ...".
 */
export function parsePlan(answer: string): PlanStep[] {
  const steps: PlanStep[] = [];
  const lines = answer.split("\n");
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = STEP_HEADING.exec(line);
    if (h) {
      const body: string[] = [];
      for (let j = i + 1; j < lines.length && lines[j].trim() && !/^\s{0,3}#/.test(lines[j]) && body.length < 3; j++) body.push(lines[j].replace(/^\s*[-*\u2022]\s+/, ""));
      build(h[2], steps, body.join(" "));
      continue;
    }
    const m = ITEM.exec(line);
    if (m) build(m[2], steps);
  }
  return steps;
}

export const SIZES = [
  { id: 3, label: "Small team", text: "3 steps" },
  { id: 5, label: "Medium team", text: "5 steps" },
  { id: 7, label: "Large team", text: "7 steps" },
] as const;
export type SizeId = (typeof SIZES)[number]["id"];

export const GOAL_IDEAS = [
  "Launch a small online shop for handmade candles",
  "Prepare a talk about AI for a school",
  "Compare three project tools for my team",
  "Plan a product demo for a new customer",
];

export const DEFAULT_GOAL = GOAL_IDEAS[0];

export function composePlanRequest(goal: string, size: SizeId): string {
  const g = goal.trim() || DEFAULT_GOAL;
  return [
    `Goal: ${g}`,
    `Split this goal into exactly ${size} numbered steps. Give each step to the best agent from this list: ${KNOWN_AGENTS.filter((a) => a !== "orchestrator").join(", ")}.`,
    "Write each step on one line, exactly like this: 1. **Short title** (agent: agent-name): what happens in this step and what it hands to the next one.",
    "Add no other numbered lists.",
  ].join("\n");
}

export function goalFromRequest(prompt: string): string | null {
  const m = /^Goal:\s*(.+)$/m.exec(prompt);
  return m ? m[1].trim() : null;
}

export function missionLink(goal: string): string {
  return `/missions?goal=${encodeText(goal, 300)}`;
}
