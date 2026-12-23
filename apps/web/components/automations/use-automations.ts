"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { absoluteApiUrl, loadPublicConfig } from "@/lib/public-config";

import { setScheduleEnabled } from "./actions";
import type { ScheduleInfo } from "./info";
import { cleanSchedules, cleanWebhooks, type ScheduledRun, type Webhook } from "./types";

export const OFFLINE_NOTE =
  "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";
export const BUSY_NOTE = "The service is busy. Try again in a minute.";

/** Loads schedules, webhooks and the server's limits once, and keeps them fresh after changes. */
export function useAutomations() {
  // null = still loading, [] = loaded and empty. They look different on purpose.
  const [schedules, setSchedules] = useState<ScheduledRun[] | null>(null);
  const [webhooks, setWebhooks] = useState<Webhook[] | null>(null);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [hookError, setHookError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [demo, setDemo] = useState(false);
  // null = unknown (older server answers 404, or the request failed).
  const [info, setInfo] = useState<ScheduleInfo | null>(null);

  // Every refresh gets a number; only the newest answer is used, so a slow old one
  // can never overwrite a newer state (a toggle or a delete bumps it as well).
  const scheduleSeq = useRef(0);
  const togglesPending = useRef(0);

  const refreshSchedules = useCallback(async () => {
    const mine = ++scheduleSeq.current;
    try {
      const res = await apiFetch("/api/v1/schedules");
      if (res.ok) {
        const list = cleanSchedules(await res.json().catch(() => []));
        if (mine !== scheduleSeq.current) return;
        setSchedules(list);
        setSchedError(null);
      } else if (mine === scheduleSeq.current) {
        setSchedError(res.status === 429 ? BUSY_NOTE : OFFLINE_NOTE);
      }
    } catch {
      if (mine === scheduleSeq.current) setSchedError(OFFLINE_NOTE);
    }
  }, []);

  const refreshWebhooks = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/webhooks");
      if (res.ok) {
        setWebhooks(cleanWebhooks(await res.json().catch(() => [])));
        setHookError(null);
      } else {
        setHookError(res.status === 429 ? BUSY_NOTE : OFFLINE_NOTE);
      }
    } catch {
      setHookError(OFFLINE_NOTE);
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount idiom: state is only set after the awaited request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshSchedules();
    void refreshWebhooks();
    apiFetch("/api/v1/schedules/info")
      .then(async (res) => setInfo(res.ok ? ((await res.json().catch(() => null)) as ScheduleInfo | null) : null))
      .catch(() => setInfo(null));
    loadPublicConfig().then((cfg) => {
      setOrigin(absoluteApiUrl(cfg.apiUrl));
      setDemo(cfg.demoLogin);
    });
  }, [refreshSchedules, refreshWebhooks]);

  /** Flips the switch at once, asks the server, and puts it back with a message if the server says no. */
  const toggle = useCallback(
    async (id: string, enabled: boolean): Promise<string | null> => {
      togglesPending.current += 1;
      scheduleSeq.current += 1; // answers of refreshes that started earlier are now stale
      setSchedules((list) => list && list.map((s) => (s.id === id ? { ...s, enabled } : s)));
      let result: Awaited<ReturnType<typeof setScheduleEnabled>>;
      try {
        result = await setScheduleEnabled(id, enabled);
      } finally {
        togglesPending.current -= 1;
      }
      if (result.ok) {
        // Refresh only when no other switch is still waiting for its answer.
        if (togglesPending.current === 0) void refreshSchedules();
        return null;
      }
      // Roll back only the job that failed.
      setSchedules((list) => list && list.map((s) => (s.id === id ? { ...s, enabled: !enabled } : s)));
      return result.message;
    },
    [refreshSchedules],
  );

  /** The row goes at once when the server said yes; the refresh only confirms it. */
  const removeSchedule = useCallback(
    (id: string) => {
      scheduleSeq.current += 1;
      setSchedules((list) => list && list.filter((s) => s.id !== id));
      void refreshSchedules();
    },
    [refreshSchedules],
  );

  const removeWebhook = useCallback(
    (id: string) => {
      setWebhooks((list) => list && list.filter((w) => w.id !== id));
      void refreshWebhooks();
    },
    [refreshWebhooks],
  );

  return {
    schedules,
    webhooks,
    schedError,
    hookError,
    origin,
    demo,
    info,
    refreshSchedules,
    refreshWebhooks,
    toggle,
    removeSchedule,
    removeWebhook,
  };
}
