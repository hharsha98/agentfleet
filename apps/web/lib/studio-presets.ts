// Guided-start content for every built-in agent's Studio page
// (/agents/[slug]) and for the Chat page's starter prompts. Pure data plus a
// few prompt composers, no React, so it is cheap to test and to reuse.
//
// Rules for everything in here: concrete, finishes in under a minute, safe
// (no medical or financial advice requests), no real interviewer company
// names. Flavour: automotive/EV, AI agents, developer tools, European markets.

export type Preset = { title: string; prompt: string };
export type Handoff = { slug: string; label: string; prompt: string };
export type FormKind = "youtube" | "market" | "research";

export type StudioConfig = {
  /** One plain-English line about what this agent gives you. */
  value: string;
  presets: Preset[];
  followUps: string[];
  handoffs: Handoff[];
  form?: FormKind;
};

// -- Prompt composers for the "Make it yours" mini-forms --------------------

export const YOUTUBE_LEVELS = ["Beginner", "Intermediate", "Deep dive"] as const;
export type YoutubeLevel = (typeof YOUTUBE_LEVELS)[number];

export function composeYoutubePrompt(topic: string, level: YoutubeLevel, count: 3 | 5): string {
  const t = topic.trim() || "LangGraph";
  const levelText =
    level === "Beginner"
      ? "for a complete beginner"
      : level === "Intermediate"
        ? "for someone who already knows the basics"
        : "for an experienced person who wants a deep dive";
  return `Find the ${count} best YouTube videos to learn ${t} ${levelText}. For each one give the title, the channel, the link, and one sentence on what it teaches. Finish with the order I should watch them in.`;
}

export const MARKET_REGIONS = ["Germany", "Europe", "United States", "Global"] as const;
export const MARKET_FOCUS = ["Players", "News", "Size"] as const;
export type MarketRegion = (typeof MARKET_REGIONS)[number];
export type MarketFocus = (typeof MARKET_FOCUS)[number];

export function composeMarketPrompt(
  subject: string,
  region: MarketRegion,
  focus: MarketFocus[],
): string {
  const s = subject.trim() || "EV charging";
  const where = region === "Global" ? "worldwide" : `in ${region}`;
  const parts: string[] = [];
  if (focus.includes("Players")) parts.push("who the top five players are and how they differ");
  if (focus.includes("News")) parts.push("the three most important recent developments");
  if (focus.includes("Size")) parts.push("how big the market is and how fast it is growing");
  const what =
    parts.length > 0 ? parts.join(", ") : "who the main players are and what changed recently";
  return `Research ${s} ${where}. Tell me ${what}. Cite a source for every claim and say clearly when a number is an estimate.`;
}

export const RESEARCH_DEPTHS = ["Quick answer", "Balanced", "Thorough"] as const;
export type ResearchDepth = (typeof RESEARCH_DEPTHS)[number];

export function composeResearchPrompt(question: string, depth: ResearchDepth): string {
  const q = question.trim() || "How do multi-agent AI systems differ from a single chatbot?";
  const how =
    depth === "Quick answer"
      ? "Keep it to a short answer of about five sentences with two or three sources."
      : depth === "Balanced"
        ? "Give a structured answer with short headings and four or five sources."
        : "Give a thorough answer with headings, the main points of disagreement between sources, and at least six sources.";
  return `${q} ${how} Cite every source you used.`;
}

// -- Per-agent content ---------------------------------------------------------

const GENERIC: StudioConfig = {
  value: "A specialist AI agent. Pick a starter below or describe what you need in your own words.",
  presets: [
    { title: "What can you do?", prompt: "What can you do, and which tools do you have? Give me three concrete examples." },
    { title: "Show me your best trick", prompt: "Show me the most useful thing you can do in under a minute, with a real example." },
    { title: "Explain it simply", prompt: "Explain how AI agents use tools to get real work done, in plain words with one example." },
    { title: "Help me start", prompt: "I am new here. Ask me two quick questions, then suggest something useful you can do for me." },
  ],
  followUps: [
    "Summarize that in three bullet points.",
    "What should I check before I rely on this answer?",
    "Give me one more example like it.",
  ],
  handoffs: [
    { slug: "creative-writer", label: "Turn this into a short post", prompt: "Turn the answer above into a short, friendly LinkedIn-style post of about 120 words." },
  ],
};

const CONFIGS: Record<string, StudioConfig> = {
  orchestrator: {
    value: "Breaks a big goal into clear steps and says which specialist should do each one.",
    presets: [
      { title: "Launch plan for a dev tool", prompt: "Plan the launch of a new developer tool for AI agents in four weeks. Break it into steps and say which kind of specialist does each one." },
      { title: "Research an EV market", prompt: "I want a one-page briefing on the EV charging market in Germany. Plan the steps and say who does what." },
      { title: "Prepare a customer demo", prompt: "Plan a 15-minute live demo of an AI support assistant for a European car maker. Give me the steps, the order, and the risks." },
      { title: "Compare three frameworks", prompt: "Plan how to compare LangGraph, CrewAI and AutoGen for a small team. List the steps and the evidence we need." },
    ],
    followUps: [
      "Which of these steps is the riskiest, and why?",
      "Turn the plan into a checklist I can tick off.",
      "What would you do first today?",
    ],
    handoffs: [
      { slug: "deep-research", label: "Research step one", prompt: "Research the first step of the plan above and give me the key facts with sources." },
      { slug: "creative-writer", label: "Write the announcement", prompt: "Write a short announcement for the plan above, in a friendly and confident tone." },
    ],
  },
  "deep-research": {
    value: "Searches the live web, weighs the evidence and gives you a structured answer with sources.",
    form: "research",
    presets: [
      { title: "AI agent frameworks in 2026", prompt: "Compare the most used AI agent frameworks in 2026 (for example LangGraph, CrewAI, AutoGen). What is each best at, and where do they struggle? Cite sources." },
      { title: "EV charging in Europe", prompt: "How is the public EV charging network in Europe developing, and what are the biggest obstacles? Use recent sources and cite them." },
      { title: "RAG vs fine-tuning", prompt: "When should a company use retrieval (RAG) instead of fine-tuning a model? Give a short decision guide with sources." },
      { title: "Software-defined vehicles", prompt: "What does 'software-defined vehicle' mean for European car makers, and which approaches are they taking? Keep it clear for a non-engineer and cite sources." },
    ],
    followUps: [
      "What do the sources disagree about?",
      "Give me the three most important facts as a short list.",
      "What would you still want to verify before using this?",
    ],
    handoffs: [
      { slug: "fact-checker", label: "Fact-check the key claim", prompt: "Check the most important claim in this research: " },
      { slug: "creative-writer", label: "Write a one-page brief", prompt: "Turn the research above into a one-page brief for a busy manager." },
    ],
  },
  "creative-writer": {
    value: "Writes copy, stories and ideas in a distinct voice, ready to edit.",
    presets: [
      { title: "Product launch post", prompt: "Write a 120-word launch post for an app that lets teams watch AI agents work step by step. Friendly, confident, no buzzwords." },
      { title: "Five tagline ideas", prompt: "Give me five short taglines for an EV charging app that shows you free chargers on your route. Make them different from each other." },
      { title: "Explain it to a ten-year-old", prompt: "Explain what an AI agent is to a ten-year-old using a story about a helpful robot librarian. Under 150 words." },
      { title: "A warm cold email", prompt: "Write a short, warm email introducing a small team that builds AI assistants for car dealerships. Three sentences and a clear question at the end." },
    ],
    followUps: [
      "Make it shorter and punchier.",
      "Give me a more formal version.",
      "Write two alternative openings.",
    ],
    handoffs: [
      { slug: "fact-checker", label: "Check the claims in this text", prompt: "Check the factual claims in this text and tell me which ones are solid: " },
    ],
  },
  "system-architect": {
    value: "Designs systems and cloud architecture, with diagrams you can paste into a document.",
    presets: [
      { title: "Chat support for an EV app", prompt: "Design the architecture for an AI support chat inside an EV charging app with 200,000 users. Include a diagram, the main components and the main risks." },
      { title: "Multi-agent research pipeline", prompt: "Design a small multi-agent pipeline where one agent searches, one reads, and one writes the final report. Show the data flow in a diagram." },
      { title: "Cut LLM costs", prompt: "Our app calls a large language model for every request. Propose an architecture that cuts cost by at least half without hurting quality." },
      { title: "Event-driven order system", prompt: "Design an event-driven order system for a parts supplier with ten European warehouses. Show the services, the events and one failure scenario." },
    ],
    followUps: [
      "What is the single biggest risk in this design?",
      "Show a cheaper version for a first release.",
      "How would you test this before launch?",
    ],
    handoffs: [
      { slug: "code-reviewer", label: "Review a real pull request", prompt: "Review this pull request: https://github.com/octocat/Hello-World/pull/6" },
    ],
  },
  "sql-analytics": {
    value: "Answers business questions with real numbers from a demo sales database, and shows the SQL it used.",
    presets: [
      { title: "Sales by region", prompt: "What are the total sales by region, from highest to lowest? Show the numbers and the SQL you used." },
      { title: "Top 5 products", prompt: "Which five products brought in the most revenue, and how much did each one make?" },
      { title: "Customers by plan", prompt: "How many customers are on each plan (Free, Pro, Enterprise), and in which region is each plan strongest?" },
      { title: "Best month", prompt: "Which month had the highest revenue, and how much higher was it than the average month?" },
    ],
    followUps: [
      "Break that down by region.",
      "Show the same thing for the last three months only.",
      "Explain the SQL line by line.",
    ],
    handoffs: [
      { slug: "data-analyst", label: "Turn it into a chart", prompt: "Show total revenue by region as a chart, and say what stands out." },
    ],
  },
  "competitor-monitor": {
    value: "Looks for a competitor's recent moves and writes a short digest of what actually changed.",
    presets: [
      { title: "Charging network news", prompt: "What material changes have happened recently at Ionity, the European EV fast-charging network? Pricing, new sites, partnerships. Cite each source." },
      { title: "AI framework watch", prompt: "What has the LangChain team announced or shipped recently? Only material changes, with sources." },
      { title: "Developer tool launches", prompt: "What has Vercel launched or changed recently that matters to teams building AI apps? Cite each source." },
      { title: "A rival in e-mobility", prompt: "What recent moves has Tesla made in public charging in Europe? Only material changes, with sources." },
    ],
    followUps: [
      "Which of these changes matters most to a small team?",
      "Draft a three-line summary I can send to my team.",
      "What should we watch next month?",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Write the team update", prompt: "Turn the digest above into a friendly team update of about 100 words." },
    ],
  },
  "meeting-notes": {
    value: "Turns a pasted meeting transcript into clear notes, decisions and action items.",
    presets: [
      {
        title: "Product sync",
        prompt:
          "Make structured notes from this transcript.\n\nAnna: We ship the new onboarding on 12 January. Ben: QA still needs two days. Anna: Then Ben, please confirm the test plan by Friday. Chloe: I will update the help-centre text. Anna: Good. Decision: we keep the old pricing until March.",
      },
      {
        title: "Customer call",
        prompt:
          "Extract the decisions and next steps from this call.\n\nCustomer: Our drivers complain the charger map is slow. Sam: We can fix the map loading within two weeks. Customer: Please also add a filter for fast chargers. Sam: Added to the roadmap, I will send a date on Monday.",
      },
      {
        title: "Planning meeting",
        prompt:
          "Summarize this planning meeting as: topics, decisions, owners, deadlines.\n\nDana: Budget for Q1 is fixed at 40,000 euros. Eli: I need a decision on the vendor by the 20th. Dana: Eli decides, Fay reviews the contract. Fay: Contract review takes one week.",
      },
      {
        title: "Retro",
        prompt:
          "Make notes from this retrospective and list three improvements.\n\nGus: Deploys took too long. Hana: Let us automate the release checklist. Gus: Reviews waited two days. Hana: We agree on a same-day review rule.",
      },
    ],
    followUps: [
      "List only the action items with owners and dates.",
      "Write a two-sentence summary for people who missed the meeting.",
      "What was left undecided?",
    ],
    handoffs: [
      { slug: "outreach", label: "Draft the follow-up email", prompt: "Draft a short follow-up email to the customer based on the notes above." },
    ],
  },
  outreach: {
    value: "Researches a prospect and drafts one personal outreach email for you to review.",
    presets: [
      { title: "Intro to an EV startup", prompt: "Research the EV charging company Wallbox and draft one short, personal outreach email offering to share how AI agents could speed up their customer support." },
      { title: "Intro to a dev-tool team", prompt: "Research Vercel and draft one short outreach email to their developer-experience team about a demo of a multi-agent monitoring tool." },
      { title: "Partnership note", prompt: "Research Mistral AI and draft a brief, respectful email proposing a small pilot of an agent evaluation tool." },
      { title: "Event follow-up", prompt: "I met someone from a European car maker at an AI conference. Draft a friendly follow-up email that suggests a 20-minute call and keeps it under 90 words." },
    ],
    followUps: [
      "Make it shorter and more direct.",
      "Write a second version with a different opening.",
      "Add a one-line follow-up for a week later.",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Polish the tone", prompt: "Polish the email above so it sounds warm and human, not salesy." },
    ],
  },
  "fact-checker": {
    value: "Checks a claim against live sources and tells you what it found, with links.",
    presets: [
      { title: "A common AI claim", prompt: "Fact-check this claim: 'Large language models always give the same answer to the same question.' Cite what you found." },
      { title: "EV range myth", prompt: "Fact-check this claim: 'Electric cars lose most of their range every winter.' Say what is true, what is exaggerated, and cite sources." },
      { title: "A tech statistic", prompt: "Fact-check this claim: 'More than half of all websites run on WordPress.' Cite your sources and the date of the data." },
      { title: "A history check", prompt: "Fact-check this claim: 'The first website went online in 1991.' Say what is accurate and cite sources." },
    ],
    followUps: [
      "Rate how confident you are, and why.",
      "Which source was the strongest?",
      "Rewrite the claim so that it is accurate.",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Write a correction note", prompt: "Write a short, friendly correction note based on the fact-check above." },
    ],
  },
  "data-analyst": {
    value: "Queries a demo sales database and turns the result into a chart you can read at a glance.",
    presets: [
      { title: "Revenue by region (chart)", prompt: "Show total revenue by region as a bar chart, and tell me which region leads." },
      { title: "Monthly trend", prompt: "Show monthly revenue as a line chart and tell me whether the trend is going up or down." },
      { title: "Plans over time", prompt: "How many new customers signed up per month, split by plan? Show a chart and the SQL." },
      { title: "Top products by region", prompt: "For each region, which product sells the most units? Show a table and a short comment." },
    ],
    followUps: [
      "Show the same chart for only the last six months.",
      "What is the biggest surprise in this data?",
      "Explain the chart in two sentences for a manager.",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Write the summary", prompt: "Write a three-sentence summary of the findings above for a weekly report." },
    ],
  },
  "market-intelligence": {
    value: "Researches markets and companies on the live web and cites every source.",
    form: "market",
    presets: [
      { title: "EV charging in Germany", prompt: "Who are the top 5 EV-charging networks in Germany, and how do they differ? Cite a source for each claim." },
      { title: "AI coding assistants", prompt: "Which AI coding assistants are leading the market in 2026, and how do they differ in price and approach? Cite sources." },
      { title: "European battery makers", prompt: "Who are the main battery cell makers in Europe, and what is each one known for? Cite sources and mark estimates as estimates." },
      { title: "Agent platforms landscape", prompt: "Map the landscape of platforms for building AI agents: who the main players are and how they position themselves. Cite sources." },
    ],
    followUps: [
      "Which player is growing fastest, and why?",
      "What are the biggest risks for this market?",
      "Summarize this as a five-line briefing.",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Write a one-page briefing", prompt: "Turn the research above into a one-page market briefing with a short headline." },
      { slug: "fact-checker", label: "Fact-check a number", prompt: "Check the most important number in this market research: " },
    ],
  },
  "patent-scout": {
    value: "Searches the patent landscape and lists patent numbers with links.",
    presets: [
      { title: "Wireless EV charging", prompt: "Find notable patents about wireless (inductive) charging for electric vehicles. List patent numbers, owners and a one-line summary each." },
      { title: "Battery thermal management", prompt: "Find recent patents on battery thermal management for electric cars. List numbers, owners and links." },
      { title: "Agent orchestration", prompt: "Search for patents about coordinating multiple AI agents. List patent numbers, owners, and what each claims in one line." },
      { title: "Over-the-air updates", prompt: "Find patents about over-the-air software updates for vehicles. Give numbers, owners, and links." },
    ],
    followUps: [
      "Which of these looks most important, and why?",
      "Who owns the most patents here?",
      "Explain the first patent in plain words.",
    ],
    handoffs: [
      { slug: "market-intelligence", label: "Check the market around it", prompt: "Which companies are active in this technology area, and how do they differ? Cite sources." },
    ],
  },
  "code-reviewer": {
    value: "Reads a public GitHub pull request and gives a structured review with strengths and issues.",
    presets: [
      { title: "Review a small public PR", prompt: "Review this pull request: https://github.com/octocat/Hello-World/pull/6" },
      { title: "Explain a PR in plain words", prompt: "Explain what this pull request changes in plain words, for a non-engineer: https://github.com/octocat/Hello-World/pull/6" },
      { title: "Look for risks", prompt: "Read this pull request and list anything risky or unclear: https://github.com/octocat/Hello-World/pull/6" },
      { title: "Suggest tests", prompt: "Read this pull request and suggest three tests that would protect the change: https://github.com/octocat/Hello-World/pull/6" },
    ],
    followUps: [
      "What is the most important fix?",
      "Write a polite review comment I can post.",
      "Is this safe to merge as it is?",
    ],
    handoffs: [
      { slug: "system-architect", label: "Think about the design", prompt: "Looking at the review above, how would you design this part of the system more cleanly?" },
    ],
  },
  "resume-builder": {
    value: "Tailors your uploaded resume to a target role, using only what is really in it.",
    presets: [
      { title: "Tailor for an AI engineer role", prompt: "Read my uploaded resume and suggest how to tailor it for an AI engineer role at a European software company. Only use what is in my resume." },
      { title: "Find my strongest points", prompt: "Read my uploaded resume and tell me the three strongest points to lead with for a developer-tools company." },
      { title: "Spot the gaps", prompt: "Read my uploaded resume and point out honest gaps for a role building AI agents. Do not invent anything." },
      { title: "Rewrite my summary", prompt: "Read my uploaded resume and rewrite the summary at the top in three sentences, using only facts from the resume." },
    ],
    followUps: [
      "Which bullet points should I move to the top?",
      "Suggest a shorter version for one page.",
      "What questions might an interviewer ask about this?",
    ],
    handoffs: [
      { slug: "outreach", label: "Draft a cover email", prompt: "Draft a short cover email for the role discussed above." },
    ],
  },
  "youtube-research": {
    value: "Finds and ranks real YouTube videos on any topic and says what each one teaches.",
    form: "youtube",
    presets: [
      { title: "Learn LangGraph in 2026", prompt: "Find the 3 best YouTube videos to learn LangGraph in 2026 and say what each one teaches." },
      { title: "How EV charging works", prompt: "Find 3 clear YouTube videos that explain how fast EV charging works, and say who each one is best for." },
      { title: "Build an AI agent", prompt: "Find the 5 best YouTube videos on building an AI agent with tool calling. Give title, channel, link and what each teaches." },
      { title: "Intro to RAG", prompt: "Find 3 good YouTube videos that explain retrieval-augmented generation (RAG) for beginners, with a one-line summary each." },
    ],
    followUps: [
      "Which one should I watch first, and why?",
      "Which of these is the shortest?",
      "Find two more videos at a more advanced level.",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Make a 1-week study plan", prompt: "Turn the videos above into a 1-week study plan with about 30 minutes per day." },
      { slug: "deep-research", label: "Go deeper on the topic", prompt: "Research the topic of these videos in more depth and cite sources." },
    ],
  },
  "clinical-research": {
    value: "Searches published research and trial registries, for learning about studies (not for personal advice).",
    presets: [
      { title: "AI in medical imaging", prompt: "Summarize what published research says about AI tools for reading medical images. Cite journals and keep it general, not personal advice." },
      { title: "How trials are registered", prompt: "Explain how clinical trials are registered on clinicaltrials.gov, and what a reader can learn from a listing. Cite sources." },
      { title: "Study design basics", prompt: "Explain the difference between a randomized trial and an observational study, with one example of each from public literature." },
      { title: "Digital health tools", prompt: "What does recent research say about the evidence quality for wearable health trackers? Keep it general and cite sources." },
    ],
    followUps: [
      "What are the main limits of these studies?",
      "Explain the key term in plain words.",
      "Which source is the most reliable?",
    ],
    handoffs: [
      { slug: "fact-checker", label: "Fact-check a statement", prompt: "Check the main statement in the answer above against live sources: " },
    ],
  },
  "web-navigator": {
    value: "Reads live web pages by URL and compares what they say.",
    presets: [
      { title: "Compare two docs pages", prompt: "Read https://langchain-ai.github.io/langgraph/ and https://docs.crewai.com/ and compare how each describes what it is for." },
      { title: "Summarize a page", prompt: "Read https://en.wikipedia.org/wiki/Charging_station and summarize it in five bullet points." },
      { title: "Find the key facts", prompt: "Read https://en.wikipedia.org/wiki/Large_language_model and list the five most important facts for a beginner." },
      { title: "Two pages, one answer", prompt: "Read https://en.wikipedia.org/wiki/Retrieval-augmented_generation and https://en.wikipedia.org/wiki/Fine-tuning_(deep_learning) and say when you would use each." },
    ],
    followUps: [
      "What do the two pages disagree on?",
      "Which page is easier for a beginner?",
      "Pull out the three most useful links from these pages.",
    ],
    handoffs: [
      { slug: "creative-writer", label: "Write a short summary post", prompt: "Write a 100-word post summarizing what the pages above say." },
    ],
  },
};

export function getStudioConfig(slug: string): StudioConfig {
  return CONFIGS[slug] ?? GENERIC;
}

/** First three presets, used as Chat's starter prompts for that agent. */
export function chatStarters(slug: string): Preset[] {
  return getStudioConfig(slug).presets.slice(0, 3);
}

/** Plain-words tool names for the header chips. */
const TOOL_WORDS: Record<string, string> = {
  web_search: "Searches the web",
  fetch_url: "Reads web pages",
  search_documents: "Searches your documents",
  sql_query: "Queries a demo database",
  send_slack: "Posts to Slack",
  push_to_crm: "Files notes to a CRM",
  youtube_search: "Searches YouTube",
  youtube_video: "Reads YouTube videos",
};

export function toolWords(tool: string): string {
  return TOOL_WORDS[tool] ?? tool.replace(/_/g, " ");
}
