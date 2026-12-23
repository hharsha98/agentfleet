"use client";

// Who takes the exam. Agents are tiles grouped by team, each with its
// last grade. A team filter and a search field keep it short: no wall of cards,
// no scroll box inside the page.

import { useMemo, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { shortTitle } from "@/components/agents/agent-copy";
import { TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";
import { AGENT_GROUPS, CUSTOM_GROUP, agentGroup } from "@/lib/studio-presets";

import { lastGradeLine, verdictFor } from "./exam-logic";
import { filterAgents, type EvalAgent, type RunSummary } from "./logic";

/** undefined = still loading, null = never examined. */
export type GradeMap = Record<string, RunSummary | null | undefined>;

const TEAMS = [...AGENT_GROUPS, CUSTOM_GROUP] as const;
const SHOWN_AT_FIRST = 12;

function plainName(name: string): string {
  return name.replace(/\s*\u2192\s*/g, " to ");
}

function GradeLine({ run, loading, now }: { run: RunSummary | null | undefined; loading: boolean; now: Date }) {
  if (run === undefined && loading) return <span className="text-muted">Checking...</span>;
  const line = lastGradeLine(run ?? null, now);
  if (!line) return <span className="text-muted">Not examined yet</span>;
  const tone = verdictFor(run?.passed ?? 0, run?.total ?? 0).tone;
  return (
    <span className={tone === "bad" ? "text-danger-soft" : tone === "mixed" ? "text-warn-soft" : "text-ok-soft"}>{line}</span>
  );
}

export function StudentPicker({
  agents,
  value,
  onPick,
  grades,
  gradesLoading,
  now,
}: {
  agents: EvalAgent[];
  value: string;
  onPick: (agent: EvalAgent) => void;
  grades: GradeMap;
  gradesLoading: boolean;
  now: Date;
}) {
  const [query, setQuery] = useState("");
  const [teamPick, setTeamPick] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const selected = agents.find((a) => a.id === value) ?? null;
  const team = teamPick ?? (selected ? agentGroup(selected.slug) : TEAMS[0]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of agents) map.set(agentGroup(a.slug), (map.get(agentGroup(a.slug)) ?? 0) + 1);
    return map;
  }, [agents]);

  const searching = query.trim().length > 0;
  const pool = searching ? filterAgents(agents, query) : agents.filter((a) => agentGroup(a.slug) === team);
  const shown = all || searching ? pool : pool.slice(0, SHOWN_AT_FIRST);

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Teams" className="flex flex-wrap gap-2">
          {TEAMS.filter((t) => (counts.get(t) ?? 0) > 0).map((t) => {
            const on = !searching && t === team;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setTeamPick(t);
                  setQuery("");
                  setAll(false);
                }}
                className={`kit-t kit-focus kit-press inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm sm:h-8 sm:px-3 sm:text-[13px] ${
                  on ? "border-[var(--room)] bg-[color-mix(in_oklab,var(--room)_16%,transparent)] text-foreground" : "border-hairline bg-surface-1 text-muted hover:border-white/20 hover:text-foreground"
                }`}
              >
                {t}
                <span className="tabular-nums text-xs text-muted">{counts.get(t)}</span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <TextInput
            aria-label="Find an agent"
            placeholder="Find an agent"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAll(false);
            }}
            className="pl-9"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="mt-6 text-sm text-muted" role="status">
          No agent matches &ldquo;{query.trim()}&rdquo;. Try a shorter word.
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((a) => {
            const on = a.id === value;
            return (
              <li key={a.id}>
                <LitButton
                  selected={on}
                  onClick={() => onPick(a)}
                  className="flex min-h-[72px] w-full items-center gap-3 rounded-xl px-3.5 py-3"
                  aria-label={`${plainName(a.name)}. ${lastGradeLine(grades[a.id] ?? null, now) ?? "Not examined yet"}`}
                >
                  <AgentGlyph slug={a.slug} name={a.name} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{shortTitle(plainName(a.name), 34)}</span>
                    <span className="mt-0.5 block truncate text-[13px]">
                      <GradeLine run={grades[a.id]} loading={gradesLoading} now={now} />
                    </span>
                  </span>
                  {on ? <Icon name="check" className="h-4 w-4 shrink-0 room-ink" /> : null}
                </LitButton>
              </li>
            );
          })}
        </ul>
      )}

      {!searching && !all && pool.length > SHOWN_AT_FIRST ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="kit-t kit-focus mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:text-foreground"
        >
          Show all {pool.length}
          <Icon name="chevron-down" className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
