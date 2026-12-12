"use client";

import { useRef, type KeyboardEvent } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Field, Select } from "@/components/kit";
import { cx, nextRadioIndex } from "@/components/kit/kit-logic";

export type VoiceAgent = {
  id: string;
  slug: string;
  name: string;
  description: string;
};

// Good talkers first: short answers, little reading of tables or code.
const SUGGESTED_SLUGS = [
  "deep-research",
  "creative-writer",
  "fact-checker",
  "data-analyst",
  "system-architect",
  "web-navigator",
];

/** Read the agent list defensively: anything odd is dropped, never thrown. */
export function parseAgents(raw: unknown): VoiceAgent[] {
  if (!Array.isArray(raw)) return [];
  const out: VoiceAgent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    if (typeof a.id !== "string" || typeof a.slug !== "string" || typeof a.name !== "string") continue;
    out.push({
      id: a.id,
      slug: a.slug,
      name: a.name,
      description: typeof a.description === "string" ? a.description : "",
    });
  }
  return out;
}

/** 4 to 6 suggested agents, preferring the good talkers, filled up from the list. */
export function pickSuggested(agents: VoiceAgent[]): VoiceAgent[] {
  const bySlug = new Map(agents.map((a) => [a.slug, a]));
  const picked: VoiceAgent[] = [];
  for (const slug of SUGGESTED_SLUGS) {
    const a = bySlug.get(slug);
    if (a) picked.push(a);
  }
  for (const a of agents) {
    if (picked.length >= 4) break;
    if (!picked.includes(a)) picked.push(a);
  }
  return picked.slice(0, 6);
}

type Props = {
  agents: VoiceAgent[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  disabled?: boolean;
};

export function VoiceAgentPicker({ agents, selectedId, onSelect, disabled }: Props) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const suggested = pickSuggested(agents);
  const selected = agents.find((a) => a.id === selectedId) ?? null;
  // A chosen agent that is not among the suggestions still shows as a card.
  const shown = selected && !suggested.includes(selected) ? [...suggested, selected] : suggested;
  const more = agents.filter((a) => !shown.includes(a));
  const selectedIndex = shown.findIndex((a) => a.id === selectedId);
  const tabStop = selectedIndex >= 0 ? selectedIndex : 0;

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const current = refs.current.findIndex((el) => el === document.activeElement);
    const next = nextRadioIndex(e.key, current < 0 ? Math.max(selectedIndex, 0) : current, shown.map(() => false));
    if (next === null) return;
    e.preventDefault();
    onSelect(shown[next].id);
    refs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="radiogroup"
        aria-label="Agent to talk to"
        onKeyDown={onKeyDown}
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
      >
        {shown.map((a, i) => {
          const on = a.id === selectedId;
          return (
            <button
              key={a.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              tabIndex={i === tabStop ? 0 : -1}
              onClick={() => onSelect(a.id)}
              className={cx(
                "kit-t kit-focus kit-press kit-lift flex min-h-[4.25rem] min-w-0 items-start gap-2.5 rounded-xl border p-3 text-left shadow-[var(--e1)]",
                "disabled:cursor-not-allowed disabled:opacity-45",
                on ? "border-accent bg-accent/[0.08]" : "border-hairline bg-surface-1 hover:border-white/20",
              )}
            >
              <AgentGlyph slug={a.slug} name={a.name} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium leading-snug text-foreground">{a.name}</span>
                {a.description ? (
                  <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted">
                    {a.description}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {more.length > 0 ? (
        <div className="mt-3 max-w-xs">
          <Field label="More agents">
            <Select
              value=""
              disabled={disabled}
              onChange={(e) => {
                if (e.target.value) onSelect(e.target.value);
              }}
            >
              <option value="">Choose another agent</option>
              {more.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}
    </div>
  );
}
