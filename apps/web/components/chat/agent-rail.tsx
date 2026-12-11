"use client";

// The agent switcher: a searchable list grouped by what the agents do. It is
// the left rail on desktop and the body of a sheet (Drawer) on phones.

import { useMemo, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";

import { agentLine, filterAgents, groupAgents } from "./logic";
import type { AgentInfo } from "./types";

export function AgentRail({
  agents,
  selectedId,
  onSelect,
  disabled = false,
  disabledReason,
}: {
  agents: AgentInfo[];
  selectedId?: string;
  onSelect: (a: AgentInfo) => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupAgents(filterAgents(agents, query)), [agents, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0">
        <TextInput
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${agents.length} agents`}
          aria-label="Search agents"
        />
        {disabled && disabledReason ? <p className="mt-1.5 text-xs text-muted">{disabledReason}</p> : null}
      </div>

      <nav aria-label="Agents" className="mt-1 min-h-0 flex-1 overflow-y-auto pr-0.5">
        {groups.map(({ group, agents: list }) => (
          <section key={group} aria-label={group}>
            <h3 className="px-2 pb-1 pt-4 text-xs font-medium text-muted">{group}</h3>
            <ul className="m-0 list-none space-y-1 p-0">
              {list.map((a) => {
                const selected = a.id === selectedId;
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      disabled={disabled}
                      onClick={() => onSelect(a)}
                      className={cx(
                        "kit-t kit-focus kit-press flex min-h-12 w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left",
                        "disabled:cursor-not-allowed disabled:opacity-50",
                        selected
                          ? "border-accent bg-accent/10"
                          : "border-transparent hover:border-hairline hover:bg-white/[0.03]",
                      )}
                    >
                      <AgentGlyph slug={a.slug} name={a.name} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{a.name}</span>
                        <span className="block truncate text-xs text-muted">{agentLine(a)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {groups.length === 0 ? (
          <p className="px-2 py-4 text-sm text-muted" role="status">
            No agent matches &ldquo;{query.trim()}&rdquo;. Try a shorter word.
          </p>
        ) : null}
      </nav>
    </div>
  );
}
