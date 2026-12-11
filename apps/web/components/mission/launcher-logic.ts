// Pure logic for the guided mission launcher (no React, no DOM), so it can be
// unit tested with `npx tsx --test components/mission/launcher-logic.test.ts`.
//
// Six mission types. Each one lists the controls it shows and knows how to
// turn those answers into one plain-English goal. POST /api/v1/runs takes only
// `{goal}`, so the goal text IS the whole request. The agents listed are a
// hint (the same heuristics as the one-click examples), not a promise: the
// orchestrator decides the real team.
import type { Hue, IconName } from "@/components/landing/icons";

/** The API rejects goals longer than this (see launchErrorMessage's 422). */
export const GOAL_MAX = 2000;

export type MissionKindId =
  | "research"
  | "compare"
  | "learning"
  | "market"
  | "design"
  | "write";

export type ChoiceControl = {
  label: string;
  options: string[];
  /** Several chips can be on at once. */
  multi?: boolean;
};

export type CountControl = {
  label: string;
  options: number[];
  default: number;
};

export type LengthOption = { value: string; label: string };

export type MissionKind = {
  id: MissionKindId;
  title: string;
  blurb: string;
  icon: IconName;
  hue: Hue;
  agents: string[];
  eta: string;
  topic: { label: string; placeholder: string; suggestions: string[] };
  /** Audience, region, level or "must include" chips. */
  audience: ChoiceControl;
  /** Optional "how many" control. */
  count?: CountControl;
  length: { label: string; options: LengthOption[]; default: string };
};

const STD_LENGTH: LengthOption[] = [
  { value: "short", label: "Short" },
  { value: "page", label: "One page" },
  { value: "detailed", label: "Detailed" },
];

export const MISSION_KINDS: MissionKind[] = [
  {
    id: "research",
    title: "Research and recommend",
    blurb: "Look into a question and finish with a clear recommendation.",
    icon: "search",
    hue: "amber",
    agents: ["deep-research", "web-navigator", "creative-writer"],
    eta: "About 1 to 2 min",
    topic: {
      label: "What should the fleet look into?",
      placeholder: "For example: the best way to add search to a small web app",
      suggestions: [
        "open-source vector databases",
        "ways to cut cloud costs",
        "AI note-taking tools",
      ],
    },
    audience: {
      label: "Who is it for?",
      options: ["A small team", "Managers", "Beginners", "Engineers"],
    },
    length: { label: "How long?", options: STD_LENGTH, default: "page" },
  },
  {
    id: "compare",
    title: "Compare options",
    blurb: "Put the top choices side by side and pick one.",
    icon: "scale",
    hue: "blue",
    agents: ["deep-research", "web-navigator", "creative-writer"],
    eta: "About 1 to 2 min",
    topic: {
      label: "What are you comparing?",
      placeholder: "For example: open-source multi-agent frameworks",
      suggestions: [
        "open-source multi-agent frameworks",
        "vector databases",
        "project management tools",
      ],
    },
    audience: {
      label: "Who is it for?",
      options: ["A small team", "A startup", "A large company", "Students"],
    },
    count: { label: "How many options?", options: [2, 3, 4], default: 3 },
    length: { label: "How long?", options: STD_LENGTH, default: "page" },
  },
  {
    id: "learning",
    title: "Learning plan from videos",
    blurb: "Find good videos on a topic and turn them into a study plan.",
    icon: "play",
    hue: "red",
    agents: ["youtube-research", "deep-research", "creative-writer"],
    eta: "About 1 to 2 min",
    topic: {
      label: "What do you want to learn?",
      placeholder: "For example: LangGraph",
      suggestions: ["LangGraph", "SQL for analysts", "prompt engineering"],
    },
    audience: {
      label: "Your level",
      options: ["Complete beginner", "Some experience", "Advanced"],
    },
    count: { label: "How many videos?", options: [3, 5, 7], default: 3 },
    length: {
      label: "Plan length",
      options: [
        { value: "short", label: "One day" },
        { value: "page", label: "One week" },
        { value: "detailed", label: "Four weeks" },
      ],
      default: "page",
    },
  },
  {
    id: "market",
    title: "Market map",
    blurb: "Map the main players in a space and how they differ.",
    icon: "radar",
    hue: "cyan",
    agents: ["market-intelligence", "web-navigator", "deep-research"],
    eta: "About 1 to 3 min",
    topic: {
      label: "Which market?",
      placeholder: "For example: EV-charging networks",
      suggestions: ["EV-charging networks", "meal-kit services", "AI coding assistants"],
    },
    audience: {
      label: "Region",
      options: ["Germany", "Europe", "United States", "Worldwide"],
    },
    count: { label: "How many players?", options: [3, 5, 8], default: 5 },
    length: { label: "How long?", options: STD_LENGTH, default: "page" },
  },
  {
    id: "design",
    title: "Design a system",
    blurb: "Sketch an architecture, with the trade-offs spelled out.",
    icon: "server",
    hue: "violet",
    agents: ["system-architect", "creative-writer"],
    eta: "About 1 to 2 min",
    topic: {
      label: "What should it do?",
      placeholder: "For example: a customer-support AI assistant",
      suggestions: [
        "a customer-support AI assistant",
        "a document search service",
        "a daily report generator",
      ],
    },
    audience: {
      label: "It must include",
      multi: true,
      options: [
        "a human approval step",
        "low running cost",
        "audit logging",
        "a simple first version",
      ],
    },
    length: { label: "How long?", options: STD_LENGTH, default: "page" },
  },
  {
    id: "write",
    title: "Write it up",
    blurb: "Turn a topic into a clear, fact-checked piece of writing.",
    icon: "file-text",
    hue: "green",
    agents: ["creative-writer", "fact-checker"],
    eta: "About 1 min",
    topic: {
      label: "What should it be about?",
      placeholder: "For example: why small teams should review AI output",
      suggestions: [
        "what an AI agent is",
        "why humans should approve risky steps",
        "how to evaluate an AI answer",
      ],
    },
    audience: {
      label: "Who will read it?",
      options: ["Non-technical readers", "Engineers", "Managers", "Customers"],
    },
    length: { label: "How long?", options: STD_LENGTH, default: "page" },
  },
];

export function findKind(id: string | null | undefined): MissionKind | null {
  return MISSION_KINDS.find((k) => k.id === id) ?? null;
}

/** What the visitor has answered so far for one mission type. */
export type LauncherAnswers = {
  topic: string;
  /** Selected audience chips (one, or several when the type allows). */
  audience: string[];
  count: number;
  length: string;
};

export function defaultAnswers(kind: MissionKind): LauncherAnswers {
  return {
    topic: "",
    audience: [],
    count: kind.count?.default ?? 0,
    length: kind.length.default,
  };
}

const NUMBER_WORDS: Record<number, string> = {
  2: "two",
  3: "three",
  4: "four",
  5: "five",
  7: "seven",
  8: "eight",
};

export function numberWord(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

const LENGTH_NOUN: Record<string, string> = {
  short: "a short summary",
  page: "a one-page write-up",
  detailed: "a detailed report",
};

const PLAN_LENGTH: Record<string, string> = {
  short: "one-day",
  page: "one-week",
  detailed: "four-week",
};

const TABLE_DEPTH: Record<string, string> = {
  short: "in a short table",
  page: "in a one-page summary",
  detailed: "in a detailed report with sources",
};

/**
 * The composed goal for a mission type. Returns "" until there is a topic, so
 * the launcher can keep Launch disabled. Never longer than GOAL_MAX.
 */
export function composeGoal(kind: MissionKind, a: LauncherAnswers): string {
  const topic = squash(a.topic);
  if (!topic) return "";
  const aud = a.audience.map(squash).filter(Boolean);
  const noun = LENGTH_NOUN[a.length] ?? LENGTH_NOUN.page;
  const count = a.count > 0 ? a.count : (kind.count?.default ?? 3);
  let goal: string;
  switch (kind.id) {
    case "research":
      goal = `Research ${topic} and write ${noun} with a clear recommendation${
        aud.length ? ` for ${lower(joinList(aud))}` : ""
      }`;
      break;
    case "compare":
      goal = `Compare the ${numberWord(count)} most popular ${topic} and write ${noun} recommendation${
        aud.length ? ` for ${lower(joinList(aud))}` : ""
      }`;
      break;
    case "learning":
      goal = `Find ${count} good YouTube videos to learn ${topic} and turn them into a ${
        PLAN_LENGTH[a.length] ?? PLAN_LENGTH.page
      } study plan${aud.length ? ` for a ${lower(joinList(aud))} learner` : ""}`;
      break;
    case "market":
      goal = `Map the top ${count} ${topic}${
        aud.length ? ` in ${joinList(aud)}` : ""
      } and summarise how they differ ${TABLE_DEPTH[a.length] ?? TABLE_DEPTH.page}`;
      break;
    case "design":
      goal = `Design the architecture for ${topic}${
        aud.length ? `, including ${joinList(aud.map(lower))}` : ""
      }. Explain the main trade-offs in ${noun}`;
      break;
    case "write":
    default:
      goal = `Write ${noun} about ${topic}${
        aud.length ? ` for ${lower(joinList(aud))}` : ""
      }, and fact-check the main claims`;
      break;
  }
  return clampGoal(goal);
}

export function clampGoal(goal: string): string {
  const text = goal.trim();
  return text.length > GOAL_MAX ? text.slice(0, GOAL_MAX) : text;
}

/** How far through Choose, Customize, Launch the visitor is (0, 1 or 2). */
export function launcherStep(kind: MissionKind | null, goal: string): 0 | 1 | 2 {
  if (!kind) return 0;
  return goal.trim() ? 2 : 1;
}
