"use client";

// Two to four tabs per room. The active tab keeps its place in the address
// (?tab=...), so a link or the Back button brings you to the same tab.

import { useCallback, useEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/landing/icons";

/** `short` is shown on phones, where the full names would not fit side by side. */
export type RoomTabItem = { id: string; label: string; short?: string; icon?: IconName; count?: number };

const TAB_EVENT = "af-room-tab";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(TAB_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(TAB_EVENT, onChange);
  };
}

/** Pure: pick the tab named in a query string, or the fallback. */
export function tabFromSearch(search: string, ids: readonly string[], fallback: string, param: string): string {
  const value = new URLSearchParams(search).get(param);
  return value && ids.includes(value) ? value : fallback;
}

/**
 * The active tab, kept in the query string with history.replaceState (no new
 * history entry per click). The server snapshot is the fallback, so the first
 * paint matches on server and client.
 */
export function useRoomTab(ids: readonly string[], fallback: string, param = "tab"): [string, (id: string) => void] {
  const key = ids.join("|");
  const value = useSyncExternalStore(
    subscribe,
    () => tabFromSearch(window.location.search, key.split("|"), fallback, param),
    () => fallback,
  );
  const set = useCallback(
    (id: string) => {
      const url = new URL(window.location.href);
      if (id === fallback) url.searchParams.delete(param);
      else url.searchParams.set(param, id);
      window.history.replaceState(window.history.state, "", url);
      window.dispatchEvent(new Event(TAB_EVENT));
    },
    [fallback, param],
  );
  return [value, set];
}

export function RoomTabs({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: RoomTabItem[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const placed = useRef(false);

  // Slide the underline under the active tab: measured, then moved with
  // transform only (position) and scaleX (width).
  useEffect(() => {
    const list = listRef.current;
    const bar = barRef.current;
    if (!list || !bar) return;
    function place() {
      const btn = btnRefs.current[value];
      if (!btn || !bar || !list) return;
      const w = btn.offsetWidth;
      bar.style.transform = `translateX(${btn.offsetLeft}px) scaleX(${w / 100})`;
      bar.style.opacity = "1";
      // Keep the tab in view on a phone, without moving the page itself.
      const left = btn.offsetLeft - 16;
      const right = btn.offsetLeft + w + 16;
      if (left < list.scrollLeft) list.scrollLeft = Math.max(0, left);
      else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
      if (!placed.current) {
        placed.current = true;
        requestAnimationFrame(() => {
          if (bar) bar.style.transition = "transform 260ms var(--ease-out)";
        });
      }
    }
    place();
    const ro = new ResizeObserver(place);
    ro.observe(list);
    return () => ro.disconnect();
  }, [value, tabs]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.findIndex((t) => t.id === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next === -1) return;
    e.preventDefault();
    const id = tabs[next].id;
    onChange(id);
    btnRefs.current[id]?.focus();
  }

  // Three or more tabs only fit side by side on a phone without their icons.
  const many = tabs.length > 2;

  return (
    <div className="border-b border-hairline">
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className="room-noscrollbar relative -mb-px flex gap-1 overflow-x-auto"
      >
        {tabs.map((t) => {
          const active = t.id === value;
          return (
            <button
              key={t.id}
              ref={(el) => {
                btnRefs.current[t.id] = el;
              }}
              id={`room-tab-${t.id}`}
              type="button"
              role="tab"
              aria-label={t.short ? t.label : undefined}
              aria-selected={active}
              aria-controls={`room-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(t.id)}
              className={`kit-t kit-focus kit-press relative flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-t-lg py-3 text-[15px] ${many ? "px-2.5 sm:px-3.5" : "px-3.5"} ${
                active ? "text-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              {t.icon ? <Icon name={t.icon} className={`h-4 w-4 ${many ? "hidden sm:block" : ""} ${active ? "room-ink" : ""}`} /> : null}
              {t.short ? (
                <>
                  <span className="sm:hidden">{t.short}</span>
                  <span className="max-sm:hidden">{t.label}</span>
                </>
              ) : (
                t.label
              )}
              {t.count !== undefined ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs font-medium leading-none tabular-nums ${
                    active ? "bg-white/15 text-foreground" : "bg-white/[0.07] text-muted"
                  }`}
                >
                  {t.count}
                </span>
              ) : null}
            </button>
          );
        })}
        <span
          ref={barRef}
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-[100px] origin-left rounded-full opacity-0"
          style={{ background: "var(--room)", boxShadow: "0 0 12px 1px color-mix(in oklab, var(--room) 60%, transparent)" }}
        />
      </div>
    </div>
  );
}

/** The content of one tab. Hidden panels are not rendered unless `keepMounted`. */
export function RoomTabPanel({
  id,
  active,
  children,
  keepMounted = false,
}: {
  id: string;
  active: boolean;
  children: ReactNode;
  keepMounted?: boolean;
}) {
  if (!active && !keepMounted) return null;
  return (
    <div
      id={`room-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`room-tab-${id}`}
      hidden={!active}
      tabIndex={0}
      className="kit-focus pt-8 outline-none"
    >
      {children}
    </div>
  );
}
