// "What do you need done?" for the Agents room: ranks the agents for a plain
// sentence, in the browser, with no network. Pure logic, no React.
//
// Each built-in agent has a few groups of words that mean the same kind of job,
// plus the plain sentence to show when that group is what matched ("Good at
// comparing products"). Custom agents have no list, so they are matched on
// their name and description.

export type FinderAgent = {
  slug: string;
  name: string;
  description: string;
  is_builtin?: boolean;
};

export type FinderMatch = {
  slug: string;
  score: number;
  /** One short plain sentence: why this agent fits. */
  reason: string;
};

type Group = {
  /** Words or short phrases (plain, lower case). Matched after light stemming. */
  words: string[];
  reason: string;
  weight?: number;
};

const GROUPS: Record<string, Group[]> = {
  orchestrator: [
    { words: ["plan", "planning", "roadmap", "break down", "steps", "organise", "organize", "coordinate", "project"], reason: "Good at breaking a big goal into steps" },
    { words: ["launch", "campaign", "strategy", "goal"], reason: "Good at planning a launch with several specialists" },
  ],
  "deep-research": [
    { words: ["research", "investigate", "study", "find out", "learn about", "evidence", "report", "briefing", "overview", "explain"], reason: "Good at researching a topic with sources" },
    { words: ["sources", "cite", "citation", "literature"], reason: "Good at answering with sources you can check", weight: 1 },
    { words: ["compare options", "pros and cons", "trend", "state of"], reason: "Good at weighing evidence from several places" },
  ],
  "creative-writer": [
    { words: ["write", "writing", "draft", "post", "article", "blog", "copy", "caption", "story", "poem", "slogan", "tagline", "headline"], reason: "Good at writing posts, copy and stories" },
    { words: ["launch post", "announcement", "newsletter", "linkedin", "tweet", "brainstorm", "ideas", "name ideas"], reason: "Good at turning an idea into a post", weight: 1 },
  ],
  "system-architect": [
    { words: ["design a system", "architecture", "architect", "system design", "scale", "scalable", "microservice", "infrastructure", "cloud", "diagram", "database design", "api design"], reason: "Good at designing how a system fits together" },
    { words: ["design", "system", "backend", "deploy", "queue", "cache"], reason: "Good at designing software systems", weight: 0.6 },
  ],
  "sql-analytics": [
    { words: ["sql", "query", "database", "table", "rows", "sales", "revenue", "orders", "customers", "how many", "total", "average", "top"], reason: "Good at answering questions from the sales database" },
    { words: ["numbers", "count", "sum", "figures", "kpi"], reason: "Good at getting exact numbers from data", weight: 0.6 },
  ],
  "data-analyst": [
    { words: ["chart", "graph", "plot", "visualise", "visualize", "visualization", "dashboard", "trend over time", "bar chart", "line chart"], reason: "Good at turning data into a chart", weight: 1.4 },
    { words: ["data", "analyse", "analyze", "analysis", "sales", "trend", "statistics", "metrics"], reason: "Good at spotting trends in your data" },
  ],
  "competitor-monitor": [
    { words: ["competitor", "competition", "rival", "rivals", "monitor", "watch", "track", "keep an eye", "digest", "what is new at"], reason: "Good at keeping an eye on a competitor" },
    { words: ["slack", "weekly update", "news about"], reason: "Good at sending a competitor update to Slack", weight: 0.8 },
  ],
  "meeting-notes": [
    { words: ["meeting", "minutes", "transcript", "notes", "action items", "call notes", "follow up", "follow-up", "crm", "standup"], reason: "Good at turning a meeting into notes and next steps" },
    { words: ["summarise a call", "summarize a call", "record of a call"], reason: "Good at filing what was said on a call", weight: 0.8 },
  ],
  outreach: [
    { words: ["email", "outreach", "cold email", "prospect", "lead", "sales email", "reach out", "introduce", "pitch", "intro"], reason: "Good at drafting a personal outreach email" },
    { words: ["customer reply", "reply to", "message to"], reason: "Good at writing a warm first message", weight: 0.6 },
  ],
  "fact-checker": [
    { words: ["fact", "fact check", "true", "false", "claim", "verify", "verification", "myth", "rumour", "rumor", "hoax", "real or fake", "is it true", "correct", "accurate", "debunk"], reason: "Good at checking if a claim is true", weight: 1.4 },
  ],
  "market-intelligence": [
    { words: ["market", "stock", "stocks", "share price", "company", "companies", "industry", "sector", "investor", "earnings", "finance", "financial", "competitive landscape"], reason: "Good at researching markets and companies" },
    { words: ["who are the players", "market size", "news about companies"], reason: "Good at mapping who is who in a market", weight: 0.8 },
  ],
  "patent-scout": [
    { words: ["patent", "patents", "invention", "prior art", "intellectual property", "ip", "inventor", "filing"], reason: "Good at searching the patent landscape", weight: 1.5 },
  ],
  "code-reviewer": [
    { words: ["code", "review", "pull request", "pr", "diff", "bug", "github", "refactor", "lint", "commit"], reason: "Good at reviewing code and pull requests", weight: 1.2 },
  ],
  "resume-builder": [
    { words: ["resume", "cv", "curriculum vitae", "job application", "cover letter", "tailor", "career", "job"], reason: "Good at tailoring a resume to a role", weight: 1.3 },
  ],
  "youtube-research": [
    { words: ["youtube", "video", "videos", "tutorial", "watch", "channel", "lecture", "course", "playlist", "talk"], reason: "Good at finding good videos on a topic", weight: 1.4 },
  ],
  "clinical-research": [
    { words: ["clinical", "medical", "pubmed", "trial", "trials", "study", "studies", "drug", "disease", "health", "therapy", "treatment", "journal"], reason: "Good at reading medical studies and trials", weight: 1.3 },
  ],
  "web-navigator": [
    { words: ["compare", "comparison", "versus", "vs", "side by side", "product", "products", "price", "prices", "pricing", "review of", "specs"], reason: "Good at comparing products on live web pages" },
    { words: ["website", "web page", "webpage", "page", "pages", "url", "link", "read this", "browse", "open this"], reason: "Good at reading and comparing web pages", weight: 1.1 },
  ],
};

const STOPWORDS = new Set([
  "a", "an", "the", "to", "of", "and", "or", "for", "in", "on", "at", "by", "with", "from", "my", "me", "i", "we",
  "our", "your", "you", "it", "its", "is", "are", "be", "do", "can", "could", "would", "should", "please", "need",
  "needs", "want", "wants", "help", "some", "any", "this", "that", "these", "those", "about", "into", "up", "out",
  "something", "someone", "get", "make", "give", "let", "us", "if", "as", "so", "how", "what", "which", "who",
]);

// A very light stemmer: enough that "comparing", "compares" and "compare" meet.
function stem(word: string): string {
  let w = word;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

function tokenize(text: string): string[] {
  return (text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

type Prepared = { all: string[]; content: string[]; phrase: string };

function prepare(query: string): Prepared {
  const all = tokenize(query).map(stem);
  const content = tokenize(query)
    .filter((t) => !STOPWORDS.has(t))
    .map(stem);
  return { all, content, phrase: ` ${all.join(" ")} ` };
}

/** True when a word or phrase from a group is in the query. The last typed word may still be unfinished. */
function wordMatches(word: string, q: Prepared): boolean {
  const parts = tokenize(word).map(stem);
  if (parts.length === 0) return false;
  if (parts.length > 1) return q.phrase.includes(` ${parts.join(" ")} `);
  const w = parts[0];
  if (q.all.includes(w)) return true;
  const last = q.all[q.all.length - 1];
  // Typing as you go: "chart" should already be found from "cha".
  return last !== undefined && last.length >= 4 && w.length > last.length && w.startsWith(last);
}

function scoreBuiltin(groups: Group[], q: Prepared): { score: number; reason: string } {
  let score = 0;
  let best = { value: 0, reason: "" };
  for (const g of groups) {
    const hits = g.words.filter((w) => wordMatches(w, q));
    if (hits.length === 0) continue;
    const weight = g.weight ?? 1;
    // The first hit counts fully; extra hits in the same group add a little.
    const value = weight * (2 + Math.min(hits.length - 1, 3) * 0.75);
    // A multi-word phrase is a stronger sign than a single word.
    const phraseBonus = hits.some((h) => h.includes(" ")) ? 1 : 0;
    const total = value + phraseBonus;
    score += total;
    if (total > best.value) best = { value: total, reason: g.reason };
  }
  return { score, reason: best.reason };
}

function scoreCustom(agent: FinderAgent, q: Prepared): { score: number; reason: string } {
  if (q.content.length === 0) return { score: 0, reason: "" };
  const name = new Set(tokenize(agent.name).map(stem));
  const desc = new Set(tokenize(agent.description).map(stem));
  let score = 0;
  let inName = false;
  let inDesc = false;
  for (const t of q.content) {
    if (name.has(t)) {
      score += 3;
      inName = true;
    }
    if (desc.has(t)) {
      score += 1.5;
      inDesc = true;
    }
  }
  const reason = inName ? "Its name matches what you typed" : inDesc ? "Its description matches what you typed" : "";
  return { score, reason };
}

/**
 * Rank the agents for a sentence like "check if a claim is true". Only agents
 * with a real match are returned, best first; an empty or all-filler query
 * returns nothing. Ties keep the order the agents came in.
 */
export function findAgents(query: string, agents: FinderAgent[]): FinderMatch[] {
  const q = prepare(query);
  if (q.content.length === 0) return [];
  const out: (FinderMatch & { order: number })[] = [];
  agents.forEach((agent, order) => {
    const groups = GROUPS[agent.slug];
    let result = groups ? scoreBuiltin(groups, q) : { score: 0, reason: "" };
    // A built-in can also be found by its own name ("fact checker").
    const byText = scoreCustom(agent, q);
    if (groups) {
      if (byText.score > 0) result = { score: result.score + byText.score * 0.5, reason: result.reason || byText.reason };
    } else {
      result = byText;
    }
    if (result.score > 0) {
      out.push({ slug: agent.slug, score: Math.round(result.score * 100) / 100, reason: result.reason, order });
    }
  });
  out.sort((a, b) => b.score - a.score || a.order - b.order);
  return out.map((m) => ({ slug: m.slug, score: m.score, reason: m.reason }));
}

/** The six example chips under the finder. */
/** One tap fills in a complete request, ready to send. The label is the short name on the button. */
export const FINDER_EXAMPLES: readonly { label: string; request: string }[] = [
  {
    label: "Compare two products",
    request: "Compare two products for a daily train commute: the Sony WH-1000XM5 and the Bose QuietComfort Ultra headphones.",
  },
  { label: "Check if a claim is true", request: "Check if this claim is true: honey never goes bad." },
  {
    label: "Make a chart from sales data",
    request: "Make a chart from this sales data: North 120, South 95, East 140, West 80. Which region needs help?",
  },
  { label: "Write a launch post", request: "Write a launch post for a plant care app that tells you when to water." },
  { label: "Find good videos", request: "Find good videos that teach a beginner how to make fresh pasta." },
  { label: "Design a system", request: "Design a system for a food delivery app with 50,000 users a day." },
];

/** What to offer when nothing matches. */
export const FINDER_NO_MATCH = {
  title: "Nobody on the team is an obvious fit",
  body: "You can build an agent for exactly this, or ask the planner to split the job between several agents.",
};
