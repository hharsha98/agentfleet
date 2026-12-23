// The seventeen built-in agents, slug and name as in apps/api/scripts/seed_agents.py.
// The one line under each name is NOT stored here: it comes from softLineFor
// (lib/studio-copy.ts), the same words the Agents page shows.

import { AGENT_GROUPS, agentGroup, type AgentGroup } from "@/lib/studio-presets";
import { softLineFor } from "@/lib/studio-copy";

export type RosterAgent = { slug: string; name: string };

export const ROSTER: readonly RosterAgent[] = [
  { slug: "orchestrator", name: "Orchestrator" },
  { slug: "deep-research", name: "Deep Research" },
  { slug: "creative-writer", name: "Creative Writer" },
  { slug: "system-architect", name: "System Architect" },
  { slug: "sql-analytics", name: "SQL Analytics" },
  { slug: "competitor-monitor", name: "Competitor Monitor" },
  { slug: "meeting-notes", name: "Meeting Notes to CRM" },
  { slug: "outreach", name: "Outreach Writer" },
  { slug: "fact-checker", name: "Fact Checker" },
  { slug: "data-analyst", name: "Data Analyst" },
  { slug: "market-intelligence", name: "Market Intelligence" },
  { slug: "patent-scout", name: "Patent Scout" },
  { slug: "code-reviewer", name: "Code Reviewer" },
  { slug: "resume-builder", name: "Resume Builder" },
  { slug: "youtube-research", name: "YouTube Research" },
  { slug: "clinical-research", name: "Clinical Research" },
  { slug: "web-navigator", name: "Web Navigator" },
];

export type RosterGroup = { label: AgentGroup; agents: (RosterAgent & { line: string })[] };

/** The agents in the same groups, in the same order, as the Agents page. */
export function rosterGroups(): RosterGroup[] {
  return AGENT_GROUPS.map((label) => ({
    label,
    agents: ROSTER.filter((a) => agentGroup(a.slug) === label).map((a) => ({
      ...a,
      line: softLineFor(a.slug),
    })),
  })).filter((g) => g.agents.length > 0);
}
