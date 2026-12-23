"use client";

// Start a mission from a goal text. One place for "busy", the error message and
// the retry, so every button that launches (composer, recipes, quick starts,
// "Run again") behaves the same.

import { useCallback, useRef, useState } from "react";

import { limitMessage } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";
import { remember } from "@/lib/trail";

import { launchErrorMessage } from "./helpers";

export function useLaunch(onCreated: (runId: string, goal: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastGoal = useRef("");

  const launch = useCallback(
    async (text: string) => {
      const goal = text.trim();
      if (!goal || busy) return;
      lastGoal.current = goal;
      setBusy(true);
      setError(null);
      try {
        const res = await apiFetch("/api/v1/runs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ goal }),
        });
        if (res.ok) {
          const run = await res.json();
          remember({ kind: "mission", id: run.id, title: goal, href: `/missions?run=${encodeURIComponent(run.id)}` });
          onCreated(run.id, goal);
        } else {
          const body = await res.json().catch(() => null);
          setError(
            limitMessage(res.status, body?.detail, res.headers.get("Retry-After")) ??
              launchErrorMessage(res.status),
          );
        }
      } catch {
        setError(launchErrorMessage(null));
      } finally {
        setBusy(false);
      }
    },
    [busy, onCreated],
  );

  return {
    busy,
    error,
    launch,
    retry: () => void launch(lastGoal.current),
    dismiss: () => setError(null),
  };
}
