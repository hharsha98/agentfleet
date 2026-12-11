// Small text helpers for how a reply names its model and its cost. Pure.

import type { ChatUsage } from "@/lib/chat-stream";

/**
 * An agent's configured model is the alias `auto/best-chat`. The server then
 * answers with a chain of free models, so the alias is described honestly.
 */
export function modelText(model: string | undefined | null): string {
  const m = (model ?? "").trim();
  if (!m) return "Free models (switches automatically)";
  if (m === "auto/best-chat" || m.startsWith("auto/")) return "Free models (switches automatically)";
  return m;
}

/** The usage items under a reply. The first keeps the `↑in ↓out tok` shape that e2e reads. */
export function usageParts(usage: ChatUsage | undefined): string[] {
  if (!usage) return [];
  const parts: string[] = [];
  if (typeof usage.tokens_in === "number" || typeof usage.tokens_out === "number") {
    parts.push(`↑${usage.tokens_in ?? 0} ↓${usage.tokens_out ?? 0} tok`);
  }
  if (typeof usage.latency_ms === "number") parts.push(`${Math.round(usage.latency_ms)}ms`);
  if (typeof usage.cost_usd === "number") parts.push(`$${usage.cost_usd.toFixed(4)}`);
  return parts;
}

/** The same items as one line of text, separated by commas. */
export function usageLine(usage: ChatUsage | undefined): string | null {
  const parts = usageParts(usage);
  return parts.length ? parts.join(", ") : null;
}

/** Prefill text for handing a finished answer to another agent. */
export function buildHandoffPrompt(prompt: string, answer: string): string {
  const context = answer.trim().slice(0, 1200);
  return context ? `${prompt}\n\nHere is the result to work from:\n${context}` : prompt;
}
