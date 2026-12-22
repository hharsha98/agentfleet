"use client";

// The few real numbers Home shows: the newest missions and chats, and today's
// use of the shared allowance. Each one is loaded on its own and may be
// missing (offline, rate limited, an older server): the page then simply
// leaves that part out. Nothing here is ever invented.

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

import { allowancePercent, type RecentChat, type RecentRun } from "./logic";

export type HomeData = {
  runs: RecentRun[] | null;
  chats: RecentChat[] | null;
  /** Percent of the shared daily allowance used today, or null when unknown. */
  percent: number | null;
  loaded: boolean;
};

async function getJson(path: string): Promise<unknown> {
  try {
    const res = await apiFetch(path);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function list<T>(value: unknown, ok: (v: Record<string, unknown>) => boolean): T[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((v): v is T => !!v && typeof v === "object" && ok(v as Record<string, unknown>));
}

export function useHomeData(): HomeData {
  const [data, setData] = useState<HomeData>({ runs: null, chats: null, percent: null, loaded: false });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [runsRaw, chatsRaw, usageRaw, budgetsRaw] = await Promise.all([
        getJson("/api/v1/runs?limit=30"),
        getJson("/api/v1/conversations?limit=12"),
        getJson("/api/v1/usage/summary"),
        getJson("/api/v1/budgets"),
      ]);
      if (cancelled) return;
      const runs = list<RecentRun>(runsRaw, (v) => typeof v.id === "string" && typeof v.goal === "string");
      const chats = list<RecentChat>(chatsRaw, (v) => typeof v.id === "string" && typeof v.created_at === "string");

      let percent: number | null = null;
      const tokens = (usageRaw as { today?: { tokens?: unknown } } | null)?.today?.tokens;
      const budgets = list<{ agent_id: string | null; daily_token_limit: number | null }>(budgetsRaw, () => true);
      const global = budgets?.find((b) => b.agent_id === null);
      if (typeof tokens === "number" && global?.daily_token_limit) {
        percent = allowancePercent(tokens, global.daily_token_limit);
      }
      setData({ runs, chats, percent, loaded: true });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return data;
}
