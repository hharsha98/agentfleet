// Constants the mission board shares between the page, the task card and the
// legend. Moved out of app/(app)/missions/page.tsx unchanged in meaning.
import type { Task } from "@/components/workflow/types";

// Mirrors the backend's ALLOWED_TASK_TRANSITIONS (apps/api/app/routes/runs.py):
// every allowed re-queue move lands on "todo". A card is only draggable (or
// retryable) if its status is a key here. "skipped" and "superseded" have no
// entry on purpose: the backend has no transition for them.
export const RETRY_TARGET: Partial<Record<Task["status"], Task["status"]>> = {
  failed: "todo",
  review: "todo",
  done: "todo",
};
