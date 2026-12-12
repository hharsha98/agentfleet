// Plain-words view of one agent step, shared by the Chat steps strip and the
// Studio timeline. Pure functions: easy to test, no React.

import type { IconName } from "@/components/landing/icons";
import { formatDuration, toolKind, type ToolKind } from "@/components/studio/tool-meta";

/** The few Step fields these helpers read (Studio's Step satisfies this). */
export type ViewStep = {
  kind: "tool" | "notice" | "write" | "guard";
  tool?: string;
  label: string;
  status: "running" | "done" | "failed";
  startedAt: number;
  endedAt?: number;
  summary?: string;
  preview?: string;
};

const KIND_ICON: Record<ToolKind, IconName> = {
  youtube: "play",
  search: "search",
  page: "globe",
  docs: "file-text",
  sql: "database",
  other: "plug",
};

export function stepIcon(step: ViewStep): IconName {
  if (step.kind === "write") return "sparkle";
  if (step.kind === "notice" || step.kind === "guard") return "activity";
  if (step.tool === "send_slack") return "send";
  return KIND_ICON[toolKind(step.tool ?? "")];
}

/** The Slack tool answers "Slack is not configured..." on this demo. */
export function isSlackPreview(step: ViewStep): boolean {
  return (
    step.tool === "send_slack" &&
    step.status !== "running" &&
    (step.preview ?? "").trim().startsWith("Slack is not configured")
  );
}

export function stepLabel(step: ViewStep): string {
  return isSlackPreview(step) ? "Slack preview (not sent on this demo)" : step.label;
}

export function stepSummary(step: ViewStep): string | undefined {
  if (isSlackPreview(step)) return "Nothing was posted. This shows what the message would have said.";
  return step.summary;
}

/** Real elapsed time of a step. While it runs, `nowMs` is the run's clock. */
export function stepDuration(step: ViewStep, nowMs?: number): string | null {
  if (step.kind !== "tool") return null;
  if (step.endedAt !== undefined) {
    // Saved runs have no timing (startedAt and endedAt are both unknown).
    if (step.endedAt <= 0) return null;
    return formatDuration(step.endedAt - step.startedAt);
  }
  if (step.status === "running" && nowMs !== undefined) {
    return formatDuration(Math.max(0, nowMs - step.startedAt));
  }
  return null;
}

export function statusWord(step: ViewStep): string {
  return step.status === "running" ? "Working" : step.status === "failed" ? "Failed" : "Done";
}
