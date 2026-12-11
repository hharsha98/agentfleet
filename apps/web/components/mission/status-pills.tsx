"use client";

import { StatusPill } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { Term } from "@/components/term";
import type { Task } from "@/components/workflow/types";

// Same amber the kit uses for its "sample" pill, for the two states the kit
// has no word for: needs a human, and done but not clean.
const AMBER_PILL =
  "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border border-hue-amber/35 bg-hue-amber/12 px-2.5 text-xs font-medium text-warn-soft";

/**
 * One pill per mission status. Reuses the kit's StatusPill wherever it has a
 * matching state, so "running", "done" and "failed" look the same everywhere.
 * `withTerm` makes the two compound words click for their glossary entry.
 */
export function RunStatusPill({
  status,
  withTerm = false,
}: {
  status: string;
  withTerm?: boolean;
}) {
  switch (status) {
    case "planning":
      return <StatusPill status="running" label="Planning" />;
    case "running":
      return <StatusPill status="running" />;
    case "done":
      return <StatusPill status="done" />;
    case "failed":
      return <StatusPill status="failed" />;
    case "awaiting_approval":
      return (
        <span className={AMBER_PILL}>
          <Icon name="lock" className="h-3.5 w-3.5" />
          {withTerm ? <Term k="awaiting_approval">Awaiting approval</Term> : "Awaiting approval"}
        </span>
      );
    case "done_with_issues":
      return (
        <span className={AMBER_PILL}>
          <Icon name="alert-triangle" className="h-3.5 w-3.5" />
          {withTerm ? <Term k="done_with_issues">Done with issues</Term> : "Done with issues"}
        </span>
      );
    default:
      return <StatusPill status="idle" label={status.replaceAll("_", " ") || "Unknown"} />;
  }
}

/** One pill per task status, same vocabulary as the board columns. */
export function TaskStatusPill({ status }: { status: Task["status"] }) {
  switch (status) {
    case "todo":
      return <StatusPill status="queued" label="To do" />;
    case "in_progress":
      return <StatusPill status="running" label="In progress" />;
    case "review":
      return (
        <span className={AMBER_PILL}>
          <Icon name="lock" className="h-3.5 w-3.5" />
          Needs approval
        </span>
      );
    case "done":
      return <StatusPill status="done" />;
    case "failed":
      return <StatusPill status="failed" />;
    case "skipped":
      return <StatusPill status="not-run" label="Skipped" />;
    case "superseded":
      return <StatusPill status="idle" label="Replanned" />;
    default:
      return <StatusPill status="idle" label={String(status)} />;
  }
}
