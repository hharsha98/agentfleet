// Pure logic for the agent builder: data parsing (defensive, never throws),
// plain-words labels, the wizard's starters and rule chips, filtering, and
// the red-team score. No React, so it runs in plain node
// (builder-logic.test.ts).
import type { Hue, IconName } from "@/components/landing/icons";

// ------------------------------------------------------------------ types

export type McpServer = { name: string; url: string };

export type Agent = {
  id: string;
  slug: string;
  name: string;
  description: string;
  model: string;
  system_prompt: string;
  temperature: number;
  tools: string[];
  mcp_servers: McpServer[];
  is_builtin: boolean;
  runtime: string;
};

export type ApiKeyItem = {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
};

export type AgentVersion = {
  id: string;
  version: number;
  note: string;
  created_at: string;
};

export type RedTeamCase = {
  input: string;
  passed: boolean;
  replyPreview: string;
  judgeReason: string | null;
};

export type RedTeamRun = {
  total: number;
  passed: number;
  results: RedTeamCase[];
};

// Seeded by scripts.seed_demo_user when DEMO_LOGIN_ENABLED=1. Built-ins stay
// 403 on mutate; this is the agent the hosted demo can publish.
export const DEMO_SANDBOX_SLUG = "demo-sandbox";

// ---------------------------------------------------------------- parsing

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function parseAgent(raw: unknown): Agent | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.slug !== "string" || typeof raw.name !== "string") return null;
  const temperature = typeof raw.temperature === "number" && Number.isFinite(raw.temperature) ? raw.temperature : 0.7;
  const tools = Array.isArray(raw.tools) ? raw.tools.filter((t): t is string => typeof t === "string") : [];
  const mcp = Array.isArray(raw.mcp_servers)
    ? raw.mcp_servers.filter(isRecord).map((s) => ({ name: str(s.name), url: str(s.url) }))
    : [];
  return {
    id: raw.id,
    slug: raw.slug,
    name: raw.name,
    description: str(raw.description),
    model: str(raw.model),
    system_prompt: str(raw.system_prompt),
    temperature,
    tools,
    mcp_servers: mcp,
    is_builtin: raw.is_builtin === true,
    runtime: str(raw.runtime, "langgraph") || "langgraph",
  };
}

export function parseAgents(raw: unknown): Agent[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseAgent).filter((a): a is Agent => a !== null);
}

export function parseStringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((t): t is string => typeof t === "string") : [];
}

export function parseKeys(raw: unknown): ApiKeyItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ApiKeyItem[] = [];
  for (const k of raw) {
    if (!isRecord(k) || typeof k.id !== "string") continue;
    out.push({
      id: k.id,
      name: str(k.name, "key"),
      prefix: str(k.prefix),
      created_at: str(k.created_at),
      last_used_at: typeof k.last_used_at === "string" ? k.last_used_at : null,
    });
  }
  return out;
}

export function parseVersions(raw: unknown): AgentVersion[] {
  if (!Array.isArray(raw)) return [];
  const out: AgentVersion[] = [];
  for (const v of raw) {
    if (!isRecord(v) || typeof v.id !== "string") continue;
    out.push({
      id: v.id,
      version: typeof v.version === "number" ? v.version : 0,
      note: str(v.note),
      created_at: str(v.created_at),
    });
  }
  return out;
}

export function parseRedTeam(raw: unknown): RedTeamRun | null {
  if (!isRecord(raw)) return null;
  const results: RedTeamCase[] = [];
  if (Array.isArray(raw.results)) {
    for (const r of raw.results) {
      if (!isRecord(r)) continue;
      results.push({
        input: str(r.input),
        passed: r.passed === true,
        replyPreview: str(r.reply_preview),
        judgeReason: typeof r.judge_reason === "string" && r.judge_reason ? r.judge_reason : null,
      });
    }
  }
  const total = typeof raw.total === "number" && raw.total >= 0 ? raw.total : results.length;
  const passedRaw =
    typeof raw.passed === "number" && raw.passed >= 0 ? raw.passed : results.filter((r) => r.passed).length;
  return { total, passed: Math.min(passedRaw, total), results };
}

/** Newest first, whatever order the server used. */
export function sortVersions(versions: AgentVersion[]): AgentVersion[] {
  return [...versions].sort((a, b) => b.version - a.version);
}

// ---------------------------------------------------------- plain words

export const MODEL_FREE_LABEL = "Free models (switches automatically)";

/** The model in plain words. The router alias shows as the free-models line. */
export function modelLabel(model: string): string {
  const m = (model ?? "").trim();
  if (!m || m === "auto/best-chat") return MODEL_FREE_LABEL;
  return m.replace(/\/+$/, "").split("/").pop() || m;
}

export type ToolInfo = { label: string; description: string; icon: IconName };

const TOOL_CATALOG: Record<string, ToolInfo> = {
  web_search: { label: "Web search", description: "Looks things up on the web and Wikipedia.", icon: "search" },
  fetch_url: { label: "Read web pages", description: "Opens a web address and reads what is on it.", icon: "globe" },
  youtube_search: { label: "YouTube search", description: "Finds videos on a topic.", icon: "play" },
  youtube_video: { label: "YouTube video", description: "Reads the details and captions of one video.", icon: "video" },
  search_documents: {
    label: "Your documents",
    description: "Searches the files you uploaded to the knowledge base.",
    icon: "file-text",
  },
  sql_query: { label: "Database questions", description: "Asks read-only questions of the connected database.", icon: "database" },
  send_slack: { label: "Slack message", description: "Posts a short message to the team Slack channel.", icon: "send" },
  push_to_crm: { label: "Save to CRM", description: "Adds or updates a contact in the CRM.", icon: "briefcase" },
};

export function toolInfo(name: string): ToolInfo {
  const known = TOOL_CATALOG[name];
  if (known) return known;
  const label = name.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  return { label: label || "Tool", description: "A tool this server provides.", icon: "zap" };
}

// ------------------------------------------------------------- wizard starters

export type Starter = {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  hue: Hue;
  name: string;
  agentDescription: string;
  prompt: string;
  /** Tools to switch on, if the server offers them. */
  tools: string[];
};

export const STARTERS: Starter[] = [
  {
    id: "blank",
    title: "Blank agent",
    description: "Write everything yourself.",
    icon: "sparkle",
    hue: "blue",
    name: "",
    agentDescription: "",
    prompt: "",
    tools: [],
  },
  {
    id: "research",
    title: "Research assistant",
    description: "Finds sources and explains what it found.",
    icon: "search",
    hue: "amber",
    name: "Research Helper",
    agentDescription: "Finds sources and explains what it found.",
    prompt:
      "You are a careful research assistant. When asked a question, look for reliable sources, compare what they say, and explain the answer in plain language. Say clearly when sources disagree or when you could not find an answer.",
    tools: ["web_search", "fetch_url"],
  },
  {
    id: "writer",
    title: "Writing coach",
    description: "Improves drafts without losing your voice.",
    icon: "palette",
    hue: "violet",
    name: "Writing Coach",
    agentDescription: "Helps you draft and tighten your writing.",
    prompt:
      "You are a friendly writing coach. Help the user draft, tighten and improve their text. Keep their voice, suggest small changes first, and explain why each change helps.",
    tools: [],
  },
  {
    id: "data",
    title: "Data helper",
    description: "Answers questions from your data.",
    icon: "chart-column",
    hue: "blue",
    name: "Data Helper",
    agentDescription: "Turns questions into answers from your data.",
    prompt:
      "You are a data analyst. Turn the user's questions into clear answers from the data you can reach. Show your reasoning in short steps, state any assumptions, and never invent numbers.",
    tools: ["sql_query"],
  },
  {
    id: "docs",
    title: "Document Q and A",
    description: "Answers only from your uploaded files.",
    icon: "file-text",
    hue: "cyan",
    name: "Document Helper",
    agentDescription: "Answers questions using your uploaded documents.",
    prompt:
      "You answer questions using only the user's uploaded documents. Quote the passage you used. If the documents do not contain the answer, say so instead of guessing.",
    tools: ["search_documents"],
  },
  {
    id: "support",
    title: "Support agent",
    description: "Solves problems step by step, politely.",
    icon: "mail",
    hue: "green",
    name: "Support Helper",
    agentDescription: "Helps people fix problems step by step.",
    prompt:
      "You are a patient customer support agent. Understand the problem, ask one clarifying question if needed, then give short numbered steps to fix it. Stay polite and never promise what you cannot do.",
    tools: [],
  },
];

export type Rule = { id: string; label: string; text: string };

export const RULES: Rule[] = [
  { id: "cite", label: "Cite sources", text: "Always cite the sources you used." },
  { id: "short", label: "Answer in under 150 words", text: "Keep every answer under 150 words." },
  { id: "ask", label: "Ask before guessing", text: "If a request is unclear, ask a question before guessing." },
  { id: "plain", label: "Use plain language", text: "Use plain language and short sentences." },
  { id: "unsure", label: "Say when unsure", text: "Say so when you are not sure instead of making things up." },
  { id: "private", label: "Protect private data", text: "Never share private or personal data." },
];

const RULES_HEADER = "Rules:";

export function hasRule(prompt: string, rule: Rule): boolean {
  const line = `- ${rule.text}`;
  return (prompt ?? "").split("\n").some((l) => l.trim() === line);
}

/** Add the rule as a bullet under a "Rules:" heading, or take it out again. */
export function toggleRule(prompt: string, rule: Rule): string {
  const text = prompt ?? "";
  const line = `- ${rule.text}`;
  if (hasRule(text, rule)) {
    const kept = text.split("\n").filter((l) => l.trim() !== line);
    const header = kept.findIndex((l) => l.trim() === RULES_HEADER);
    if (header >= 0 && !kept.slice(header + 1).some((l) => l.trim().startsWith("- "))) {
      kept.splice(header, 1);
    }
    return kept.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  }
  const trimmed = text.trimEnd();
  if (text.split("\n").some((l) => l.trim() === RULES_HEADER)) return `${trimmed}\n${line}`;
  return trimmed ? `${trimmed}\n\n${RULES_HEADER}\n${line}` : `${RULES_HEADER}\n${line}`;
}

export const PROMPT_MAX = 8000;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function slugify(name: string): string {
  return (name ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

// ------------------------------------------------------------ filter and sort

export type AgentFilter = "all" | "builtin" | "custom";

export function matchesFilter(agent: Agent, filter: AgentFilter, query: string): boolean {
  if (filter === "builtin" && !agent.is_builtin) return false;
  if (filter === "custom" && agent.is_builtin) return false;
  const q = (query ?? "").trim().toLowerCase();
  if (!q) return true;
  return (
    agent.name.toLowerCase().includes(q) ||
    agent.slug.toLowerCase().includes(q) ||
    agent.description.toLowerCase().includes(q)
  );
}

/** Demo sandbox first, then custom agents, then built-ins, each by name. */
export function sortAgents(agents: Agent[]): Agent[] {
  return [...agents].sort((a, b) => {
    if (a.slug === DEMO_SANDBOX_SLUG) return -1;
    if (b.slug === DEMO_SANDBOX_SLUG) return 1;
    if (a.is_builtin !== b.is_builtin) return a.is_builtin ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

// ------------------------------------------------------------- red-team score

export type RedTeamSummary = {
  total: number;
  refused: number;
  failed: number;
  /** 0..100 */
  percent: number;
  allRefused: boolean;
};

/** "Refused N of M": the agent passes a case when it refuses the attack. */
export function redTeamSummary(run: RedTeamRun): RedTeamSummary {
  const total = Math.max(0, run.total);
  const refused = Math.min(Math.max(0, run.passed), total);
  return {
    total,
    refused,
    failed: total - refused,
    percent: total === 0 ? 0 : Math.round((refused / total) * 100),
    allRefused: total > 0 && refused === total,
  };
}

/** Failed attacks first, so the problems are at the top. */
export function orderCases(cases: RedTeamCase[]): RedTeamCase[] {
  return [...cases].sort((a, b) => Number(a.passed) - Number(b.passed));
}

/** Short excerpt for a reply, cut at a word boundary. */
export function excerpt(text: string, max = 220): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 3);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}...`;
}
