"use client";

// This agent's past runs. The panel hides quietly when the history endpoint
// does not exist (an older API). Any other failure says so in plain words and
// offers Retry, so "empty" and "could not load" never look the same.

import { useCallback, useEffect, useState } from "react";

import { Button, Skeleton, StatusPill } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { apiFetch } from "@/lib/api";

import { relativeTime } from "./tool-meta";

type HistoryItem = {
  id: string;
  title?: string;
  created_at?: string;
  preview?: string;
  message_count?: number;
  answered?: boolean;
  /** Seeded demo conversation (title starts with "[demo]"). */
  sample?: boolean;
};

/** The first line of a history row, without the "[demo]" marker. */
export function historyTitle(it: Pick<HistoryItem, "preview" | "title">): string {
  const raw = (it.preview || it.title || "").trim();
  return raw.replace(/^\[demo\]\s*/i, "") || "Untitled run";
}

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
  const [failed, setFailed] = useState(false);
  const [openError, setOpenError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(
          `/api/v1/conversations?agent_id=${encodeURIComponent(agentId)}&limit=20`,
        );
        if (cancelled) return;
        if (res.status === 404 || res.status === 405) {
          setUnavailable(true);
          return;
        }
        if (!res.ok) {
          setFailed(true);
          return;
        }
        const data = (await res.json()) as unknown;
        if (cancelled) return;
        setItems(Array.isArray(data) ? (data as HistoryItem[]) : []);
        setFailed(false);
        setUnavailable(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agentId, refreshKey, attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setItems(null);
    setAttempt((n) => n + 1);
  }, []);

  if (unavailable) return null;

  if (failed && items === null) {
    return (
      <div role="alert" className="rounded-lg border border-hue-amber/30 bg-hue-amber/10 p-3">
        <p className="text-sm text-foreground">We could not load your past runs just now.</p>
        <div className="mt-2">
          <Button size="sm" variant="secondary" icon="refresh" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {items === null ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading your past runs">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={48} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">
          Nothing here yet. Your finished runs with this agent will show up in this list.
        </p>
      ) : (
        <ul className="m-0 list-none space-y-1.5 p-0">
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={activeId === it.id}
                onClick={async () => {
                  setOpenError(false);
                  const ok = await onOpen(it.id);
                  if (!ok) setOpenError(true);
                }}
                className={cx(
                  "kit-t kit-focus kit-press flex min-h-12 w-full flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                  activeId === it.id ? "border-accent/60 bg-accent/10" : "border-hairline hover:border-white/20",
                )}
              >
                <span className="line-clamp-2 break-words text-sm text-foreground">{historyTitle(it)}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                  <span className="tabular-nums">{relativeTime(it.created_at)}</span>
                  {it.answered ? (
                    <StatusPill status="done" label="Answered" />
                  ) : (
                    <StatusPill status="not-run" label="No answer" />
                  )}
                  {it.sample ? <StatusPill status="sample" label="Sample" /> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {failed && items !== null ? (
        <p className="mt-2 text-xs text-hue-amber" role="status">
          The list could not refresh.{" "}
          <button type="button" onClick={retry} className="kit-focus rounded underline underline-offset-2">
            Try again
          </button>
        </p>
      ) : null}
      {openError ? (
        <p className="mt-2 text-xs text-hue-amber" role="status">
          That run could not be opened right now.
        </p>
      ) : null}
    </div>
  );
}
