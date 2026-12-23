// Plain words about each agent for the step picker and the step panel: what
// the agent gives you (its "promise") and three things you might ask of it.
// Custom agents have no entry, so their own description is used.
import { agentDisplayName } from "./format";

export type PickerAgent = {
  id: string;
  slug: string;
  name: string;
  description: string;
  is_builtin?: boolean;
};

const PROMISES: Record<string, string> = {
  orchestrator: "Plans a big goal and splits it into steps.",
  "deep-research": "Looks things up on the live web and cites its sources.",
  "creative-writer": "Writes posts, copy and short stories in a clear voice.",
  "system-architect": "Designs how a piece of software fits together.",
  "sql-analytics": "Answers questions from the sales database with real numbers.",
  "competitor-monitor": "Keeps an eye on a competitor and sends you updates.",
  "meeting-notes": "Turns a meeting into notes and next steps.",
  outreach: "Drafts a warm, personal first email.",
  "fact-checker": "Checks whether a claim is true, and shows its sources.",
  "data-analyst": "Turns data into trends and charts.",
  "market-intelligence": "Researches markets, companies and who is who.",
  "patent-scout": "Searches patents to see what already exists.",
  "code-reviewer": "Reads code and points out bugs and risks.",
  "resume-builder": "Tailors a CV to a specific job.",
  "youtube-research": "Finds videos on a topic and sums them up.",
  "clinical-research": "Looks up medical studies and what they found.",
  "web-navigator": "Opens web pages and reads them for you.",
};

const SUGGESTIONS: Record<string, [string, string, string]> = {
  orchestrator: [
    "Break this goal into clear steps and say who should do each one: [your goal]",
    "Turn the results so far into a short plan with next actions.",
    "Combine everything from the earlier steps into one clear summary.",
  ],
  "deep-research": [
    "Research [your topic] and list the key facts. Give a source link for every fact.",
    "Compare the main options for [your question] and say which looks best, and why.",
    "Find the latest news on [your topic] from the past month.",
  ],
  "creative-writer": [
    "Write a 200-word post about the results from the earlier steps. Plain prose, no bullet points.",
    "Turn the findings so far into a short, friendly email.",
    "Write three headline options for what the earlier steps found.",
  ],
  "system-architect": [
    "Design the simplest system that does [your goal]. Explain the trade-offs.",
    "Draw the main parts and how they talk to each other, as a short list.",
    "Review the design from the earlier step and name its biggest risk.",
  ],
  "sql-analytics": [
    "Find total revenue by region for the last 90 days. Show the query and the real numbers.",
    "List the five best-selling products with their revenue.",
    "Count customers by plan and region.",
  ],
  "competitor-monitor": [
    "Find what [competitor] announced in the last month. Give a link for each item.",
    "Write a five-line digest of the results from the earlier steps.",
    "Check [competitor]'s pricing page and say what changed.",
  ],
  "meeting-notes": [
    "Turn these notes into a short summary, decisions, and action items with owners: [paste notes]",
    "List every open question from the meeting.",
    "Write a follow-up message to the people who attended.",
  ],
  outreach: [
    "Write a short first email to [person] about [reason]. Warm, no hype.",
    "Write a polite follow-up to the email from the earlier step.",
    "Give me three different opening lines for an email to [person].",
  ],
  "fact-checker": [
    "Check this claim and say true, false or unclear. Cite every source: [your claim]",
    "Check every number in the earlier step's result against a source.",
    "List the claims in the earlier step that you could not confirm.",
  ],
  "data-analyst": [
    "Find the main trend in the earlier step's numbers and show it as a chart.",
    "Compare the two groups in the data and say what stands out.",
    "Spot anything unusual in the data and explain it in plain words.",
  ],
  "market-intelligence": [
    "Map the main players in [your market] and what each one is known for.",
    "Find recent funding, pricing and product news for [company].",
    "Say where [your market] is heading over the next year, with sources.",
  ],
  "patent-scout": [
    "Search patents about [your idea] and list the closest ones with links.",
    "Find patents filed by [company] in the last three years.",
    "Say in plain words whether [your idea] looks already covered.",
  ],
  "code-reviewer": [
    "Review this code for bugs and risky spots: [paste code]",
    "Review the pull request at [link] and list what to fix first.",
    "Check the code from the earlier step for security problems.",
  ],
  "resume-builder": [
    "Rewrite my CV bullets for this job: [paste job ad and CV]",
    "List the skills in the job ad that my CV does not show yet.",
    "Write a short cover letter from the results of the earlier steps.",
  ],
  "youtube-research": [
    "Find the best videos about [your topic] and sum up each one in two lines.",
    "List what the videos agree on and where they disagree.",
    "Pull the key points from this video: [link]",
  ],
  "clinical-research": [
    "Find recent studies on [your question] and say what they found.",
    "Explain the results of the earlier step in plain language for a patient.",
    "List the limits of the studies found so far.",
  ],
  "web-navigator": [
    "Open [web address] and tell me what it says about [your question].",
    "Visit the pages named in the earlier step and pull out the key facts.",
    "Find the contact or pricing page of [company] and sum it up.",
  ],
};

const GENERIC: [string, string, string] = [
  "Do this for [your topic] and explain what you found.",
  "Use the results from the earlier steps and give a short summary.",
  "List the three most important points, one line each.",
];

/** Cuts a description to its first sentence, short enough for a tile. */
export function firstSentence(text: string, max = 90): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "";
  const m = t.match(/^.+?[.!?](?=\s|$)/);
  const sentence = m ? m[0] : t;
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 30)).trimEnd()}…`;
}

export function agentPromise(agent: { slug: string; description?: string }): string {
  return PROMISES[agent.slug] ?? (firstSentence(agent.description ?? "") || "One of your own agents.");
}

export function suggestionsFor(slug: string): string[] {
  return [...(SUGGESTIONS[slug] ?? GENERIC)];
}

/** The name shown for an agent: the API's name when known, else made from the slug. */
export function agentName(slug: string, agents: readonly { slug: string; name: string }[]): string {
  return agents.find((a) => a.slug === slug)?.name || agentDisplayName(slug);
}

export type PickerGroup = "all" | "ready" | "yours";

/** The most useful agents, first when nothing is typed. */
const FIRST_PICKS = ["deep-research", "web-navigator", "data-analyst", "creative-writer", "fact-checker"];

/** The agent that usually comes next after each one. */
const USUALLY_NEXT: Record<string, string> = {
  "deep-research": "fact-checker",
  "web-navigator": "deep-research",
  "market-intelligence": "creative-writer",
  "competitor-monitor": "creative-writer",
  "patent-scout": "creative-writer",
  "clinical-research": "fact-checker",
  "youtube-research": "creative-writer",
  "fact-checker": "creative-writer",
  "data-analyst": "creative-writer",
  "sql-analytics": "data-analyst",
  "meeting-notes": "outreach",
  orchestrator: "deep-research",
  "system-architect": "code-reviewer",
  "code-reviewer": "creative-writer",
};

/** The slug to suggest after a step with this agent, or null when there is no good guess. */
export function usuallyNext(slug: string | undefined): string | null {
  return (slug && USUALLY_NEXT[slug]) || null;
}

/**
 * The order of the picker when nothing is typed: the suggested next agent,
 * then the most useful ones, then everything else as it came.
 */
export function orderForPicker<T extends { slug: string }>(agents: readonly T[], afterSlug?: string): T[] {
  const next = usuallyNext(afterSlug);
  const rank = (slug: string) => {
    if (slug === next) return -1;
    const i = FIRST_PICKS.indexOf(slug);
    return i === -1 ? FIRST_PICKS.length : i;
  };
  return agents
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a.slug) - rank(y.a.slug) || x.i - y.i)
    .map((x) => x.a);
}

/** Filters the picker: free text over name, slug and promise, plus a group filter. */
export function filterPicker(agents: readonly PickerAgent[], query: string, group: PickerGroup): PickerAgent[] {
  const q = query.trim().toLowerCase();
  return agents.filter((a) => {
    if (group === "ready" && !a.is_builtin) return false;
    if (group === "yours" && a.is_builtin) return false;
    if (!q) return true;
    const hay = `${a.name} ${a.slug.replace(/-/g, " ")} ${agentPromise(a)} ${a.description}`.toLowerCase();
    return q.split(/\s+/).every((word) => hay.includes(word));
  });
}
