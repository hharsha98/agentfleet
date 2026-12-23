// Plain words for the Studio page: what each agent does for you in a few
// words, what it can use, what you get back. Pure data and tiny helpers, no
// React. Everything here is written for someone who has never heard of agents.

import type { IconName } from "@/components/landing/icons";

import { shortPromise } from "./short-text";

/** What the agent does for you, at most eight words. */
const SOFT: Record<string, string> = {
  orchestrator: "Plans the job and picks who does what",
  "deep-research": "Looks it up and shows its sources",
  "creative-writer": "Writes copy and ideas, ready to edit",
  "system-architect": "Draws the blueprint for your idea",
  "sql-analytics": "Answers business questions from real data",
  "competitor-monitor": "Spots what your rivals just did",
  "meeting-notes": "Turns a messy meeting into clear notes",
  outreach: "Writes a first email worth answering",
  "fact-checker": "Tells you what is true",
  "data-analyst": "Turns questions into charts",
  "market-intelligence": "Maps a market and who is in it",
  "patent-scout": "Finds who already patented your idea",
  "code-reviewer": "Reviews a pull request like a teammate",
  "resume-builder": "Tailors your resume to the job",
  "youtube-research": "Finds the videos worth your time",
  "clinical-research": "Finds and explains published studies",
  "web-navigator": "Reads web pages and compares them",
};

export function softLineFor(slug: string, description = ""): string {
  const known = SOFT[slug];
  if (known) return known;
  const own = shortPromise(description, 11);
  return own.length >= 12 ? own : "Your own agent, ready for a job";
}

export type Skill = { label: string; caption: string };

const GENERIC_SKILLS: Skill[] = [
  { label: "Understands", caption: "Reads your request and works out what you really want." },
  { label: "Thinks it through", caption: "Works on the problem step by step before it answers." },
  { label: "Writes it up", caption: "Puts the answer in plain words you can use." },
];

const SKILLS: Record<string, Skill[]> = {
  "system-architect": [
    { label: "Requirements", caption: "Works out what the system has to do and for how many people." },
    { label: "Blueprint", caption: "Lays out the parts and how they connect, with a diagram." },
    { label: "Risks", caption: "Points at what could go wrong and what to do about it." },
  ],
  "creative-writer": [
    { label: "Voice", caption: "Picks a tone that fits who is reading." },
    { label: "Draft", caption: "Writes a first version you can react to." },
    { label: "Polish", caption: "Offers shorter and warmer versions on request." },
  ],
  orchestrator: [
    { label: "Plan", caption: "Breaks your goal into clear steps." },
    { label: "Delegate", caption: "Says which specialist agent should do each step." },
    { label: "Combine", caption: "Shows how the pieces fit back together." },
  ],
  "meeting-notes": [
    { label: "Summary", caption: "Boils the meeting down to what mattered." },
    { label: "Decisions", caption: "Lists what was decided." },
    { label: "Actions", caption: "Lists who does what by when." },
  ],
  outreach: [
    { label: "Hook", caption: "Finds a first line that is about them, not you." },
    { label: "Draft", caption: "Writes one short email for you to review." },
    { label: "Check", caption: "Keeps it honest: no claims it cannot back up." },
  ],
  "resume-builder": [
    { label: "Match", caption: "Compares your resume with the role." },
    { label: "Tailor", caption: "Moves your strongest points to the top." },
    { label: "Tighten", caption: "Cuts what does not help." },
  ],
  "code-reviewer": [
    { label: "Strengths", caption: "Says what is already good." },
    { label: "Issues", caption: "Finds bugs and risky spots, ranked by how serious they are." },
    { label: "Tests", caption: "Suggests what to test next." },
  ],
};

export function skillsFor(slug: string): Skill[] {
  return SKILLS[slug] ?? GENERIC_SKILLS;
}

/** The three things a finished result contains, shown before anything runs. */
const GETS: Record<string, string[]> = {
  orchestrator: ["A plan in clear steps", "Which specialist does each step", "What to do first today"],
  "deep-research": ["A short summary up top", "Every claim tied to a source", "What the sources disagree about"],
  "creative-writer": ["A first draft in the tone you ask for", "Alternatives to pick from", "Text that is easy to edit and reuse"],
  "system-architect": ["A written blueprint of the main parts", "A diagram you can paste into a document", "The biggest risks and what to do about them"],
  "sql-analytics": ["A real answer from the sales data", "A table with every row it found", "The query it ran, so you can check"],
  "competitor-monitor": ["What changed, newest first", "Why each change matters", "Links to where it was reported"],
  "meeting-notes": ["A short summary", "The decisions that were made", "Who does what by when"],
  outreach: ["One short, personal email", "The reason it should get a reply", "Easy to edit before you send"],
  "fact-checker": ["A clear verdict on the claim", "The evidence for and against", "Links to the sources it used"],
  "data-analyst": ["Real numbers from a demo sales database", "A chart you can read at a glance", "The query behind it, in case you want to check"],
  "market-intelligence": ["Who the main players are", "What changed recently", "Sources for every claim"],
  "patent-scout": ["Patent numbers and what they cover", "Links to each one", "Where the gaps might be"],
  "code-reviewer": ["What is good about the change", "Issues ranked by how serious they are", "Tests worth adding"],
  "resume-builder": ["Your resume, tailored to the role", "What it moved and why", "Gaps you may want to fill"],
  "youtube-research": ["Real videos, ranked", "What each one teaches", "The order to watch them in"],
  "clinical-research": ["What the published studies say", "How strong the evidence is", "Links to the papers"],
  "web-navigator": ["What each page says", "How the pages differ", "The key facts side by side"],
};

export function getsFor(slug: string): string[] {
  return GETS[slug] ?? ["An answer in plain words", "The steps it took to get there", "Ideas for what to do next"];
}

/** A rough, honest time for one click: "about 20 seconds". */
export function timeHint(toolNames: string[]): string {
  if (toolNames.length === 0) return "about 15 seconds";
  if (toolNames.every((t) => t === "sql_query")) return "about 10 seconds";
  return "about 20 seconds";
}

/** One line about what each starter gives you. Every card says something of its own. */
const PRESET_LINES: Record<string, Record<string, string>> = {
  orchestrator: {
    "Launch plan for a dev tool": "Four weeks, step by step, with who does what",
    "Research an EV market": "How to get to a one-page briefing",
    "Prepare a customer demo": "The order, the steps and the risks",
    "Compare three frameworks": "What to check and which evidence you need",
  },
  "sql-analytics": {
    "Sales by region": "Every region, from highest to lowest",
    "Top 5 products": "Which products bring in the most",
    "Customers by plan": "How many are on Free, Pro and Enterprise",
    "Best month": "The strongest month against the average",
  },
  "competitor-monitor": {
    "Charging network news": "What Ionity changed: prices, sites, partners",
    "AI framework watch": "What the LangChain team shipped lately",
    "Developer tool launches": "What is new at Vercel",
    "A rival in e-mobility": "Tesla's latest moves in public charging",
  },
  "meeting-notes": {
    "Product sync": "Who does what before the launch",
    "Customer call": "What was agreed with the customer",
    "Planning meeting": "Topics, owners and deadlines in one list",
    Retro: "Three improvements the team can make",
  },
  outreach: {
    "Intro to an EV startup": "A first email to Wallbox about faster support",
    "Intro to a dev-tool team": "A short note to Vercel about a demo",
    "Partnership note": "A respectful proposal for a small pilot",
    "Event follow-up": "A friendly follow-up in under 90 words",
  },
  "fact-checker": {
    "A common AI claim": "Does an AI always give the same answer?",
    "EV range myth": "Do electric cars lose most range in winter?",
    "A tech statistic": "Does WordPress run half of all websites?",
    "A history check": "Did the first website go online in 1991?",
  },
  "market-intelligence": {
    "EV charging in Germany": "The five biggest networks, side by side",
    "AI coding assistants": "The leaders, their prices and approach",
    "European battery makers": "Who makes the cells and what for",
    "Agent platforms landscape": "Who builds them and how they differ",
  },
  "patent-scout": {
    "Wireless EV charging": "Charging without a cable: who owns what",
    "Battery thermal management": "Recent patents on keeping batteries cool",
    "Agent orchestration": "Patents on AI agents that work as a team",
    "Over-the-air updates": "Patents on updating cars over the air",
  },
  "code-reviewer": {
    "Review a small public PR": "Strengths, issues and tests for a real change",
    "Explain a PR in plain words": "What changed, for someone who does not code",
    "Look for risks": "Anything risky or unclear in the change",
    "Suggest tests": "Three tests that would protect the change",
  },
  "resume-builder": {
    "Tailor for an AI engineer role": "Your resume, turned towards that job",
    "Find my strongest points": "The three points to lead with",
    "Spot the gaps": "Honest gaps, nothing invented",
    "Rewrite my summary": "Three sentences, facts only",
  },
  "clinical-research": {
    "AI in medical imaging": "What studies say about AI reading scans",
    "How trials are registered": "What you can learn from a public listing",
    "Study design basics": "Two kinds of study, with an example of each",
    "Digital health tools": "How good the evidence on health trackers is",
  },
  "web-navigator": {
    "Compare two docs pages": "How LangGraph and CrewAI describe themselves",
    "Summarize a page": "A Wikipedia page in five bullet points",
    "Find the key facts": "Five facts about language models for a beginner",
    "Two pages, one answer": "Reads both and says when to use which",
  },
  "system-architect": {
    "Chat support for an EV app": "A blueprint and diagram for 200,000 users",
    "Multi-agent research pipeline": "How a search, read and write team fits together",
    "Cut AI running costs": "Where the money goes and how to halve it",
    "Event-driven order system": "Services, events and one failure story",
  },
  "data-analyst": {
    "Revenue by region (chart)": "A bar chart of revenue in every region",
    "Monthly trend": "A line over time, with the best month marked",
    "Plans over time": "How each plan grew, month by month",
    "Top products by region": "The best sellers in every region",
  },
  "deep-research": {
    "AI agent frameworks in 2026": "A side-by-side look, with sources",
    "EV charging in Europe": "Where it stands and what is holding it back",
    "RAG vs fine-tuning": "A short guide to choosing",
    "Software-defined vehicles": "What it means for European car makers",
  },
  "youtube-research": {
    "Learn LangGraph in 2026": "Three ranked videos and what each teaches",
    "How EV charging works": "Three clear explainers",
    "Build an AI agent": "Five videos, from first demo to deep dive",
    "Intro to RAG": "Three gentle introductions",
  },
  "creative-writer": {
    "Product launch post": "A launch post, ready to edit",
    "Five tagline ideas": "Five short lines to choose from",
    "Explain it to a ten-year-old": "A simple explanation with an example",
    "A warm cold email": "A friendly first email that gets read",
  },
};

/** The four starters of an agent somebody built. */
const OWN_AGENT_LINES: Record<string, string> = {
  "What can you do?": "Three examples of what it is good at",
  "Show me your best trick": "The most useful thing in under a minute",
  "Explain it simply": "How agents use tools, in plain words",
  "Help me start": "Two quick questions, then a suggestion",
};

export function presetLine(slug: string, title: string): string {
  return PRESET_LINES[slug]?.[title] ?? OWN_AGENT_LINES[title] ?? getsFor(slug)[0];
}

/** A small icon that matches what a starter is about. */
export function presetIcon(title: string, fallback: IconName): IconName {
  const t = title.toLowerCase();
  if (/chart|trend|revenue|sales|plans|top |best month|customers/.test(t)) return "chart-column";
  if (/video|youtube|learn|watch|intro to/.test(t)) return "play";
  if (/email|intro to an|note|partnership|follow-up|follow up/.test(t)) return "mail";
  if (/risk|myth|claim|statistic|check|gap/.test(t)) return "shield";
  if (/cost|money/.test(t)) return "trending-up";
  if (/news|watch|launch|rival|framework watch/.test(t)) return "radar";
  return fallback;
}

/** Examples for the "Write your own" box: three short starts that fill in the text. */
const OWN_STARTS: Record<string, string[]> = {
  "system-architect": ["Design a system for ", "How would you scale ", "What are the risks of "],
  "data-analyst": ["Show me a chart of ", "Which region has the most ", "How did sales change over "],
  "sql-analytics": ["How many customers are on ", "What was our best ", "Which product sold the most "],
  "deep-research": ["What is the current state of ", "Compare ", "What are the arguments for and against "],
  "youtube-research": ["Find the best videos to learn ", "Find a short video that explains ", "Which videos cover "],
  "creative-writer": ["Write a short post about ", "Give me ten names for ", "Rewrite this in a warmer tone: "],
};

export function ownStartsFor(slug: string): string[] {
  return OWN_STARTS[slug] ?? ["Help me with ", "Explain ", "Give me three ideas for "];
}
