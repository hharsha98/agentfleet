"use client";

// The drawer with this agent's past runs. Short titles, one row per question
// (a question asked three times is one row that says so), a search box once
// the list is long, and a quiet "Run again" on every row. "Not there" (an old
// server) and "could not load" are different messages.

import { useMemo, useState } from "react";

import { Button, Drawer, Skeleton, StatusPill, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import { filterGroups, groupHistory, SEARCH_FROM, type HistoryGroup, type HistoryItem } from "./history-model";
import { relativeTime } from "./tool-meta";
import type { HistoryStatus } from "./use-history";

export function HistoryDrawer({
  open,
  onClose,
  agentName,
  items,
  status,
  onRetryLoad,
  activeId,
  busy,
  onOpenRun,
  onRunAgain,
}: {
  open: boolean;
  onClose: () => void;
  agentName: string;
  items: HistoryItem[] | null;
  status: HistoryStatus;
  onRetryLoad: () => void;
  activeId: string | null;
  /** A run is going on: opening another would interrupt it. */
  busy: boolean;
  onOpenRun: (id: string) => Promise<boolean>;
  onRunAgain: (id: string) => Promise<boolean>;
}) {
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const groups = useMemo(() => groupHistory(items ?? []), [items]);
  const shown = filterGroups(groups, query);

  async function choose(group: HistoryGroup, again: boolean) {
    setProblem(null);
    const ok = await (again ? onRunAgain(group.open.id) : onOpenRun(group.open.id));
    if (ok) onClose();
    else setProblem("That run could not be opened right now. Try again in a moment.");
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Past runs"
      description={`Everything you asked ${agentName} before. Open one to read it again.`}
    >
      <div className="space-y-4">
        {busy ? (
          <p className="rounded-xl border border-hue-amber/30 bg-hue-amber/10 px-3 py-2 text-[13px] text-foreground" role="status">
            A run is going on. You can open past runs when it has finished.
          </p>
        ) : null}

        {problem ? (
          <p className="sticky top-0 z-10 rounded-xl border border-hue-amber/30 bg-[#2a2115] px-3 py-2 text-[13px] text-foreground" role="alert">
            {problem}
          </p>
        ) : null}

        {status === "failed" && items === null ? (
          <div role="alert" className="rounded-xl border border-hue-amber/30 bg-hue-amber/10 p-4">
            <p className="text-sm text-foreground">We could not load your past runs just now.</p>
            <div className="mt-3">
              <Button size="sm" variant="secondary" icon="refresh" onClick={onRetryLoad}>
                Try again
              </Button>
            </div>
          </div>
        ) : null}

        {status === "unavailable" ? (
          <p className="text-sm text-muted">This server does not keep a list of past runs.</p>
        ) : null}

        {status === "loading" && items === null ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading your past runs">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={60} />
            ))}
          </div>
        ) : null}

        {items !== null && groups.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-hairline px-6 py-10 text-center">
            <span className="stage-tile flex h-12 w-12 items-center justify-center">
              <span className="room-ink h-5 w-5">
                <Icon name="history" className="block h-full w-full" />
              </span>
            </span>
            <h3 className="mt-4 font-display text-[24px] font-normal text-foreground">Nothing here yet</h3>
            <p className="mt-1.5 max-w-[34ch] text-sm text-muted">
              Your finished runs with {agentName} will show up in this list.
            </p>
          </div>
        ) : null}

        {groups.length > SEARCH_FROM ? (
          <div>
            <label htmlFor="past-runs-search" className="sr-only">
              Search your past runs
            </label>
            <TextInput
              id="past-runs-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your past runs"
            />
          </div>
        ) : null}

        {groups.length > 0 && shown.length === 0 ? (
          <p className="text-sm text-muted" role="status">
            Nothing matches that. Try a shorter word.
          </p>
        ) : null}

        {shown.length > 0 ? (
          <ul className="list-none space-y-2 p-0">
            {shown.map((g) => {
              const active = activeId === g.open.id;
              return (
                <li key={g.key} className="relative">
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={active}
                    onClick={() => void choose(g, false)}
                    className={cx(
                      "kit-t kit-focus kit-press block min-h-16 w-full rounded-xl border py-3 pl-4 pr-24 text-left disabled:cursor-not-allowed disabled:opacity-50",
                      active ? "border-white/30 bg-white/[0.06]" : "border-hairline hover:border-white/20 hover:bg-white/[0.03]",
                    )}
                  >
                    <span className="block break-words text-[15px] leading-snug text-foreground">{g.title}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted">
                      <span className="tabular-nums">{relativeTime(g.newest)}</span>
                      {g.answered ? (
                        <StatusPill status="done" label="Answered" />
                      ) : (
                        <StatusPill status="not-run" label="No answer" />
                      )}
                      {g.count > 1 ? <span>ran {g.count} times</span> : null}
                      {g.sample ? <StatusPill status="sample" label="Sample" /> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void choose(g, true)}
                    aria-label={`Run again: ${g.title}`}
                    className="kit-t kit-focus kit-press absolute right-2 top-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted hover:bg-white/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Icon name="refresh" className="h-3.5 w-3.5" />
                    Run again
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

      </div>
    </Drawer>
  );
}
