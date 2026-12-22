// The pure side of the "Build your own" workshop: starting ideas, the
// personality choices and how they are written into instructions, name
// suggestions, readiness, validation and the saved draft. No React.

import {
  PROMPT_MAX,
  isValidSlug,
  slugify,
  type Agent,
  type McpServer,
} from "@/components/builder/builder-logic";
import type { Hue, IconName } from "@/components/landing/icons";
import { shortPromise } from "@/lib/short-text";

import { shortTitle } from "./agent-copy";

// ------------------------------------------------------------- personality

export type Tone = "friendly" | "professional" | "playful" | "direct";
export type Length = "short" | "medium" | "detailed";
export type Unknown = "say" | "ask" | "search";
export type Language = "same" | "English" | "German" | "French" | "Spanish";

export type Personality = {
  tone: Tone;
  length: Length;
  language: Language;
  unknown: Unknown;
  never: string[];
};

export const DEFAULT_PERSONALITY: Personality = {
  tone: "friendly",
  length: "medium",
  language: "same",
  unknown: "say",
  never: ["Make things up"],
};

export const TONES: { value: Tone; label: string; line: string }[] = [
  { value: "friendly", label: "Friendly", line: "warm and friendly" },
  { value: "professional", label: "Professional", line: "professional and calm" },
  { value: "playful", label: "Playful", line: "light and playful, with a little humor" },
  { value: "direct", label: "Direct", line: "direct and to the point" },
];

export const LENGTHS: { value: Length; label: string; line: string }[] = [
  { value: "short", label: "Short", line: "Keep answers short: three sentences or fewer unless the user asks for more." },
  { value: "medium", label: "Medium", line: "Keep answers clear and about one short paragraph, with a list when it helps." },
  { value: "detailed", label: "Detailed", line: "Give thorough answers with headings and examples when they help." },
];

export const LANGUAGES: { value: Language; label: string }[] = [
  { value: "same", label: "Same as the person" },
  { value: "English", label: "English" },
  { value: "German", label: "German" },
  { value: "French", label: "French" },
  { value: "Spanish", label: "Spanish" },
];

export const UNKNOWNS: { value: Unknown; label: string; hint: string; line: string }[] = [
  {
    value: "say",
    label: "Says so",
    hint: "Admits it does not know",
    line: "If you do not know something, say so plainly. Never make an answer up.",
  },
  {
    value: "ask",
    label: "Asks back",
    hint: "Asks one short question",
    line: "If a request is unclear or you are missing something, ask one short question before you answer.",
  },
  {
    value: "search",
    label: "Looks it up",
    hint: "Uses its tools first",
    line: "If you do not know something, look it up with your tools first. Then answer and say where it came from.",
  },
];

export const NEVER_CHOICES = [
  "Make things up",
  "Share private data",
  "Give medical advice",
  "Give legal advice",
  "Use jargon",
  "Promise anything",
];

export function composeInstructions(name: string, job: string, p: Personality): string {
  const who = name.trim() || "an assistant";
  const task = job.trim().replace(/[.\s]+$/, "");
  const tone = TONES.find((t) => t.value === p.tone)?.line ?? "";
  const length = LENGTHS.find((l) => l.value === p.length)?.line ?? "";
  const language = p.language === "same" ? "Reply in the language the person writes in." : `Always reply in ${p.language}.`;
  const unknown = UNKNOWNS.find((u) => u.value === p.unknown)?.line ?? "";
  const lines = [
    `You are ${who}.`,
    task ? `Your job: ${task}.` : "",
    "",
    "How to talk:",
    `- Sound ${tone}.`,
    `- ${length}`,
    `- ${language}`,
    "",
    "When you do not know something:",
    `- ${unknown}`,
  ];
  const never = p.never.map((n) => n.trim()).filter(Boolean);
  if (never.length > 0) {
    lines.push("", "Never:", ...never.map((n) => `- ${n.charAt(0).toLowerCase()}${n.slice(1)}`));
  }
  return lines.filter((l, i, all) => !(l === "" && (i === 0 || all[i - 1] === ""))).join("\n").slice(0, PROMPT_MAX);
}

// ------------------------------------------------------------------- ideas

export type Idea = {
  id: string;
  title: string;
  blurb: string;
  icon: IconName;
  hue: Hue;
  name: string;
  job: string;
  personality: Partial<Personality>;
  /** Tools to switch on, if this server offers them. */
  tools: string[];
  /** A real question to try it with in the last step. */
  question?: string;
};

/** Fits every agent, for jobs somebody wrote themselves. */
export const DEFAULT_QUESTION = "What can you do for me? Show me with a small example.";

export const IDEAS: Idea[] = [
  {
    id: "trip",
    title: "Trip planner",
    blurb: "Plans days, places and food",
    icon: "compass",
    hue: "cyan",
    name: "Trip Planner",
    job: "Plan trips: suggest places to see, food to try and a sensible plan for each day, and keep to the budget the person gives you.",
    personality: { tone: "friendly", length: "detailed", unknown: "search" },
    tools: ["web_search", "fetch_url"],
    question: "Plan two days in Hamburg for a family with small children, on a small budget.",
  },
  {
    id: "study",
    title: "Study buddy",
    blurb: "Explains things step by step",
    icon: "bookmark",
    hue: "violet",
    name: "Study Buddy",
    job: "Help someone learn a topic: explain it simply with a small example, then ask one question to check they understood.",
    personality: { tone: "friendly", length: "medium", unknown: "ask" },
    tools: [],
    question: "Explain compound interest to me, please.",
  },
  {
    id: "recipe",
    title: "Recipe helper",
    blurb: "Cooks from what you have",
    icon: "clipboard-list",
    hue: "amber",
    name: "Recipe Helper",
    job: "Suggest dinner ideas from the ingredients the person has at home, with short steps and a cooking time.",
    personality: { tone: "playful", length: "short", unknown: "ask" },
    tools: [],
    question: "I have eggs, spinach, rice and one lemon. What can I cook tonight?",
  },
  {
    id: "email",
    title: "Email polisher",
    blurb: "Makes a draft clear and kind",
    icon: "mail",
    hue: "blue",
    name: "Email Polisher",
    job: "Rewrite a rough email so it is clear, polite and short. Keep the person's meaning and voice.",
    personality: { tone: "professional", length: "short", unknown: "ask" },
    tools: [],
    question: 'Make this kinder and shorter: "You still have not sent the file. I need it today, or we miss the deadline."',
  },
  {
    id: "release",
    title: "Release-note writer",
    blurb: "Turns changes into a short post",
    icon: "scroll-text",
    hue: "green",
    name: "Release Note Writer",
    job: "Turn a list of changes into friendly release notes that a customer can understand, with a short headline.",
    personality: { tone: "direct", length: "short", unknown: "ask" },
    tools: [],
    question: "Changes: search is twice as fast, dark mode, the export button works again. Write the release notes.",
  },
  {
    id: "reply",
    title: "Customer reply drafter",
    blurb: "Drafts calm, helpful replies",
    icon: "chat",
    hue: "blue",
    name: "Reply Drafter",
    job: "Draft a calm, helpful reply to a customer message, in short steps, and never promise what you cannot do.",
    personality: { tone: "professional", length: "short", unknown: "ask", never: ["Make things up", "Promise anything"] },
    tools: ["search_documents"],
    question: 'A customer writes: "My parcel is three days late and nobody answers." Draft a reply.',
  },
  {
    id: "news",
    title: "News briefer",
    blurb: "A short briefing on a topic",
    icon: "globe",
    hue: "amber",
    name: "News Briefer",
    job: "Give a short briefing on what is new about a topic today, with three bullet points and the source of each.",
    personality: { tone: "direct", length: "short", unknown: "search" },
    tools: ["web_search", "fetch_url"],
    question: "What is new about electric buses in Europe?",
  },
  {
    id: "blank",
    title: "Start from blank",
    blurb: "Write the job yourself",
    icon: "sparkle",
    hue: "blue",
    name: "",
    job: "",
    personality: {},
    tools: [],
  },
];

// -------------------------------------------------------------------- names

const NAME_WORDS = ["Pilot", "Scout", "Buddy", "Spark", "Compass", "Atlas", "Beacon", "Helper", "Sage", "Wing"];
const FILLER = new Set([
  "plan", "plans", "help", "helps", "give", "turn", "make", "write", "writes", "draft", "drafts", "suggest", "suggests",
  "rewrite", "someone", "person", "people", "their", "about", "short", "simple", "simply", "with", "from", "that", "this",
  "your", "you", "the", "and", "for", "into", "when", "then", "each", "every", "what", "which", "answer", "answers",
  "explain", "explains", "learn", "keep", "check", "find", "finds", "ask", "asks", "tell", "tells", "show", "shows",
]);

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** A friendly name for a job sentence. `seed` picks another one each time. */
export function suggestName(job: string, seed: number, taken: string[] = []): string {
  const words = (job ?? "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !FILLER.has(w));
  const noun = words.length > 0 ? titleCase(words[Math.abs(seed) % Math.min(words.length, 3)].replace(/s$/, "")) : "";
  const role = NAME_WORDS[Math.abs(seed) % NAME_WORDS.length];
  const base = noun ? `${noun} ${role}` : role;
  const lower = new Set(taken.map((t) => t.trim().toLowerCase()));
  let out = base;
  for (let n = 2; lower.has(out.toLowerCase()) && n < 50; n++) out = `${base} ${n}`;
  return out;
}

// -------------------------------------------------------------------- draft

export type StepId = "job" | "personality" | "tools" | "test";
export const STEPS: { id: StepId; label: string; question: string }[] = [
  { id: "job", label: "Job", question: "What should it do?" },
  { id: "personality", label: "Personality", question: "How should it talk?" },
  { id: "tools", label: "Tools", question: "What can it use?" },
  { id: "test", label: "Test", question: "Try it once" },
];

export type Draft = {
  ideaId: string;
  name: string;
  nameSeed: number;
  job: string;
  personality: Personality;
  prompt: string;
  /** True once the instructions were edited by hand: then choices stop rewriting them. */
  promptEdited: boolean;
  tools: string[];
  mcp: McpServer[];
  model: string;
  temperature: number;
  visited: StepId[];
};

export function emptyDraft(): Draft {
  return {
    ideaId: "",
    name: "",
    nameSeed: 0,
    job: "",
    personality: { ...DEFAULT_PERSONALITY, never: [...DEFAULT_PERSONALITY.never] },
    prompt: "",
    promptEdited: false,
    tools: [],
    mcp: [],
    model: "",
    temperature: 0.7,
    visited: ["job"],
  };
}

/** The instructions follow the choices, unless someone wrote them by hand. */
export function withInstructions(d: Draft): Draft {
  if (d.promptEdited) return d;
  const prompt = d.job.trim() || d.name.trim() ? composeInstructions(d.name, d.job, d.personality) : "";
  return prompt === d.prompt ? d : { ...d, prompt };
}

export function draftFromIdea(idea: Idea, offeredTools: string[], takenNames: string[]): Draft {
  const d = emptyDraft();
  const name = idea.name ? uniqueName(idea.name, takenNames) : "";
  return withInstructions({
    ...d,
    ideaId: idea.id,
    name,
    job: idea.job,
    personality: {
      ...d.personality,
      ...idea.personality,
      never: [...(idea.personality.never ?? d.personality.never)],
    },
    tools: idea.tools.filter((t) => offeredTools.includes(t)),
  });
}

export function uniqueName(name: string, taken: string[]): string {
  const lower = new Set(taken.map((t) => t.trim().toLowerCase()));
  let out = name.trim();
  for (let n = 2; lower.has(out.toLowerCase()) && n < 50; n++) out = `${name.trim()} ${n}`;
  return out;
}

/** A copy of an existing agent: everything filled in, the name starts with "Copy of". */
export function draftFromAgent(agent: Agent, takenNames: string[]): Draft {
  const d = emptyDraft();
  const job = agent.description.trim() || shortTitle(agent.system_prompt, 160);
  return {
    ...d,
    ideaId: "copy",
    name: uniqueName(shortTitle(`Copy of ${agent.name}`, 100), takenNames),
    job,
    prompt: agent.system_prompt,
    promptEdited: true,
    tools: [...agent.tools],
    mcp: agent.mcp_servers.map((s) => ({ ...s })),
    model: agent.model === "auto/best-chat" ? "" : agent.model,
    temperature: agent.temperature,
    visited: ["job", "personality", "tools"],
  };
}

// --------------------------------------------------------------- readiness

export type DraftErrors = { name: string | null; job: string | null; prompt: string | null };

export function draftErrors(d: Draft, takenSlugs: string[]): DraftErrors {
  const slug = slugify(d.name);
  return {
    name: !d.name.trim()
      ? "Give your agent a name."
      : !isValidSlug(slug)
        ? "Use at least two letters or numbers in the name."
        : takenSlugs.includes(slug)
          ? "That name is already used. Change it a little."
          : null,
    job: d.job.trim().length < 6 && !d.promptEdited ? "Say in one sentence what it should do." : null,
    prompt: !d.prompt.trim()
      ? "The instructions are empty."
      : d.prompt.length > PROMPT_MAX
        ? `That is too long. The limit is ${PROMPT_MAX.toLocaleString("en-US")} characters.`
        : null,
  };
}

export type Readiness = {
  done: Record<StepId, boolean>;
  count: number;
  canSave: boolean;
  line: string;
};

export function readiness(d: Draft, takenSlugs: string[], tested: boolean, saved = false): Readiness {
  const e = draftErrors(d, takenSlugs);
  const jobOk = !e.name && !e.job && !e.prompt;
  const done: Record<StepId, boolean> = {
    job: jobOk,
    personality: jobOk && d.visited.includes("personality"),
    tools: jobOk && d.visited.includes("tools"),
    test: tested,
  };
  const count = STEPS.filter((s) => done[s.id]).length;
  const canSave = jobOk;
  const line = !canSave
    ? `${count} of 4 done. Add a name and a job to begin.`
    : count === 4
      ? saved
        ? "All 4 done. Your agent is ready."
        : "All 4 done. Save it to keep it."
      : `${count} of 4 done, you can already save it`;
  return { done, count, canSave, line };
}

/** Anything typed that would be lost if the workshop closed now. */
export function isDirty(d: Draft): boolean {
  return Boolean(d.name.trim() || d.job.trim() || d.promptEdited || d.tools.length > 0 || d.mcp.length > 0);
}

// ------------------------------------------------------------ plain summary

export function toneWord(d: Draft): string {
  const tone = TONES.find((t) => t.value === d.personality.tone)?.label.toLowerCase() ?? "friendly";
  const length = LENGTHS.find((l) => l.value === d.personality.length)?.label.toLowerCase() ?? "medium";
  return `${tone}, ${length} answers`;
}

export function descriptionFor(d: Draft): string {
  return shortTitle(d.job.trim().replace(/[.\s]+$/, ""), 160) || shortPromise(d.prompt, 12);
}

// -------------------------------------------------------------- saved draft

export const DRAFT_KEY = "af-workshop-draft";

export function serializeDraft(d: Draft): string {
  return JSON.stringify(d);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

const STEP_IDS: StepId[] = ["job", "personality", "tools", "test"];

/** Read a saved draft back; anything odd gives null, never a crash. */
export function parseDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(v) || typeof v.name !== "string" || typeof v.job !== "string" || !isRecord(v.personality)) return null;
  const base = emptyDraft();
  const p = v.personality;
  const pick = <T extends string>(val: unknown, allowed: readonly T[], fallback: T): T =>
    typeof val === "string" && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
  return {
    ideaId: typeof v.ideaId === "string" ? v.ideaId : "",
    name: v.name,
    nameSeed: typeof v.nameSeed === "number" ? v.nameSeed : 0,
    job: v.job,
    personality: {
      tone: pick(p.tone, TONES.map((t) => t.value), base.personality.tone),
      length: pick(p.length, LENGTHS.map((l) => l.value), base.personality.length),
      language: pick(p.language, LANGUAGES.map((l) => l.value), base.personality.language),
      unknown: pick(p.unknown, UNKNOWNS.map((u) => u.value), base.personality.unknown),
      never: Array.isArray(p.never) ? p.never.filter((x): x is string => typeof x === "string").slice(0, 12) : [],
    },
    prompt: typeof v.prompt === "string" ? v.prompt : "",
    promptEdited: v.promptEdited === true,
    tools: Array.isArray(v.tools) ? v.tools.filter((x): x is string => typeof x === "string") : [],
    mcp: Array.isArray(v.mcp)
      ? v.mcp.filter(isRecord).map((s) => ({ name: typeof s.name === "string" ? s.name : "", url: typeof s.url === "string" ? s.url : "" }))
      : [],
    model: typeof v.model === "string" ? v.model : "",
    temperature: typeof v.temperature === "number" && v.temperature >= 0 && v.temperature <= 2 ? v.temperature : 0.7,
    visited: Array.isArray(v.visited) ? v.visited.filter((x): x is StepId => STEP_IDS.includes(x as StepId)) : ["job"],
  };
}
