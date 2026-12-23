"use client";

// The question field: the first thing on Home. While you type it suggests the
// best agents for the sentence (the finder runs in the browser, no network),
// plus "make it a mission for the whole team". Enter opens the first
// suggestion with your text filled in; the arrow keys move through the rest.

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";
import { FINDER_EXAMPLES, FINDER_NO_MATCH, type FinderAgent } from "@/lib/agent-finder";
import { useTouch } from "@/lib/touch";

import { ASK_PLACEHOLDERS, MAX_ASK_CHARS, suggestionsFor, type AskSuggestion } from "./logic";

function useRotatingPlaceholder(paused: boolean): string {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      if (!document.hidden) setI((n) => (n + 1) % ASK_PLACEHOLDERS.length);
    }, 3400);
    return () => window.clearInterval(t);
  }, [paused]);
  return ASK_PLACEHOLDERS[i];
}

function OptionRow({
  id,
  active,
  onHover,
  onPick,
  children,
}: {
  id: string;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
  children: React.ReactNode;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      data-active={active ? "true" : undefined}
      // mousedown, not click: the field must not lose focus (and close the list) first.
      onMouseDown={(e) => {
        e.preventDefault();
        onPick();
      }}
      onMouseMove={onHover}
      className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl px-3 py-2 data-[active=true]:bg-white/[0.07]"
    >
      {children}
    </li>
  );
}

export function AskBox({ agents }: { agents: FinderAgent[] }) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const placeholder = useRotatingPlaceholder(focused || text.length > 0);
  // Phones have no Enter key to press: every row then simply says "Open".
  const firstHint = useTouch() ? "Open" : "Press Enter";

  const suggestions = useMemo(() => suggestionsFor(text, agents), [text, agents]);
  const open = focused && !dismissed && suggestions.length > 0;
  const noMatch = suggestions.length > 0 && suggestions.every((s) => s.kind !== "agent");

  function go(s: AskSuggestion | undefined) {
    if (!s || busy) return;
    setBusy(true);
    router.push(s.href);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && suggestions.length) {
      e.preventDefault();
      setDismissed(false);
      setActive((n) => (n + 1) % suggestions.length);
    } else if (e.key === "ArrowUp" && suggestions.length) {
      e.preventDefault();
      setActive((n) => (n - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === "Escape" && open) {
      // Escape closes the list first; a second press leaves the field alone.
      e.preventDefault();
      e.stopPropagation();
      setDismissed(true);
    }
  }

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <div className="relative mx-auto w-full max-w-[720px]" data-tour="ask">
      <form
        role="search"
        aria-label="Ask the fleet"
        onSubmit={(e) => {
          e.preventDefault();
          go(suggestions[Math.min(active, suggestions.length - 1)]);
        }}
        className="group/ask relative flex items-center gap-2 rounded-[20px] border border-white/[0.14] bg-[#14141b]/90 p-2 pl-5 shadow-[0_24px_70px_-30px_color-mix(in_oklab,var(--accent)_70%,transparent),inset_0_1px_0_rgb(255_255_255/0.07)] backdrop-blur transition-[border-color,box-shadow] duration-200 focus-within:border-[color-mix(in_oklab,var(--accent)_75%,white)] focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_28%,transparent),0_24px_70px_-26px_color-mix(in_oklab,var(--accent)_80%,transparent)]"
      >
        <Icon name="sparkle" className="h-5 w-5 shrink-0 text-[color-mix(in_oklab,var(--accent)_60%,white)]" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="What should the fleet do for you?"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? optionId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={MAX_ASK_CHARS}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setDismissed(false);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted sm:text-lg"
        />
        <button
          type="submit"
          disabled={suggestions.length === 0 || busy}
          className="kit-t kit-focus kit-press inline-flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-white shadow-[var(--e1)] hover:bg-[color-mix(in_srgb,var(--accent)_86%,white)] disabled:cursor-not-allowed disabled:opacity-45 sm:px-5"
        >
          <span className="max-sm:sr-only">Find the right agent</span>
          <Icon name="arrow-right" className="h-[18px] w-[18px]" />
        </button>
      </form>

      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!open}
        className="room-panel absolute inset-x-0 top-[calc(100%+10px)] z-30 list-none p-2 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)]"
      >
        {noMatch ? (
          <li role="presentation" className="px-3 pb-1 pt-2 text-[13px] leading-snug text-muted">
            <span className="font-medium text-foreground">{FINDER_NO_MATCH.title}.</span> {FINDER_NO_MATCH.body}
          </li>
        ) : null}
        {suggestions.map((s, i) => (
          <OptionRow
            key={`${s.kind}-${i}`}
            id={optionId(i)}
            active={i === active}
            onHover={() => setActive(i)}
            onPick={() => go(s)}
          >
            {s.kind === "agent" ? (
              <>
                <AgentGlyph slug={s.slug} name={s.name} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{s.name}</span>
                  <span className="block truncate text-[13px] text-muted">{s.reason}</span>
                </span>
                <span className="shrink-0 text-[13px] text-muted">{i === 0 ? firstHint : "Open"}</span>
              </>
            ) : s.kind === "mission" ? (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hue-violet/40 bg-hue-violet/15">
                  <Icon name="rocket" className="h-4 w-4 text-hue-violet" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">Make it a mission for the whole team</span>
                  <span className="block truncate text-[13px] text-muted">A planner splits the job between several agents.</span>
                </span>
                <span className="shrink-0 text-[13px] text-muted">{i === 0 ? firstHint : "Open"}</span>
              </>
            ) : (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hue-amber/40 bg-hue-amber/15">
                  <Icon name="plus" className="h-4 w-4 text-hue-amber" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">Build an agent for this</span>
                  <span className="block truncate text-[13px] text-muted">Describe it in plain words, then try it.</span>
                </span>
                <span className="shrink-0 text-[13px] text-muted">Open</span>
              </>
            )}
          </OptionRow>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap justify-center gap-2" aria-label="Examples">
        {FINDER_EXAMPLES.map(({ label, request }) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              setText(request);
              setActive(0);
              setDismissed(false);
              inputRef.current?.focus();
            }}
            className="kit-t kit-focus kit-press inline-flex h-10 cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.03] px-4 text-[13px] text-muted hover:border-white/25 hover:bg-white/[0.07] hover:text-foreground sm:h-9"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
