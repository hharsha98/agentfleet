"use client";

// The mission list and the one open mission: loading, polling, selection.
// Moved out of app/(app)/missions/page.tsx; polling and back-off behave as before,
// except that the list (up to 200 runs) is now refreshed at most every 15 seconds
// while a mission is open.

import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";

import { pollDelayFor, type MissionRun } from "./helpers";
import { summarizeRun, type RunSummary } from "./history-logic";

// A few polls in a row that fail before the board says so (a single blip is
// retried quietly, a real outage is not hidden behind an endless skeleton).
const FAILED_POLLS_BEFORE_MESSAGE = 3;
export const LIST_REFRESH_MS = 15_000;

export function useMissions() {
  const [runs, setRuns] = useState<MissionRun[]>([]);
  // false until the first list response (or failure) is in: until then the
  // history shows skeletons instead of a fake "no missions".
  const [runsLoaded, setRunsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<MissionRun | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  // Bumped after approve / re-queue so the poll loop restarts even when the
  // run had already reached a terminal status and polling had stopped.
  const [pollNonce, setPollNonce] = useState(0);
  // What the list endpoint cannot tell us (duration, agents), remembered for
  // every mission whose board has been opened.
  const [summaries, setSummaries] = useState<Record<string, RunSummary>>({});
  const lastListAt = useRef(0);

  /** `force` skips the 15 second limit (after a launch, or when History opens). */
  const refreshRuns = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastListAt.current < LIST_REFRESH_MS) return;
    lastListAt.current = now;
    try {
      // limit=200 (the API's max): the history groups and counts runs, and at
      // the default page size of 20 it would silently undercount.
      const res = await apiFetch("/api/v1/runs?limit=200");
      if (res.ok) {
        const body = await res.json();
        setRuns(Array.isArray(body) ? body : []);
        setLoadError(null);
      } else if (res.status === 429 || res.status === 503) {
        setLoadError("The server is busy. Try again in a minute.");
      } else {
        setLoadError(`The mission list could not load (error ${res.status}).`);
      }
    } catch {
      setLoadError("The mission list could not load. Check the connection.");
    } finally {
      setRunsLoaded(true);
    }
  }, []);

  useEffect(() => {
    // refreshRuns() only sets state after `await apiFetch(...)` resolves:
    // this is the fetch-on-mount idiom, not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshRuns(true);
  }, [refreshRuns]);

  // Poll the selected run. Fast while it is planning/running, slow while it
  // waits for a human, and it stops for every terminal status.
  useEffect(() => {
    if (!selected) return;
    const runId = selected;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastStatus: string | null = null;
    let failures = 0;
    async function tick() {
      let next: number | null = 3000;
      let failure: string | null = null;
      try {
        const res = await apiFetch(`/api/v1/runs/${encodeURIComponent(runId)}`);
        if (cancelled) return;
        // 422 means the id is not a real id at all: same as not found.
        if (res.status === 404 || res.status === 422) {
          setDetailError("We couldn't find that mission. It may have been deleted.");
          return;
        }
        if (res.ok) {
          const r: MissionRun = await res.json();
          if (cancelled) return;
          failures = 0;
          setDetail(r);
          setDetailError(null);
          setSummaries((prev) => ({ ...prev, [r.id]: summarizeRun(r) }));
          if (lastStatus !== null && r.status !== lastStatus) void refreshRuns();
          lastStatus = r.status;
          next = pollDelayFor(r.status);
        } else {
          failure =
            res.status === 429 || res.status === 503
              ? "The server is busy. Try again in a minute."
              : "We couldn't load this mission right now.";
        }
      } catch {
        failure = "We couldn't load this mission. Check the connection.";
      }
      if (failure) {
        failures += 1;
        // A single blip retries quietly. Several in a row get said out loud,
        // and the loop keeps trying, so the message clears by itself.
        if (failures >= FAILED_POLLS_BEFORE_MESSAGE) setDetailError(failure);
      }
      if (!cancelled && next !== null) timer = setTimeout(tick, next);
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [selected, pollNonce, refreshRuns]);

  const select = useCallback((id: string) => {
    setSelected(id);
    // Same mission again: keep what we have and restart the poll loop (a finished
    // run's loop has stopped, so nothing else would ever refill the board).
    setDetail((d) => (d?.id === id ? d : null));
    setDetailError(null);
    setPollNonce((n) => n + 1);
  }, []);

  const close = useCallback(() => {
    setSelected(null);
    setDetail(null);
    setDetailError(null);
  }, []);

  const restartPolling = useCallback(() => setPollNonce((n) => n + 1), []);

  return {
    runs,
    runsLoaded,
    loadError,
    refreshRuns,
    selected,
    detail,
    setDetail,
    detailError,
    clearDetailError: () => setDetailError(null),
    summaries,
    select,
    close,
    restartPolling,
  };
}
