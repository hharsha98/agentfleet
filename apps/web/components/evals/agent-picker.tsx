"use client";

import { useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import { clip, filterAgents, type EvalAgent } from "./logic";

// Search only appears once the list is long enough to need it.
const SEARCH_FROM = 6;

type AgentPickerProps = {
  agents: EvalAgent[];
  value: string;
  onChange: (id: string) => void;
};

export function AgentPicker({ agents, value, onChange }: AgentPickerProps) {
  const [query, setQuery] = useState("");
  const shown = filterAgents(agents, query);

  return (
    <div>
      {agents.length >= SEARCH_FROM && (
        <div className="mb-3 max-w-sm">
          <TextInput
            type="search"
            aria-label="Search agents"
            placeholder="Search agents"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      {shown.length === 0 ? (
        <p className="py-4 text-sm text-muted">No agents match &ldquo;{query}&rdquo;.</p>
      ) : (
        <ul className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto p-1 sm:grid-cols-2 lg:grid-cols-3" aria-label="Agents">
          {shown.map((a) => {
            const selected = a.id === value;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange(a.id)}
                  className={cx(
                    "kit-t kit-focus kit-press flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-left",
                    selected ? "border-accent bg-accent/12" : "border-hairline bg-surface-0 hover:border-white/25",
                  )}
                >
                  <AgentGlyph slug={a.slug} name={a.name} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{a.name}</span>
                    <span className="block truncate text-xs text-muted" title={a.description}>
                      {a.description ? clip(a.description, 60) : a.slug}
                    </span>
                  </span>
                  {selected && <Icon name="check" className="h-4 w-4 shrink-0 text-[var(--accent-soft)]" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
