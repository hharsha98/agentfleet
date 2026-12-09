"use client";

// This agent's past runs. Hidden quietly when the history endpoint is not
// available (older API) or when it fails, so the page never shows an error
// for a nice-to-have panel.

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

import { relativeTime } from "./tool-meta";

type HistoryItem = {
  id: string;
  title?: string;
  created_at?: string;
  preview?: string;
  message_count?: number;
  answered?: boolean;
};

export function HistoryPanel({
  agentId,
  refreshKey,
  activeId,
  disabled,
  onOpen,
}: {
  agentId: string;
  /** Changes whenever a run finishes, so the list reloads. */
  refreshKey: string;
  activeId: string | null;
  disabled: boolean;
  onOpen: (id: string) => Promise<boolean>;
}) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [openError, setOpenError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(
          `/api/v1/conversations?agent_id=${encodeURIComponent(agentId)}&limit=20`,
        );
        if (!res.ok) {
          if (!cancelled) setUnavailable(true);
          return;
        }
        const data = (await res.json()) as unknown;
        if (!cancelled) {
          setItems(Array.isArray(data) ? (data as HistoryItem[]) : []);
          setUnavailable(false);
        }
      } catch {
        if (!cancelled) setUnavailable(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agentId, refreshKey]);

  if (unavailable) return null;

  return (
    <div>
      {items === null ? (
        <div className="space-y-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse-soft rounded-md bg-surface-2" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">
          Nothing here yet. Your finished runs with this agent will show up in this list.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={async () => {
                  setOpenError(false);
                  const ok = await onOpen(it.id);
                  if (!ok) setOpenError(true);
                }}
                className={`flex min-h-11 w-full cursor-pointer flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-left transition-colors duration-200 hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeId === it.id ? "border-accent/60 bg-accent/10" : "border-hairline"
                }`}
              >
                <span className="line-clamp-2 text-sm text-foreground">
                  {it.preview || it.title || "Untitled run"}
                </span>
                <span className="flex items-center gap-2 font-mono text-[11px] text-muted">
                  <span>{relativeTime(it.created_at)}</span>
                  <span aria-hidden>·</span>
                  <span className={it.answered ? "text-hue-green" : "text-muted"}>
                    {it.answered ? "answered" : "no answer"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {openError && (
        <p className="mt-2 text-xs text-hue-amber" role="status">
          That run could not be opened right now.
        </p>
      )}
    </div>
  );
}
