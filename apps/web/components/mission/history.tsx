"use client";

import { useId, useMemo, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, Chip, Skeleton, StatusPill, TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { agentDisplayName } from "@/components/workflow/format";
import { formatLocalTime } from "@/lib/format-time";

import { formatDuration, parseTime, type MissionRun } from "./helpers";
import {
  HISTORY_FILTERS,
  countsSummary,
  filterRuns,
  fleetCounts,
  groupRuns,
  matchesFilter,
  relativeTime,
  type HistoryFilter,
  type RunGroup,
  type RunSummary,
} from "./history-logic";
import { RunStatusPill } from "./status-pills";

const PAGE = 8;

/**
 * Compact mission history: search, status filters, identical goals collapsed
 * into one row (with a count and an expander), and a pill, time, duration and
 * agents per row. The list endpoint has no tasks, so duration and agents only
 * appear for missions whose board has been opened (`summaries`).
 */
export function MissionHistory({
  runs,
  loaded,
  loadError,
  selectedId,
  nowMs,
  summaries,
  onSelect,
  onRetry,
}: {
  runs: MissionRun[];
  loaded: boolean;
  loadError: string | null;
  selectedId: string | null;
  nowMs: number;
  summaries: Record<string, RunSummary>;
  onSelect: (id: string) => void;
  onRetry: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => fleetCounts(runs), [runs]);
  const groups = useMemo(() => groupRuns(filterRuns(runs, query, filter)), [runs, query, filter]);
  const shown = groups.slice(0, limit);
  const filtering = query.trim() !== "" || filter !== "all";

  function resetFilters() {
    setQuery("");
    setFilter("all");
    setLimit(PAGE);
  }

  if (!loaded) {
    return (
      <div aria-busy="true" aria-label="Loading missions" className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={56} className="rounded-lg" />
        ))}
      </div>
    );
  }

  if (loadError && runs.length === 0) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hue-red/30 bg-hue-red/[0.06] p-4"
      >
        <p className="min-w-0 flex-1 basis-56 text-sm text-foreground/90">
          The mission list could not load. Your missions are safe. Check the connection and try
          again.
        </p>
        <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-hairline p-6 text-center">
        <p className="text-sm font-medium">No missions yet</p>
        <p className="mt-1 text-xs text-muted">
          Pick a mission type above and launch it. It will show up here.
        </p>
      </div>
    );
  }

  return (
    <div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-muted" aria-live="polite">
        <span>
          <span className="text-foreground">{counts.total}</span> mission
          {counts.total === 1 ? "" : "s"}
        </span>
        {counts.active > 0 ? <span>{counts.active} running</span> : null}
        {counts.needsYou > 0 ? <span>{counts.needsYou} awaiting approval</span> : null}
        <span>{counts.done} done</span>
        {counts.failed > 0 ? <span>{counts.failed} failed</span> : null}
        {counts.samples > 0 ? (
          <span>
            {counts.samples} sample mission{counts.samples === 1 ? "" : "s"} not counted
          </span>
        ) : null}
      </p>

      <div className="mt-3 flex flex-col gap-3">
        <div className="max-w-sm">
          <TextInput
            type="search"
            aria-label="Search missions"
            placeholder="Search by goal or status"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {HISTORY_FILTERS.map((f) => {
            const n =
              f.value === "all" ? runs.length : runs.filter((r) => matchesFilter(r, f.value)).length;
            return (
              <Chip
                key={f.value}
                selected={filter === f.value}
                disabled={f.value !== "all" && n === 0 && filter !== f.value}
                onClick={() => {
                  setFilter(f.value);
                  setLimit(PAGE);
                }}
              >
                {f.label}
                <span className="tabular-nums text-muted"> {n}</span>
              </Chip>
            );
          })}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-hairline p-6 text-center">
          <p className="text-sm font-medium">No missions match</p>
          <p className="mt-1 text-xs text-muted">Try a different word or another status.</p>
          {filtering ? (
            <Button variant="secondary" size="sm" className="mt-3" onClick={resetFilters}>
              Clear search and filters
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {shown.map((g) => (
            <GroupRow
              key={g.key}
              group={g}
              selectedId={selectedId}
              nowMs={nowMs}
              summaries={summaries}
              expanded={!!open[g.key]}
              onToggle={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}

      {groups.length > shown.length ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-3"
          onClick={() => setLimit((l) => l + PAGE)}
        >
          Show {Math.min(PAGE, groups.length - shown.length)} more ({groups.length - shown.length}{" "}
          hidden)
        </Button>
      ) : null}
    </div>
  );
}

function GroupRow({
  group,
  selectedId,
  nowMs,
  summaries,
  expanded,
  onToggle,
  onSelect,
}: {
  group: RunGroup;
  selectedId: string | null;
  nowMs: number;
  summaries: Record<string, RunSummary>;
  expanded: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
}) {
  const { latest, runs } = group;
  const many = runs.length > 1;
  const isSelected = runs.some((r) => r.id === selectedId);
  const panelId = useId();
  return (
    <li
      className={`rounded-lg border bg-surface-0 ${
        isSelected ? "border-accent/60" : "border-hairline"
      }`}
    >
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={() => onSelect(latest.id)}
          aria-current={latest.id === selectedId ? "true" : undefined}
          className="kit-t kit-focus-inset flex min-h-14 min-w-0 flex-1 flex-col items-start gap-1.5 rounded-lg px-3 py-2.5 text-left hover:bg-white/[0.03]"
        >
          <span className="flex w-full min-w-0 items-start gap-2">
            <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug [overflow-wrap:anywhere]">
              {latest.goal || "Untitled mission"}
            </span>
            {many ? (
              <span
                className="shrink-0 rounded-full border border-hairline px-2 py-0.5 text-xs font-medium tabular-nums text-foreground"
                title={`${runs.length} missions with this exact goal`}
              >
                <span aria-hidden>{runs.length} runs</span>
                <span className="sr-only">{runs.length} missions with this goal</span>
              </span>
            ) : null}
          </span>
          <RunMeta run={latest} nowMs={nowMs} summary={summaries[latest.id]} />
        </button>
        {many ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggle}
            className="kit-t kit-focus-inset flex min-h-10 w-11 shrink-0 items-center justify-center rounded-r-lg border-l border-hairline text-muted hover:bg-white/[0.04] hover:text-foreground"
          >
            <Icon
              name="chevron-down"
              className={`h-4 w-4 transition-transform duration-[180ms] ${expanded ? "rotate-180" : ""}`}
            />
            <span className="sr-only">
              {expanded ? "Hide" : "Show"} all {runs.length} missions with this goal
            </span>
          </button>
        ) : null}
      </div>

      {many ? (
        <p className="px-3 pb-2 text-xs tabular-nums text-muted">
          {runs.length} runs: {countsSummary(group.counts)}
        </p>
      ) : null}

      {many && expanded ? (
        <ul id={panelId} className="space-y-1 border-t border-hairline p-2">
          {runs.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSelect(r.id)}
                aria-current={r.id === selectedId ? "true" : undefined}
                className={`kit-t kit-focus flex min-h-10 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2.5 py-1.5 text-left hover:bg-white/[0.04] ${
                  r.id === selectedId ? "bg-accent/10" : ""
                }`}
              >
                <RunMeta run={r} nowMs={nowMs} summary={summaries[r.id]} compact />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function RunMeta({
  run,
  nowMs,
  summary,
  compact = false,
}: {
  run: MissionRun;
  nowMs: number;
  summary?: RunSummary;
  compact?: boolean;
}) {
  const when = relativeTime(parseTime(run.created_at), nowMs);
  const agents = summary?.agents ?? [];
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
      <RunStatusPill status={run.status} />
      {run.sample ? <StatusPill status="sample" /> : null}
      {when ? (
        <span className="tabular-nums" title={formatLocalTime(run.created_at)}>
          {when}
        </span>
      ) : null}
      {summary?.durationMs != null ? (
        <span className="tabular-nums">took {formatDuration(summary.durationMs)}</span>
      ) : null}
      {!compact && agents.length > 0 ? (
        <span
          className="flex items-center gap-1"
          aria-label={`Agents used: ${agents.map(agentDisplayName).join(", ")}`}
        >
          {agents.slice(0, 4).map((slug) => (
            <AgentGlyph key={slug} slug={slug} name={agentDisplayName(slug)} size="sm" />
          ))}
          {agents.length > 4 ? <span className="tabular-nums">+{agents.length - 4}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
