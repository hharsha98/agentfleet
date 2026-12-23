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
  const text = category === "ops" ? "Everyday work" : category.replace(/[-_]/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Other";
}

const EXAMPLES: Record<string, [string, string]> = {
  "seo-auditor": [
    "Check https://www.python.org/about/ and list the five most useful fixes so more people find it on Google.",
    "What should a page about EV charging costs contain to be found on Google? Look at the top results and give me a checklist.",
  ],
  "meeting-summarizer": [
    "Turn these notes into decisions, to-dos with owners, and open questions: Launch moves to 14 January. Sam sends the new price list by Wednesday. Priya books the venue. Nobody knows yet who pays for the demo hardware.",
    "Write a three-line recap for people who missed it: Good this month: releases are faster. Bad: reviews come too late. We try one review hour every day at 11 for two weeks.",
  ],
  "bug-triager": [
    "Triage this bug: the app crashes when saving a draft on Android 14 after the latest update.",
    "Sort these by how bad they are and say who should look at each: 1) The login button is cut off on small phones. 2) Invoices show the wrong tax. 3) There is a typo in the menu.",
  ],
  "cold-email-writer": [
    "Write a short first email to the head of operations at an EV charging company about a tool that predicts busy chargers.",
    "Write three subject lines and a 90-word email to a founder I met at a conference last week.",
  ],
  "sql-explainer": [
    "Explain this query in plain English: SELECT region, SUM(total) FROM orders GROUP BY region;",
    "What is slow about this query, and what is a faster version? SELECT * FROM orders WHERE YEAR(created_at) = 2026;",
  ],
  "competitor-snapshot": [
    "Give me a one-page snapshot of the EV charging network Ionity: what they offer and how they price it.",
    "Compare Ionity and Fastned: prices, strengths and weaknesses.",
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

/** A short, made-up example answer, shown with a "Sample" label. Nothing here is a real run. */
const SAMPLES: Record<string, { question: string; answer: string }> = {
  "seo-auditor": {
    question: "Audit the SEO of our pricing page.",
    answer:
      "Three quick wins: the page title is 78 characters and gets cut off in search, two images have no description text, and nothing links to the pricing page from the blog.",
  },
  "meeting-summarizer": {
    question: "Summarise these notes from Monday's call.",
    answer:
      "Decided: launch moves to 14 Jan. Actions: Sam sends the new price list by Wednesday, Priya books the venue. Still open: who pays for the demo hardware.",
  },
  "bug-triager": {
    question: "The app crashes when saving a draft on Android 14.",
    answer:
      "Severity: high, it loses the user's work. Likely area: the save step after the last update. Suggested owner: the mobile team. Ask for the crash log and the phone model.",
  },
  "cold-email-writer": {
    question: "A first email to an operations lead at a charging network.",
    answer:
      "Subject: One idea for your busiest chargers. Hi Maria, I noticed your sites fill up on Friday evenings. We help teams spot that a week early. Worth a 15 minute call?",
  },
  "sql-explainer": {
    question: "Explain: SELECT region, SUM(total) FROM orders GROUP BY region;",
    answer: "It adds up the order totals for each region and gives one row per region, so you can see which region sells the most.",
  },
  "competitor-snapshot": {
    question: "Give me a snapshot of a large charging network.",
    answer:
      "They run mostly fast chargers along motorways, charge a higher price per kWh without a plan, and are strongest on coverage and weakest on price for everyday users.",
  },
};

export function sampleFor(t: Pick<Template, "slug" | "name">): { question: string; answer: string } {
  return (
    SAMPLES[t.slug] ?? {
      question: examplesFor(t)[0],
      answer: `${t.name} replies with a short, structured answer you can edit. Add it to your fleet to see a real one.`,
    }
  );
}

/** Tools that need an account or key before they work. */
export function needsSetup(tool: string): boolean {
  return /slack|github|gmail|email|calendar|mcp|jira|notion/i.test(tool);
}
