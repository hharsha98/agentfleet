// Constants the mission board shares between the page, the task card and the
// legend. Moved out of app/(app)/missions/page.tsx unchanged in meaning.
import type { Hue } from "@/components/landing/icons";
import type { GlossaryKey } from "@/lib/glossary";
import type { Task } from "@/components/workflow/types";

// "muted" (superseded only) is not a real Hue: see nodes.tsx's STATUS_HUE for
// why this reuses the same bypass instead of widening the shared Hue union.
export const COLUMNS: { key: Task["status"]; label: string; hue: Hue | "muted" }[] = [
  { key: "todo", label: "To do", hue: "blue" },
  { key: "in_progress", label: "In progress", hue: "violet" },
  { key: "review", label: "Needs approval", hue: "amber" },
  { key: "done", label: "Done", hue: "green" },
  { key: "failed", label: "Failed", hue: "red" },
  // Layer 3 re-planning: the task got stuck and was replaced by a repair
  // plan. NOT a failure. Drawn only when non-empty.
  { key: "superseded", label: "Replanned", hue: "muted" },
  // Never runs (a dependency failed or was skipped first). Drawn only when
  // non-empty. Mirrored in components/workflow/nodes.tsx's STATUS_HUE.
  { key: "skipped", label: "Skipped", hue: "cyan" },
];

// Mirrors the backend's ALLOWED_TASK_TRANSITIONS (apps/api/app/routes/runs.py):
// every allowed re-queue move lands on "todo". A card is only draggable (or
// retryable) if its status is a key here. "skipped" and "superseded" have no
// entry on purpose: the backend has no transition for them.
export const RETRY_TARGET: Partial<Record<Task["status"], Task["status"]>> = {
  failed: "todo",
  review: "todo",
  done: "todo",
};

// One sentence per status for the legend. Keyed by Task["status"] so a new
// status cannot be added without TypeScript asking for a sentence here.
export const STATUS_HINT: Record<Task["status"], string> = {
  todo: "Queued. Either its turn has not come or it is waiting on another task.",
  in_progress: "An agent is working on it right now.",
  review: "Parked for you. Nothing that depends on it runs until you approve.",
  done: "Finished. The card shows what came back. The full report is above the board.",
  failed: "The agent retried, then gave up. The card says what went wrong.",
  superseded:
    "The orchestrator wrote a repair plan and moved the work to a new step. Not a failure.",
  skipped: "Never ran and never will, because something it depended on failed first.",
};

// The two statuses whose column label is also a glossary entry.
export const STATUS_TERM: Partial<Record<Task["status"], GlossaryKey>> = {
  superseded: "superseded",
  skipped: "skipped",
};

export const HUE_DOT: Record<Hue, string> = {
  blue: "bg-hue-blue",
  violet: "bg-hue-violet",
  cyan: "bg-hue-cyan",
  amber: "bg-hue-amber",
  green: "bg-hue-green",
  red: "bg-hue-red",
};

export function dotClassFor(hue: Hue | "muted"): string {
  return hue === "muted" ? "bg-muted" : HUE_DOT[hue];
}

// Literal class names so Tailwind's scanner can see them.
export const BOARD_GRID_COLS: Record<number, string> = {
  5: "md:grid-cols-5",
  6: "md:grid-cols-6",
  7: "md:grid-cols-7",
};

/** Border colour of a task card by status: state, not decoration. */
export const TASK_BORDER: Record<Task["status"], string> = {
  todo: "border-hairline",
  in_progress: "border-accent/55",
  review: "border-hue-amber/45",
  done: "border-hairline",
  failed: "border-hue-red/40",
  skipped: "border-hairline",
  superseded: "border-hairline",
};
