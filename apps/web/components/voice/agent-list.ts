// The agents the voice page offers: read defensively, good talkers first.

export type VoiceAgent = {
  id: string;
  slug: string;
  name: string;
  description: string;
};

// Good talkers first: short answers, little reading of tables or code.
const SUGGESTED_SLUGS = [
  "deep-research",
  "creative-writer",
  "fact-checker",
  "data-analyst",
  "system-architect",
  "web-navigator",
];

/** Read the agent list defensively: anything odd is dropped, never thrown. */
export function parseAgents(raw: unknown): VoiceAgent[] {
  if (!Array.isArray(raw)) return [];
  const out: VoiceAgent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    if (typeof a.id !== "string" || typeof a.slug !== "string" || typeof a.name !== "string") continue;
    out.push({
      id: a.id,
      slug: a.slug,
      name: a.name,
      description: typeof a.description === "string" ? a.description : "",
    });
  }
  return out;
}

/** 4 to 6 suggested agents, preferring the good talkers, filled up from the list. */
export function pickSuggested(agents: VoiceAgent[]): VoiceAgent[] {
  const bySlug = new Map(agents.map((a) => [a.slug, a]));
  const picked: VoiceAgent[] = [];
  for (const slug of SUGGESTED_SLUGS) {
    const a = bySlug.get(slug);
    if (a) picked.push(a);
  }
  for (const a of agents) {
    if (picked.length >= 4) break;
    if (!picked.includes(a)) picked.push(a);
  }
  return picked.slice(0, 6);
}
