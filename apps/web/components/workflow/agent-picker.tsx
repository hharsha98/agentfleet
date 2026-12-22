"use client";

// The step picker: search, a small filter, and a tile per agent that says what
// the agent gives you. It is used for "Add a step" and for "Change the agent",
// floating over the canvas on a computer and in a bottom sheet on a phone.

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Chip, IconButton, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";

import { agentPromise, filterPicker, orderForPicker, usuallyNext, type PickerAgent, type PickerGroup } from "./agent-copy";

export function AgentPicker({
  agents,
  loaded,
  title,
  hint,
  currentSlug,
  afterSlug,
  onPick,
  onClose,
  showHeader = true,
}: {
  agents: PickerAgent[];
  loaded: boolean;
  title: string;
  hint?: string;
  /** The agent the step has now (Change mode), shown as selected. */
  currentSlug?: string;
  /** The agent of the step this one will follow, to suggest a likely next one. */
  afterSlug?: string;
  onPick: (agent: PickerAgent) => void;
  onClose: () => void;
  /** A bottom sheet brings its own title. */
  showHeader?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<PickerGroup>("all");
  const listRef = useRef<HTMLUListElement>(null);
  const searchId = useId();

  const hasOwn = agents.some((a) => !a.is_builtin);
  const filtered = filterPicker(agents, query, group);
  const shown = query.trim() ? filtered : orderForPicker(filtered, afterSlug);
  const suggested = query.trim() ? null : usuallyNext(afterSlug);

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && shown.length > 0 && query.trim()) {
      e.preventDefault();
      onPick(shown[0]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      listRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    }
  }

  function onListKey(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
    const at = buttons.findIndex((b) => b === document.activeElement);
    if (at === -1) return;
    e.preventDefault();
    if (e.key === "ArrowUp" && at === 0) {
      document.getElementById(searchId)?.focus();
      return;
    }
    buttons[Math.min(buttons.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showHeader ? (
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            <h2 className="text-base font-medium text-foreground">{title}</h2>
            {hint ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{hint}</p> : null}
          </div>
          <IconButton aria-label="Close" icon="x" size="sm" onClick={onClose} />
        </div>
      ) : null}

      <div className={`px-5 ${showHeader ? "" : "pt-1"}`}>
        <label htmlFor={searchId} className="sr-only">
          Search agents
        </label>
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            id={searchId}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Search, for example: research or write"
            className="kit-t kit-focus-inset h-11 w-full rounded-lg border border-hairline bg-surface-0 pl-9 pr-3 text-base outline-none placeholder:text-zinc-500 sm:h-10 sm:text-sm"
          />
        </div>
        {hasOwn ? (
          <div role="group" aria-label="Which agents" className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["all", "All"],
                ["ready", "Ready-made"],
                ["yours", "Yours"],
              ] as const
            ).map(([id, label]) => (
              <Chip key={id} selected={group === id} onClick={() => setGroup(id)}>
                {label}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>

      <ul
        ref={listRef}
        data-testid="agent-palette"
        onKeyDown={onListKey}
        className="mt-3 grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-2 overflow-y-auto px-5 pb-5 sm:grid-cols-2"
      >
        {!loaded
          ? [0, 1, 2, 3].map((i) => (
              <li key={i}>
                <Skeleton height={76} className="rounded-xl" />
              </li>
            ))
          : shown.map((a) => {
              const visual = AGENT_VISUALS[a.slug];
              const hue = visual?.hue ?? hueForSlug(a.slug);
              const current = a.slug === currentSlug;
              return (
                <li key={a.id}>
                  <LitButton
                    hue={hue}
                    selected={current}
                    onClick={() => onPick(a)}
                    className="flex min-h-[76px] w-full items-start gap-3 rounded-xl p-3"
                  >
                    <span
                      className="stage-tile flex h-10 w-10 shrink-0 items-center justify-center"
                      style={{ "--node": `var(--hue-${hue})` } as React.CSSProperties}
                    >
                      <span className="h-5 w-5" style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
                        <Icon name={visual?.icon ?? "bot"} className="block h-full w-full" />
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-medium leading-tight text-foreground">
                        {a.name}
                        {current ? <span className="text-[12px] font-normal text-muted">current</span> : null}
                        {a.slug === suggested ? <span className="rounded-full border border-hairline px-2 py-0.5 text-[11px] font-normal text-muted">Usually next</span> : null}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-muted">{agentPromise(a)}</span>
                    </span>
                  </LitButton>
                </li>
              );
            })}
        {loaded && agents.length === 0 ? (
          <li className="col-span-full py-6 text-center text-sm text-muted">
            There are no agents yet.{" "}
            <Link href="/agents?new=1" className="kit-focus rounded text-foreground underline underline-offset-2">
              Build your own agent
            </Link>
          </li>
        ) : null}
        {loaded && agents.length > 0 && shown.length === 0 ? (
          <li className="col-span-full py-6 text-center text-sm text-muted">
            No agent matches &ldquo;{query}&rdquo;.{" "}
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setGroup("all");
              }}
              className="kit-focus rounded text-foreground underline underline-offset-2"
            >
              Show all agents
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
