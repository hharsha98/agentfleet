// Display facts and small pure logic for the Templates gallery. No React.

import type { Hue, IconName } from "@/components/landing/icons";
import { detailText } from "@/components/dash/format";

export type Template = {
  slug: string;
  name: string;
  description: string;
  system_prompt: string;
  tools: string[];
  category: string;
};

/** Keeps only well-formed catalog items so odd data never crashes the page. */
export function cleanTemplates(data: unknown): Template[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x) => x && typeof x.slug === "string" && typeof x.name === "string")
    .map((x) => ({
      slug: x.slug,
      name: x.name,
      description: typeof x.description === "string" ? x.description : "",
      system_prompt: typeof x.system_prompt === "string" ? x.system_prompt : "",
      tools: Array.isArray(x.tools) ? x.tools.filter((t: unknown): t is string => typeof t === "string") : [],
      category: typeof x.category === "string" && x.category ? x.category : "other",
    }));
}

type Look = { icon: IconName; hue: Hue };

const BY_SLUG: Record<string, Look> = {
  "seo-auditor": { icon: "search", hue: "blue" },
  "meeting-summarizer": { icon: "clipboard-list", hue: "amber" },
  "bug-triager": { icon: "list-checks", hue: "red" },
  "cold-email-writer": { icon: "mail", hue: "violet" },
  "sql-explainer": { icon: "database", hue: "green" },
  "competitor-snapshot": { icon: "radar", hue: "cyan" },
};

const BY_CATEGORY: Record<string, Look> = {
  research: { icon: "search", hue: "blue" },
  writing: { icon: "file-text", hue: "violet" },
  ops: { icon: "workflow", hue: "amber" },
};

export function lookFor(t: Pick<Template, "slug" | "category">): Look {
  return BY_SLUG[t.slug] ?? BY_CATEGORY[t.category] ?? { icon: "bot", hue: "blue" };
}

export function categoryLabel(category: string): string {
  const text = category.replace(/[-_]/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Other";
}

const EXAMPLES: Record<string, [string, string]> = {
  "seo-auditor": [
    "Audit the SEO of https://example.com/pricing and list the top 5 fixes.",
    "Compare our blog post about EV charging costs with the top 3 search results and show what is missing.",
  ],
  "meeting-summarizer": [
    "Turn these meeting notes into decisions, action items with owners, and open questions: [paste notes]",
    "Write a five-line recap of this call for people who missed it: [paste transcript]",
  ],
  "bug-triager": [
    "Triage this bug: the app crashes when saving a draft on Android 14 after the latest update.",
    "Sort these five bug reports by severity and say who should look at each: [paste reports]",
  ],
  "cold-email-writer": [
    "Write a short cold email to the head of operations at a mid-size EV charging company about a fleet analytics tool.",
    "Write three subject lines and a 90-word email for a founder I met at a conference.",
  ],
  "sql-explainer": [
    "Explain this query in plain English: SELECT region, SUM(total) FROM orders GROUP BY region;",
    "Find what is wrong with this query and suggest a faster version: [paste query]",
  ],
  "competitor-snapshot": [
    "Give me a one-page snapshot of a well-known EV charging network: what they offer and how they price it.",
    "Compare two competitors in EV charging: pricing, strengths and weaknesses.",
  ],
};

export function examplesFor(t: Pick<Template, "slug" | "name">): [string, string] {
  return (
    EXAMPLES[t.slug] ?? [
      `Show me what ${t.name} can do with a small, real example.`,
      `Give ${t.name} a task from your own work and compare the result with how you would do it.`,
    ]
  );
}

export type InstallOutcome =
  | { kind: "ok"; agentSlug: string }
  | { kind: "exists"; agentSlug: string; message: string }
  | { kind: "error"; message: string };

/** Turns an install response (status and parsed body) into one outcome. Handles old string details. */
export function parseInstall(status: number, body: unknown, templateSlug: string): InstallOutcome {
  const b = (body ?? {}) as { slug?: unknown; detail?: unknown };
  if (status >= 200 && status < 300) {
    return { kind: "ok", agentSlug: typeof b.slug === "string" && b.slug ? b.slug : templateSlug };
  }
  if (status === 429) return { kind: "error", message: "The service is busy. Try again in a minute." };
  const detail = b.detail;
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : undefined;
  const oldStyle = typeof detail === "string" && /already|exists|name/i.test(detail);
  if (status === 409 && (code === "already_installed" || oldStyle || typeof detail === "object")) {
    const slug =
      detail && typeof detail === "object" && typeof (detail as { slug?: unknown }).slug === "string"
        ? (detail as { slug: string }).slug
        : templateSlug;
    return { kind: "exists", agentSlug: slug, message: "Already in your fleet" };
  }
  return { kind: "error", message: detailText(detail, `Could not add this template (error ${status})`) };
}
