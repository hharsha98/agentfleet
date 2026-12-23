// Small text helpers for how a reply names its model and its cost. Pure.

import { spokenDuration } from "@/components/studio/stage-model";
import type { ChatUsage } from "@/lib/chat-stream";
import { cutText, encodeText } from "@/lib/text-cut";

export type ReplyFacts = { seconds: string | null; read: string | null; wrote: string | null; cost: string | null };

/** What a reply took, ready for a sentence. Anything the server did not report stays null. */
export function replyFacts(usage: ChatUsage | undefined): ReplyFacts {
  const count = (n: unknown) => (typeof n === "number" && n >= 0 ? n.toLocaleString("en-US") : null);
  const cost = usage?.cost_usd;
  return {
    seconds: typeof usage?.latency_ms === "number" ? spokenDuration(usage.latency_ms) : null,
    read: count(usage?.tokens_in),
    wrote: count(usage?.tokens_out),
    // A price that rounds to nothing is left out instead of shown as $0.0000.
    cost: typeof cost === "number" && cost >= 0.00005 ? `$${cost.toFixed(4)}` : null,
  };
}

/** Prefill text for handing a finished answer to another agent. */
export function buildHandoffPrompt(prompt: string, answer: string): string {
  const context = cutText(answer.trim(), 1200);
  return context ? `${prompt}\n\nHere is the result to work from:\n${context}` : prompt;
}

/** The "Repeat weekly" link for an agent and the question that was asked. */
export function weeklyHref(agentSlug: string, prompt: string): string {
  return `/automations?agent=${encodeURIComponent(agentSlug)}&prompt=${encodeText(prompt, 600)}`;
}
