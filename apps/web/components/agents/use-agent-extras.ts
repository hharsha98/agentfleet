"use client";

// Two small extras for the spotlight: when the visitor last used each agent,
// and a saved real run for the agents that have one. Both are best-effort: a
// failed request simply means the line is not shown.

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

import { parseSample, type RecordedSample } from "./sample";

/** agent id -> ISO time of the newest chat with it (the visitor's own chats). */
export function useLastUsed(): Record<string, string> {
  const [map, setMap] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/v1/conversations?limit=50");
        if (!res.ok) return;
        const rows: unknown = await res.json().catch(() => []);
        if (!Array.isArray(rows)) return;
        const next: Record<string, string> = {};
        for (const r of rows) {
          if (!r || typeof r !== "object") continue;
          const row = r as { agent_id?: unknown; created_at?: unknown };
          if (typeof row.agent_id !== "string" || typeof row.created_at !== "string") continue;
          const seen = next[row.agent_id];
          if (!seen || Date.parse(row.created_at) > Date.parse(seen)) next[row.agent_id] = row.created_at;
        }
        if (!cancelled) setMap(next);
      } catch {
        // No "last used" line, nothing else changes.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return map;
}

let indexCache: Promise<string[]> | null = null;
const sampleCache = new Map<string, Promise<RecordedSample | null>>();

function loadIndex(): Promise<string[]> {
  indexCache ??= fetch("/recorded/studio/index.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : []))
    .then((v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []))
    .catch(() => []);
  return indexCache;
}

function loadSample(slug: string): Promise<RecordedSample | null> {
  let p = sampleCache.get(slug);
  if (!p) {
    p = loadIndex().then(async (slugs) => {
      if (!slugs.includes(slug)) return null;
      try {
        const res = await fetch(`/recorded/studio/${slug}.json`, { cache: "no-store" });
        return res.ok ? parseSample(await res.json()) : null;
      } catch {
        return null;
      }
    });
    sampleCache.set(slug, p);
  }
  return p;
}

/** The saved run for this agent, or null (also while loading). */
export function useRecordedSample(slug: string | null): RecordedSample | null {
  const [state, setState] = useState<{ slug: string; sample: RecordedSample | null } | null>(null);
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    void loadSample(slug).then((sample) => {
      if (!cancelled) setState({ slug, sample });
    });
    return () => {
      cancelled = true;
    };
  }, [slug]);
  return state && state.slug === slug ? state.sample : null;
}
