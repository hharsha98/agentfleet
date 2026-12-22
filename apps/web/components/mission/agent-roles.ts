/** One plain sentence per agent, for captions: what it gives you, not how it is built. */
export const AGENT_ROLES: Record<string, string> = {
  "deep-research": "Digs through many sources and keeps careful notes.",
  "web-navigator": "Opens web pages and reads them for you.",
  "creative-writer": "Turns the findings into clear writing.",
  "fact-checker": "Checks each claim against its sources.",
  "system-architect": "Sketches how the parts of a system fit together.",
  "data-analyst": "Reads the numbers and tells you what they say.",
  "sql-analytics": "Asks the database questions and brings back the answers.",
  "youtube-research": "Finds videos on a topic and reads what they cover.",
  "market-intelligence": "Maps the companies in a market and how they differ.",
  "code-reviewer": "Reads code and points out what could go wrong.",
  "meeting-summarizer": "Boils a long discussion down to what matters.",
};

export function agentRole(slug: string): string {
  return AGENT_ROLES[slug] ?? "A member of your fleet.";
}
