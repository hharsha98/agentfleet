"use client";

// The line-up: every agent as a glowing tile. Pointing at (or tabbing to) a tile
// puts that agent in the spotlight after a short pause; clicking opens its
// studio. When the finder re-orders the tiles they glide to their new places
// (transform only).

import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";

import type { Agent } from "@/components/builder/builder-logic";
import { toolInfo } from "@/components/builder/builder-logic";
import { Icon } from "@/components/landing/icons";
import { LitLink } from "@/components/room";
import type { FinderMatch } from "@/lib/agent-finder";

import { promiseFor } from "./agent-copy";
import { AgentOrb, hueOf } from "./agent-orb";

const SPOT_DELAY_MS = 150;

export type LineupItem = { agent: Agent; match?: FinderMatch; best?: boolean; dim?: boolean };

/** Glide moved tiles from where they were to where they are now. */
function useFlip(listRef: React.RefObject<HTMLElement | null>, signature: string) {
  const prev = useRef(new Map<string, { x: number; y: number }>());

  useLayoutEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, { x: number; y: number }>();
    root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const key = el.dataset.flip ?? "";
      const r = el.getBoundingClientRect();
      const pos = { x: r.left - origin.left, y: r.top - origin.top };
      next.set(key, pos);
      const before = prev.current.get(key);
      if (!before || calm) return;
      const dx = before.x - pos.x;
      const dy = before.y - pos.y;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      el.style.transition = "none";
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          el.style.transition = "transform 340ms var(--ease-out)";
          el.style.transform = "";
        }),
      );
    });
    prev.current = next;
  }, [listRef, signature]);

  // After a resize the tiles sit somewhere new: remember that without gliding.
  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const ro = new ResizeObserver(() => {
      const origin = root.getBoundingClientRect();
      const next = new Map<string, { x: number; y: number }>();
      root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
        const r = el.getBoundingClientRect();
        next.set(el.dataset.flip ?? "", { x: r.left - origin.left, y: r.top - origin.top });
      });
      prev.current = next;
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, [listRef]);
}

function Tile({
  item,
  selected,
  onSpot,
  onSheet,
}: {
  item: LineupItem;
  selected: boolean;
  onSpot: (slug: string) => void;
  onSheet: (slug: string) => void;
}) {
  const { agent, match, best, dim } = item;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function aim() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onSpot(agent.slug), SPOT_DELAY_MS);
  }
  function leave() {
    if (timer.current) clearTimeout(timer.current);
  }
  function click(e: MouseEvent<HTMLAnchorElement>) {
    // Where the spotlight is not beside the tiles, a tap opens it as a sheet.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      e.preventDefault();
      onSheet(agent.slug);
    }
  }

  const tools = agent.tools.slice(0, 4);
  return (
    <LitLink
      href={`/agents/${agent.slug}`}
      hue={hueOf(agent.slug)}
      selected={selected}
      data-tour={agent.slug === "deep-research" ? "tile" : undefined}
      onPointerEnter={aim}
      onPointerLeave={leave}
      onFocus={aim}
      onBlur={leave}
      onClick={click}
      aria-label={`${agent.name}. ${promiseFor(agent)}`}
      className={`group flex h-full min-h-[10.5rem] flex-col rounded-xl p-4 text-left no-underline transition-opacity duration-200 ${
        dim ? "opacity-55 hover:opacity-100 focus-visible:opacity-100" : ""
      }`}
    >
      <span className="flex items-start justify-between gap-2">
        <AgentOrb slug={agent.slug} name={agent.name} size={52} />
        {best ? (
          <span className="rounded-full bg-[var(--room)] px-2.5 py-1 text-xs font-medium leading-none text-[#0b0b10]">
            Best match
          </span>
        ) : match ? (
          <span className="room-ink rounded-full border border-white/15 px-2.5 py-1 text-xs leading-none">Also fits</span>
        ) : !agent.is_builtin ? (
          <span className="rounded-full border border-white/15 px-2.5 py-1 text-xs leading-none text-muted">Yours</span>
        ) : null}
      </span>
      <span className="mt-3.5 block text-[15px] font-medium leading-tight text-foreground">{agent.name}</span>
      <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-muted">{promiseFor(agent)}</span>
      {match?.reason ? <span className="room-ink mt-2 block text-[12px] leading-snug">{match.reason}</span> : null}
      <span className="mt-auto flex items-center gap-1.5 pt-3.5" aria-hidden>
        {tools.map((t) => (
          <span
            key={t}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-muted"
          >
            <Icon name={toolInfo(t).icon} className="h-3.5 w-3.5" />
          </span>
        ))}
        {agent.tools.length === 0 ? <span className="text-[12px] text-muted">No tools</span> : null}
        <Icon
          name="arrow-right"
          className="kit-t ml-auto h-4 w-4 -translate-x-1 text-muted opacity-0 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
        />
      </span>
    </LitLink>
  );
}

export function Lineup({
  items,
  selectedSlug,
  onSpot,
  onSheet,
}: {
  items: LineupItem[];
  selectedSlug: string | null;
  onSpot: (slug: string) => void;
  onSheet: (slug: string) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  useFlip(listRef, items.map((i) => i.agent.slug).join("|"));
  return (
    <ul ref={listRef} className="grid grid-cols-2 gap-3 sm:gap-3.5 xl:grid-cols-3">
      {items.map((item, i) => (
        // The li glides (transform); the entrance animation lives one level in, so the two never fight.
        <li key={item.agent.slug} data-flip={item.agent.slug} className="min-w-0">
          <div className="room-rise h-full" style={{ "--d": `${Math.min(i, 8) * 30}ms` } as React.CSSProperties}>
            <Tile item={item} selected={selectedSlug === item.agent.slug} onSpot={onSpot} onSheet={onSheet} />
          </div>
        </li>
      ))}
    </ul>
  );
}
