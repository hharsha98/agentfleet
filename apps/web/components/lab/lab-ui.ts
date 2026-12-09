// Small shared look-up tables for the Lab components. Every class name is a
// full static string so Tailwind's scanner can see it.

import { HUE_CLASSES, type Hue } from "@/components/landing/icons";

/** Stable hue per agent. "Lab" (the system itself) stays neutral. */
export const AGENT_HUE: Record<string, Hue | null> = {
  Triage: "blue",
  Writer: "violet",
  Reviewer: "cyan",
  Evaluator: "amber",
  Coach: "green",
  Lab: null,
};

export function agentChipClass(agent: string): string {
  const hue = AGENT_HUE[agent] ?? null;
  if (!hue) return "border-hairline bg-surface-2 text-muted";
  return `${HUE_CLASSES[hue].tile} ${HUE_CLASSES[hue].icon}`;
}

/** Text colour per agent, for small inline labels. */
export const AGENT_TEXT: Record<string, string> = {
  Triage: "text-hue-blue",
  Writer: "text-hue-violet",
  Reviewer: "text-hue-cyan",
  Evaluator: "text-hue-amber",
  Coach: "text-hue-green",
  Lab: "text-muted",
};

export const STATUS_LABEL: Record<string, string> = {
  champion: "Champion",
  candidate: "Candidate",
  rejected: "Rejected",
  retired: "Retired",
};

export const STATUS_PILL: Record<string, string> = {
  champion: "border-hue-green/30 bg-hue-green/10 text-hue-green",
  candidate: "border-hue-blue/30 bg-hue-blue/10 text-hue-blue",
  rejected: "border-hue-red/30 bg-hue-red/10 text-hue-red",
  retired: "border-hairline bg-surface-2 text-muted",
};

export const VERDICT_LABEL: Record<string, string> = {
  recommended: "Recommended",
  overfit_warning: "Overfit warning",
  no_gain: "No real gain",
  failed: "Cycle failed",
};

export const VERDICT_PILL: Record<string, string> = {
  recommended: "border-hue-green/30 bg-hue-green/10 text-hue-green",
  overfit_warning: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  no_gain: "border-hairline bg-surface-2 text-muted",
  failed: "border-hue-red/30 bg-hue-red/10 text-hue-red",
};

/** Shared primary / secondary button looks (all at least 40px tall). */
export const BTN_PRIMARY =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40";

export const BTN_SECONDARY =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-hairline bg-surface-2 px-4 text-sm font-medium text-foreground transition-colors duration-200 hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40";

export const BTN_LINK =
  "inline-flex min-h-10 cursor-pointer items-center text-xs text-muted underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40";
