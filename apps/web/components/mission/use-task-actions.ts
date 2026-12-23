"use client";

// Approve a step that waits for you, or put a failed / parked / finished step
// back in the queue. The re-queue is optimistic: the card moves at once and is
// put back if the server says no.

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { limitMessage } from "@/components/dash/format";
import type { Task } from "@/components/workflow/types";
import { apiFetch } from "@/lib/api";

import { RETRY_TARGET } from "./board-config";
import type { MissionRun, MissionTask } from "./helpers";

export function useTaskActions({
  runId,
  tasks,
  readOnly,
  setDetail,
  restartPolling,
}: {
  runId: string | null;
  tasks: MissionTask[];
  /** True while a recording is replayed: nothing may act. */
  readOnly: boolean;
  setDetail: Dispatch<SetStateAction<MissionRun | null>>;
  restartPolling: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  // Several buttons can be busy at once, so this is a set of ids.
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const markBusy = useCallback((id: string) => setPending((s) => new Set(s).add(id)), []);
  const markFree = useCallback(
    (id: string) =>
      setPending((s) => {
        if (!s.has(id)) return s;
        const next = new Set(s);
        next.delete(id);
        return next;
      }),
    [],
  );

  // The mission that is open right now; an answer for another one is dropped.
  const openRunRef = useRef(runId);
  useEffect(() => {
    openRunRef.current = runId;
  }, [runId]);

  const refetch = useCallback(async () => {
    if (!runId) return;
    const res = await apiFetch(`/api/v1/runs/${runId}`);
    if (res.ok) {
      const body = await res.json();
      if (openRunRef.current === runId) setDetail(body);
    }
    // A finished run goes back to running after an action: restart polling.
    restartPolling();
  }, [runId, setDetail, restartPolling]);

  const approve = useCallback(
    async (taskId: string) => {
      if (!runId || readOnly) return;
      setError(null);
      markBusy(taskId);
      try {
        const res = await apiFetch(`/api/v1/runs/${runId}/tasks/${taskId}/approve`, {
          method: "POST",
        });
        if (!res.ok) setError("That did not go through. Try approving again.");
        await refetch();
      } catch {
        setError("Couldn't reach the server. Try again.");
      } finally {
        markFree(taskId);
      }
    },
    [runId, readOnly, refetch, markBusy, markFree],
  );

  // Dragging a card and the "Run again" button are the same move.
  const requeue = useCallback(
    async (taskId: string, targetStatus: Task["status"] = "todo") => {
      const task = tasks.find((t) => t.id === taskId);
      if (!runId || readOnly || !task || RETRY_TARGET[task.status] !== targetStatus) return;

      setError(null);
      markBusy(taskId);
      const prev = { status: task.status, error: task.error, needs_approval: task.needs_approval };
      const patch = (fn: (t: MissionTask) => MissionTask) =>
        setDetail((d) => (d ? { ...d, tasks: (d.tasks ?? []).map((t) => (t.id === taskId ? fn(t) : t)) } : d));

      patch((t) => ({ ...t, status: targetStatus, error: null, needs_approval: false }));

      try {
        let ok = false;
        let message = "That move isn't allowed.";
        try {
          const res = await apiFetch(`/api/v1/runs/${runId}/tasks/${taskId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: targetStatus }),
          });
          ok = res.ok;
          if (!res.ok) {
            try {
              const body = await res.json();
              const limit = limitMessage(res.status, body?.detail, res.headers.get("Retry-After"));
              if (limit) message = limit;
              else if (typeof body?.detail === "string") message = body.detail;
            } catch {
              /* non-JSON error body: keep the generic message */
            }
          }
        } catch {
          message = "Couldn't reach the server. Try again.";
        }

        if (!ok) {
          setError(message);
          patch((t) => ({ ...t, ...prev }));
          return;
        }
        await refetch();
      } finally {
        markFree(taskId);
      }
    },
    [runId, readOnly, tasks, setDetail, refetch, markBusy, markFree],
  );

  return { approve, requeue, error, clearError: () => setError(null), pending };
}
