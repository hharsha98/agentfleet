// Moved out of missions/page.tsx (UI-6) so the workflow graph's node chips
// can format an agent slug ("deep-research") into a display name ("Deep
// Research") identically to the board's TaskCard chip — imported back into
// missions/page.tsx. No behavior change.

// Words that plain capitalisation gets wrong ("Youtube", "Seo", "Sql").
const SPECIAL_WORDS: Record<string, string> = {
  youtube: "YouTube",
  seo: "SEO",
  sql: "SQL",
  crm: "CRM",
  api: "API",
  mcp: "MCP",
  ai: "AI",
};

export function agentDisplayName(slug: string): string {
  return slug
    .split("-")
    .map((w) => SPECIAL_WORDS[w] ?? (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}
