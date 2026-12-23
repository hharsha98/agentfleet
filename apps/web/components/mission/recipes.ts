// Recipes for the composer: a sentence with blanks. Pure logic, tested in
// recipes.test.ts. The goal text is the whole request (POST /api/v1/runs takes
// only `{goal}`), so a recipe just composes one plain sentence.
import type { IconName } from "@/components/landing/icons";

import { clampGoal } from "./launcher-logic";

export type Blank = {
  id: string;
  /** Shown in the empty field, and used as its accessible name. */
  label: string;
  suggestions: [string, string, string];
  /** Used when the visitor leaves the blank empty. Blanks without one are required. */
  fallback?: string;
};

export type Recipe = {
  id: string;
  label: string;
  icon: IconName;
  /** Text pieces; `{id}` marks a blank. */
  template: string;
  blanks: Blank[];
};

export const RECIPES: Recipe[] = [
  {
    id: "compare",
    label: "Compare",
    icon: "scale",
    template: "Compare {a} and {b} for {who}. End with a {end}.",
    blanks: [
      { id: "a", label: "product A", suggestions: ["Notion", "Postgres", "LangGraph"] },
      { id: "b", label: "product B", suggestions: ["Obsidian", "MySQL", "CrewAI"] },
      { id: "who", label: "who it is for", suggestions: ["a small team", "a beginner", "a startup"], fallback: "a small team" },
      { id: "end", label: "result", suggestions: ["table and a recommendation", "short list of pros and cons", "clear winner"], fallback: "table and a recommendation" },
    ],
  },
  {
    id: "research",
    label: "Research",
    icon: "search",
    template: "Research {topic} and explain {focus}. Write it for {who}.",
    blanks: [
      { id: "topic", label: "a topic", suggestions: ["open-source vector databases", "ways to cut cloud costs", "AI note-taking tools"] },
      { id: "focus", label: "what to find out", suggestions: ["what matters most", "the main risks", "what is worth trying first"], fallback: "what matters most" },
      { id: "who", label: "who reads it", suggestions: ["managers", "engineers", "complete beginners"], fallback: "managers" },
    ],
  },
  {
    id: "plan",
    label: "Plan",
    icon: "list-checks",
    template: "Plan {what} for {who}. Include {parts}.",
    blanks: [
      { id: "what", label: "what to plan", suggestions: ["a product launch", "a customer-support AI assistant", "a month of learning SQL"] },
      { id: "who", label: "who it is for", suggestions: ["a small team", "one person", "a company of 50"], fallback: "a small team" },
      { id: "parts", label: "what it needs", suggestions: ["clear steps, risks and a timeline", "a human approval step", "low running cost"], fallback: "clear steps, risks and a timeline" },
    ],
  },
  {
    id: "write",
    label: "Write",
    icon: "file-text",
    template: "Write {piece} about {topic} for {who}.",
    blanks: [
      { id: "piece", label: "what to write", suggestions: ["a one-page article", "a short summary", "a detailed report"], fallback: "a one-page article" },
      { id: "topic", label: "a topic", suggestions: ["what an AI agent is", "why humans should approve risky steps", "how to judge an AI answer"] },
      { id: "who", label: "who reads it", suggestions: ["non-technical readers", "managers", "customers"], fallback: "non-technical readers" },
    ],
  },
  {
    id: "check",
    label: "Check facts",
    icon: "shield",
    template: "Check these claims: {claims}. Find sources for each one and say what is true, false or unclear.",
    blanks: [
      { id: "claims", label: "the claims", suggestions: ["Python is the most used language", "the Eiffel Tower grows in summer", "bananas are berries"] },
    ],
  },
  {
    id: "analyse",
    label: "Analyse data",
    icon: "chart-column",
    template: "Analyse {data} and find {look}. Show the result as {shape}.",
    blanks: [
      { id: "data", label: "the data", suggestions: ["the sales data by region", "the sales data by month", "the sales data by product"] },
      { id: "look", label: "what to look for", suggestions: ["the biggest trends", "anything unusual", "the best and worst performers"], fallback: "the biggest trends" },
      { id: "shape", label: "the result", suggestions: ["a short report", "a table with a summary", "three key points"], fallback: "a short report" },
    ],
  },
];

export function findRecipe(id: string | null | undefined): Recipe | null {
  return RECIPES.find((r) => r.id === id) ?? null;
}

export type RecipeValues = Record<string, string>;

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
}

/** The value of one blank: what was typed, else its fallback, else "". */
export function blankValue(blank: Blank, values: RecipeValues): string {
  return tidy(values[blank.id] ?? "") || blank.fallback || "";
}

/** True when every required blank has something in it. */
export function recipeReady(recipe: Recipe, values: RecipeValues): boolean {
  return recipe.blanks.every((b) => blankValue(b, values) !== "");
}

/** The finished sentence, or "" while a required blank is empty. */
export function composeRecipe(recipe: Recipe, values: RecipeValues): string {
  if (!recipeReady(recipe, values)) return "";
  const goal = recipe.template.replace(/\{(\w+)\}/g, (_, id: string) => {
    const b = recipe.blanks.find((x) => x.id === id);
    return b ? blankValue(b, values) : "";
  });
  return clampGoal(goal);
}

/** The template cut into text and blank pieces, in order, for rendering. */
export function templatePieces(recipe: Recipe): ({ text: string } | { blank: Blank })[] {
  const out: ({ text: string } | { blank: Blank })[] = [];
  let last = 0;
  for (const m of recipe.template.matchAll(/\{(\w+)\}/g)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: recipe.template.slice(last, at) });
    const b = recipe.blanks.find((x) => x.id === m[1]);
    if (b) out.push({ blank: b });
    last = at + m[0].length;
  }
  if (last < recipe.template.length) out.push({ text: recipe.template.slice(last) });
  return out;
}

// --- the likely team ------------------------------------------------------------------

const FINISHERS = new Set(["creative-writer", "fact-checker", "code-reviewer", "meeting-summarizer"]);

const RECIPE_TEAM: Record<string, string[]> = {
  compare: ["deep-research", "web-navigator", "creative-writer"],
  research: ["deep-research", "web-navigator", "creative-writer"],
  plan: ["system-architect", "deep-research", "creative-writer"],
  write: ["creative-writer", "fact-checker"],
  check: ["web-navigator", "deep-research", "fact-checker"],
  analyse: ["data-analyst", "sql-analytics", "creative-writer"],
};

const KEYWORD_TEAM: [RegExp, string[]][] = [
  [/\b(youtube|videos?|tutorials?)\b/i, ["youtube-research"]],
  [/\b(data|sql|csv|table|sales|orders|customers)\b/i, ["data-analyst"]],
  [/\b(architecture|design|system|plan)\b/i, ["system-architect"]],
  [/\b(market|competitors?|players|industry)\b/i, ["market-intelligence"]],
  [/\b(compare|research|find|look into|best|top|popular)\b/i, ["deep-research", "web-navigator"]],
  [/\b(fact|verify|true|false|claims?)\b/i, ["fact-checker"]],
  [/\b(review|code)\b/i, ["code-reviewer"]],
  [/\b(write|summar\w+|report|article|recommendation|explain)\b/i, ["creative-writer"]],
];

/** A guess at who will probably work on a goal (the planner decides for real). At most four. */
export function likelyTeam(recipeId: string | null, text: string): string[] {
  if (recipeId && RECIPE_TEAM[recipeId]) return RECIPE_TEAM[recipeId];
  const team: string[] = [];
  for (const [re, slugs] of KEYWORD_TEAM) {
    if (re.test(text)) for (const s of slugs) if (!team.includes(s)) team.push(s);
  }
  if (team.length === 0) return ["deep-research", "creative-writer"];
  if (!team.some((s) => FINISHERS.has(s))) team.push("creative-writer");
  return team.slice(0, 4);
}

/** Team in waves for the stage: the goal, the workers, then the ones that finish and check. */
export function teamWaves(team: string[]): string[][] {
  const workers = team.filter((s) => !FINISHERS.has(s));
  const finishers = team.filter((s) => FINISHERS.has(s));
  const out: string[][] = [["goal"]];
  if (workers.length) out.push(workers);
  if (finishers.length) out.push(finishers);
  return out;
}
