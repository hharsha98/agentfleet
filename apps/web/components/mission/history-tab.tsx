"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, Skeleton, TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { EmptyRoom, LitCard, RecordedTag, RoomSection } from "@/components/room";
import { apiFetch } from "@/lib/api";

import { agentLabel, plainDuration, shortGoalTitle } from "./board-logic";
import { parseTime, type MissionRun } from "./helpers";
import {
  HISTORY_FILTERS,
  filterRuns,
  groupRuns,
  matchesFilter,
  relativeTime,
  statusGroup,
  summarizeRun,
  type HistoryFilter,
  type RunGroup,
  type RunSummary,
} from "./history-logic";
import { RunStatusPill } from "./status-pills";

const PAGE = 8;
// How many missions are opened quietly in the background to learn their steps and agents.
const PEEK_LIMIT = 8;
/** Missions waiting for a yes shown at first; a button brings the rest. */
const WAITING_FIRST = 3;

function GroupCard({
  group,
  nowMs,
  summaries,
  onOpen,
}: {
  group: RunGroup;
  nowMs: number;
  summaries: Record<string, RunSummary>;
  onOpen: (id: string) => void;
}) {
  const run = group.latest;
  const sum = summaries[run.id];
  const [expanded, setExpanded] = useState(false);
  const [full, setFull] = useState(false);
  const many = group.runs.length > 1;
  const facts = [
    relativeTime(parseTime(run.created_at), nowMs),
    sum?.steps ? `${sum.steps} step${sum.steps === 1 ? "" : "s"}` : "",
    sum?.durationMs != null ? plainDuration(sum.durationMs) : "",
  ].filter(Boolean);
  return (
    <li>
      <LitCard className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <button
            type="button"
            onClick={() => onOpen(run.id)}
            className="kit-focus min-w-0 flex-1 basis-64 cursor-pointer rounded-lg text-left"
            aria-label={`Open mission: ${shortGoalTitle(run.goal)}`}
          >
            <span className="block text-[17px] font-medium leading-snug text-foreground">{shortGoalTitle(run.goal)}</span>
            <span className="mt-1.5 block text-[13px] tabular-nums text-muted">{facts.join(", ")}</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {run.sample ? <RecordedTag kind="sample" /> : null}
            <RunStatusPill status={run.status} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          {sum && sum.agents.length > 0 ? (
            <span className="flex items-center gap-1.5">
              {sum.agents.slice(0, 5).map((slug) => (
                <AgentGlyph key={slug} slug={slug} name={agentLabel(slug)} size="sm" />
              ))}
            </span>
          ) : null}
          {many ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="kit-focus inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-lg text-[13px] text-muted hover:text-foreground sm:min-h-8"
            >
              <Icon name="chevron-down" className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} />
              Ran {group.runs.length} times
            </button>
          ) : null}
          {(run.goal ?? "").length > shortGoalTitle(run.goal).length ? (
            <button
              type="button"
              aria-expanded={full}
              onClick={() => setFull((v) => !v)}
              className="kit-focus min-h-10 cursor-pointer rounded-lg text-[13px] text-muted hover:text-foreground sm:min-h-8"
            >
              {full ? "Hide the full goal" : "Show the full goal"}
            </button>
          ) : null}
        </div>
        {full ? <p className="mt-2 max-w-[70ch] break-words text-[14px] leading-relaxed text-muted">{run.goal}</p> : null}
        {expanded ? (
          <ul className="mt-3 divide-y divide-white/[0.06] border-t border-hairline">
            {group.runs.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className="kit-t kit-focus flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-1 text-left text-[14px] hover:bg-white/[0.04]"
                >
                  <span className="text-muted">{relativeTime(parseTime(r.created_at), nowMs)}</span>
                  <RunStatusPill status={r.status} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </LitCard>
    </li>
  );
}

export function HistoryTab({
  runs,
  loaded,
  loadError,
  nowMs,
  summaries,
  onOpen,
  onRetry,
  onStart,
  onWatch,
}: {
  runs: MissionRun[];
  loaded: boolean;
  loadError: string | null;
  nowMs: number;
  summaries: Record<string, RunSummary>;
  onOpen: (id: string) => void;
  onRetry: () => void;
  onStart: () => void;
  onWatch: (() => void) | null;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [peeked, setPeeked] = useState<Record<string, RunSummary>>({});
  const asked = useRef(new Set<string>());
  const [allWaiting, setAllWaiting] = useState(false);

  const waiting = useMemo(() => runs.filter((r) => statusGroup(r.status) === "needs-you" && !r.sample), [runs]);
  const groups = useMemo(() => groupRuns(filterRuns(runs, query, filter)), [runs, query, filter]);
  const shown = groups.slice(0, limit);
  const all = { ...peeked, ...summaries };

  // The list has no steps. Open the few missions on screen quietly to learn their steps and agents.
  const waitingShown = waiting.slice(0, allWaiting ? undefined : WAITING_FIRST);
  const wanted = shown.map((g) => g.latest.id).concat(waitingShown.map((r) => r.id)).filter((id) => !all[id]).slice(0, PEEK_LIMIT).join(",");
  // One "is the tab still here" flag, so an answer is kept even when the wanted list changed meanwhile.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    for (const id of wanted.split(",").filter(Boolean)) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void apiFetch(`/api/v1/runs/${id}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((r: MissionRun | null) => {
          if (!r) {
            asked.current.delete(id); // failed: allow another try later
            return;
          }
          if (mounted.current) setPeeked((prev) => ({ ...prev, [id]: summarizeRun(r) }));
        })
        .catch(() => {
          asked.current.delete(id);
        });
    }
  }, [wanted]);

  if (!loaded) {
    return (
      <div aria-busy="true" aria-label="Loading missions" className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={84} className="rounded-xl" />
        ))}
      </div>
    );
  }
  if (loadError && runs.length === 0) {
    return (
      <EmptyRoom
        icon="alert-triangle"
        title="The list did not load"
        body={`${loadError} Your missions are safe.`}
        action={<Button variant="secondary" icon="refresh" onClick={onRetry}>Try again</Button>}
      />
    );
  }
  if (runs.length === 0) {
    return (
      <EmptyRoom
        picture="missions"
        title="No missions yet"
        body="Give the fleet a goal and it shows up here, so you can open it again later."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button icon="rocket" onClick={onStart}>
              Launch your first mission
            </Button>
            {onWatch ? (
              <Button variant="secondary" icon="play" onClick={onWatch}>
                Watch a recorded one
              </Button>
            ) : null}
          </div>
        }
      />
    );
  }

  return (
    <div>
      {waiting.length > 0 ? (
        <section aria-label="Waiting for you" className="mb-10">
          <h2 className="mb-3 text-xl font-medium tracking-tight">Waiting for you</h2>
          <ul className="space-y-3">
            {waitingShown.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className="kit-t kit-focus kit-press flex min-h-14 w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border border-hue-amber/50 bg-hue-amber/[0.08] px-5 py-3 text-left hover:bg-hue-amber/[0.13]"
                >
                  <span className="min-w-0 flex-1 text-[16px] font-medium">{shortGoalTitle(r.goal)}</span>
                  <span className="inline-flex items-center gap-2 text-[14px] text-warn-soft">
                    <Icon name="lock" className="h-4 w-4" />
                    Needs your OK
                    <Icon name="arrow-right" className="h-4 w-4" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {waiting.length > WAITING_FIRST ? (
            <Button className="mt-3" variant="ghost" icon="chevron-down" aria-expanded={allWaiting} onClick={() => setAllWaiting((v) => !v)}>
              {allWaiting ? "Show fewer" : `Show all ${waiting.length}`}
            </Button>
          ) : null}
        </section>
      ) : null}

      <RoomSection title="All missions" hint="Open one to see its board again. Missions with the same goal are grouped.">
        <div className="flex flex-col gap-4">
          <div className="max-w-sm">
            <TextInput
              type="search"
              aria-label="Search missions"
              placeholder="Search by goal or state"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE);
              }}
            />
          </div>
          <div role="group" aria-label="Filter by state" className="flex flex-wrap gap-2">
            {HISTORY_FILTERS.map((f) => {
              const n = f.value === "all" ? runs.length : runs.filter((r) => matchesFilter(r, f.value)).length;
              const on = filter === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={on}
                  disabled={f.value !== "all" && n === 0 && !on}
                  onClick={() => {
                    setFilter(f.value);
                    setLimit(PAGE);
                  }}
                  className={`kit-t kit-focus kit-press inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13px] disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 ${
                    on ? "border-[var(--room)]/60 bg-[var(--room)]/15 text-foreground" : "border-hairline bg-white/[0.03] text-muted hover:text-foreground"
                  }`}
                >
                  {f.label}
                  <span className="tabular-nums opacity-70">{n}</span>
                </button>
              );
            })}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="mt-6">
            <EmptyRoom
              icon="search"
              title="No mission matches"
              body="Try another word, or another state."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  Clear search and filters
                </Button>
              }
            />
          </div>
        ) : (
          <ul className="mt-6 space-y-3">
            {shown.map((g) => (
              <GroupCard key={g.key} group={g} nowMs={nowMs} summaries={all} onOpen={onOpen} />
            ))}
          </ul>
        )}
        {groups.length > limit ? (
          <div className="mt-6 text-center">
            <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
              Show more ({groups.length - limit} left)
            </Button>
          </div>
        ) : null}
        {loadError ? (
          <p role="alert" className="mt-4 text-sm text-danger-soft">
            {loadError}{" "}
            <button type="button" onClick={onRetry} className="kit-focus rounded underline underline-offset-2">
              Try again
            </button>
          </p>
        ) : null}
      </RoomSection>
    </div>
  );
}
