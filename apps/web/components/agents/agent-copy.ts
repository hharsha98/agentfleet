// Plain-words copy for the Agents room: a six-word promise, two sentences and
// three "good at" points for each built-in agent, plus the words for tools.
// Pure data and small helpers, no React.

import { toolInfo } from "@/components/builder/builder-logic";
import type { IconName } from "@/components/landing/icons";
import { shortPromise } from "@/lib/short-text";

export type AgentWords = {
  promise: string;
  about: string;
  goodAt: [string, string, string];
};

const WORDS: Record<string, AgentWords> = {
  orchestrator: {
    promise: "Splits big goals into steps",
    about:
      "Give it a big goal and it plans the steps. It says which kind of specialist should do each one.",
    goodAt: ["Planning a launch or a project", "Deciding who does what", "Putting the pieces together"],
  },
  "deep-research": {
    promise: "Researches anything, with sources",
    about:
      "Looks things up on the live web, weighs what it finds and writes a clear answer. Every claim comes with a source you can open.",
    goodAt: ["Questions with no quick answer", "Comparing sources that disagree", "One-page briefings"],
  },
  "creative-writer": {
    promise: "Writes posts, copy and stories",
    about: "Writes in a clear, friendly voice and gives you a draft that is ready to edit. It is good when you are staring at an empty page.",
    goodAt: ["Launch posts and announcements", "Taglines and name ideas", "Explaining hard things simply"],
  },
  "system-architect": {
    promise: "Designs how software fits together",
    about: "Thinks through a system and explains the parts and how they connect. It draws the picture with a diagram.",
    goodAt: ["Cloud and backend design", "Trade-offs between two options", "Diagrams you can share"],
  },
  "sql-analytics": {
    promise: "Answers questions from sales data",
    about: "Asks the demo sales database real questions and gives you exact numbers. It does not search the web.",
    goodAt: ["Totals, averages and top lists", "Who bought what", "Numbers you can trust"],
  },
  "competitor-monitor": {
    promise: "Watches a rival, tells Slack",
    about: "Looks up what a competitor did lately and writes a short digest. It can post the digest to your team Slack.",
    goodAt: ["Weekly competitor updates", "Spotting new products", "Keeping the team informed"],
  },
  "meeting-notes": {
    promise: "Turns a call into notes",
    about: "Paste a meeting transcript and it pulls out the decisions and next steps. It can file them to your CRM.",
    goodAt: ["Action items and owners", "Short meeting summaries", "Filing notes to a contact"],
  },
  outreach: {
    promise: "Drafts a warm personal email",
    about: "Reads up on the person you want to reach and writes one personal email. You review it before anything is sent.",
    goodAt: ["First messages to new leads", "Short, friendly emails", "Sounding like a person"],
  },
  "fact-checker": {
    promise: "Checks if a claim is true",
    about: "Takes a claim, looks for live sources and tells you what holds up. It shows you where it looked.",
    goodAt: ["Rumors and big claims", "Finding the original source", "Saying so when it is unclear"],
  },
  "data-analyst": {
    promise: "Turns sales data into charts",
    about: "Reads the demo sales database and draws a chart of what it finds. Ask for a trend and you get a picture.",
    goodAt: ["Charts of sales over time", "Spotting trends", "Pictures that explain numbers"],
  },
  "market-intelligence": {
    promise: "Researches markets and companies",
    about: "Looks into companies, stocks and whole markets with cited sources. It is a quick way to get up to speed.",
    goodAt: ["Who the big players are", "Recent company news", "Market size and direction"],
  },
  "patent-scout": {
    promise: "Searches patents for you",
    about: "Searches the patent landscape for an idea and lists real patent numbers with links. Use it to see what already exists.",
    goodAt: ["Checking if an idea exists", "Finding who owns a technique", "Patent numbers and links"],
  },
  "code-reviewer": {
    promise: "Reviews code and pull requests",
    about: "Reads public code from a link and tells you what looks risky or unclear. It only reviews code, not writing.",
    goodAt: ["Public GitHub pull requests", "Bugs and risky spots", "Clearer names and structure"],
  },
  "resume-builder": {
    promise: "Tailors your resume to a role",
    about: "Reads the resume you uploaded and rewrites it for a role or company. It keeps your facts and changes the emphasis.",
    goodAt: ["Matching a job description", "Sharper bullet points", "Cover letter openings"],
  },
  "youtube-research": {
    promise: "Finds the best videos",
    about: "Searches YouTube for a topic and ranks real videos for you. You see the channel, length and views for each one.",
    goodAt: ["Learning a new topic", "Beginner or deep-dive picks", "Skipping the weak videos"],
  },
  "clinical-research": {
    promise: "Reads medical studies for you",
    about: "Searches medical papers and trial listings and explains what they say in plain words. It is for learning, not for medical advice.",
    goodAt: ["Summaries of studies", "Finding clinical trials", "Telling strong evidence from weak"],
  },
  "web-navigator": {
    promise: "Reads and compares web pages",
    about: "Opens the pages you point it at and reads them side by side. Great for comparing two products, plans or articles.",
    goodAt: ["Comparing products and prices", "Summarizing a long page", "Pulling facts from several links"],
  },
};

/** Cut text to at most `max` characters at a word boundary, with no dots added. */
export function shortTitle(text: string, max = 60): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(" ");
  // An opened bracket that the cut would leave open goes away as a whole.
  return (space > max * 0.5 ? cut.slice(0, space) : cut).replace(/\s*\([^)]*$/, "").replace(/[,;:\s-]+$/, "");
}

export type AgentLike = { slug: string; name: string; description: string; is_builtin: boolean };

export function wordsFor(agent: AgentLike): AgentWords {
  const known = WORDS[agent.slug];
  if (known) return known;
  const desc = agent.description.replace(/\s+/g, " ").trim();
  const sentences = desc.split(/(?<=[.?])\s+/).filter(Boolean);
  const about = sentences.slice(0, 2).join(" ") || "An agent made in the workshop. Open it to see what it can do.";
  return {
    promise: shortPromise(desc) || "Made in the workshop",
    about,
    goodAt: ["Its own job, as you wrote it", "Answering in your style", "Staying inside your rules"],
  };
}

export function promiseFor(agent: AgentLike): string {
  return wordsFor(agent).promise;
}

// ---------------------------------------------------------------- tool words

export type ToolWords = {
  label: string;
  icon: IconName;
  /** What it gives you, in one plain sentence. */
  promise: string;
  /** A hint for tools that need something connected on your own copy. */
  setup?: string;
};

const TOOL_PROMISE: Record<string, { label: string; promise: string; setup?: string }> = {
  web_search: { label: "Search the web", promise: "Looks things up on the live web." },
  fetch_url: { label: "Read web pages", promise: "Opens a web address and reads what is on it." },
  search_documents: {
    label: "Look in your documents",
    promise: "Finds the answer in the files you added.",
    setup: "Add a file in Documents first.",
  },
  sql_query: {
    label: "Ask the sales database",
    promise: "Asks the demo database a question and gets exact numbers.",
    setup: "On your own copy, connect your own database.",
  },
  youtube_search: {
    label: "Find YouTube videos",
    promise: "Finds videos on a topic.",
    setup: "Needs a YouTube key on your own copy.",
  },
  youtube_video: {
    label: "Read a YouTube video",
    promise: "Reads the details and captions of one video.",
    setup: "Needs a YouTube key on your own copy.",
  },
  send_slack: {
    label: "Post to Slack",
    promise: "Posts a short message to a team channel.",
    setup: "Needs a Slack connection on your own copy.",
  },
  push_to_crm: {
    label: "Save a contact to the CRM",
    promise: "Adds or updates a contact in your CRM.",
    setup: "Needs a CRM connection on your own copy.",
  },
};

export function toolWordsFor(tool: string): ToolWords {
  const info = toolInfo(tool);
  const own = TOOL_PROMISE[tool];
  return {
    label: own?.label ?? info.label,
    icon: info.icon,
    promise: own?.promise ?? info.description,
    setup: own?.setup,
  };
}
