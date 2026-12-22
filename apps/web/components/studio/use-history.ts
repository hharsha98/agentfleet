"use client";

// The list of this agent's past conversations. It reloads whenever `refreshKey`
// changes (a run finished). "Not there" (an older server) and "could not load"
// are different answers, so the page can hide one and offer a retry for the other.

import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

import type { HistoryItem } from "./history-model";

export type HistoryStatus = "loading" | "ready" | "failed" | "unavailable";

export function useHistory(agentId: string, refreshKey: string) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [status, setStatus] = useState<HistoryStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/v1/conversations?agent_id=${encodeURIComponent(agentId)}&limit=50`);
        if (cancelled) return;
        if (res.status === 404 || res.status === 405) {
          setStatus("unavailable");
          return;
        }
        if (!res.ok) {
          setStatus("failed");
          return;
        }
        const data = (await res.json()) as unknown;
        if (cancelled) return;
        setItems(Array.isArray(data) ? (data as HistoryItem[]) : []);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agentId, refreshKey, attempt]);

  const reload = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  return { items, status, reload };
}
