"use client";

// The visitor's own trail: what they started and which rooms they have seen,
// kept in this browser and nowhere else. On the open demo everybody shares one
// guest account, so the server's lists mix all visitors. This is how Home can
// say "pick up where you left off" and mean it.

import { useSyncExternalStore } from "react";

import { isInsidePath } from "@/lib/inside-path";
import { ROOMS, type RoomId } from "@/lib/rooms";

export type TrailKind = "mission" | "chat" | "agent" | "workflow" | "document";

export type TrailItem = {
  kind: TrailKind;
  id: string;
  title: string;
  /** Where to carry on. Always a path inside the app. */
  href: string;
  /** When it happened, in milliseconds. */
  at: number;
};

export type Trail = { items: TrailItem[]; rooms: RoomId[] };

const KEY = "af-trail";
const CHANGED = "af-trail-changed";
const MAX_ITEMS = 12;
const MAX_TITLE = 160;
const KINDS: readonly string[] = ["mission", "chat", "agent", "workflow", "document"] satisfies TrailKind[];
const EMPTY: Trail = { items: [], rooms: [] };

// -- Pure rules (tested in trail.test.ts) --------------------------------------------------------------

/** Puts one thing at the front. The same thing never appears twice, and a chat keeps its first question. */
export function withItem(trail: Trail, item: Omit<TrailItem, "at">, now: number): Trail {
  const same = (i: TrailItem) => i.kind === item.kind && i.id === item.id;
  const before = trail.items.find(same);
  const title = (item.kind === "chat" && before ? before.title : item.title).replace(/\s+/g, " ").trim().slice(0, MAX_TITLE);
  return { ...trail, items: [{ ...item, title, at: now }, ...trail.items.filter((i) => !same(i))].slice(0, MAX_ITEMS) };
}

export function withoutItem(trail: Trail, kind: TrailKind, id: string): Trail {
  return { ...trail, items: trail.items.filter((i) => i.kind !== kind || i.id !== id) };
}

export function withRoom(trail: Trail, room: RoomId): Trail {
  return trail.rooms.includes(room) ? trail : { ...trail, rooms: [...trail.rooms, room] };
}

/** Reads what the browser stored. Anything odd is left out. */
export function parseTrail(raw: string | null): Trail {
  let value: unknown = null;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    return EMPTY;
  }
  if (!value || typeof value !== "object") return EMPTY;
  const { items, rooms } = value as { items?: unknown; rooms?: unknown };
  return {
    items: (Array.isArray(items) ? items : [])
      .filter(
        (i): i is TrailItem =>
          !!i &&
          KINDS.includes(i.kind) &&
          typeof i.id === "string" &&
          typeof i.title === "string" &&
          typeof i.at === "number" &&
          typeof i.href === "string" &&
          isInsidePath(i.href),
      )
      .slice(0, MAX_ITEMS),
    rooms: ROOMS.map((r) => r.id).filter((id) => Array.isArray(rooms) && rooms.includes(id)),
  };
}

// -- The browser's copy ----------------------------------------------------------------------------------

// The parsed trail is kept, so React gets the same object until something changes.
let cache: { raw: string | null; trail: Trail } = { raw: null, trail: EMPTY };

function read(): Trail {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, trail: parseTrail(raw) };
  } catch {
    // Storage is blocked: the trail then lives only until the page is reloaded.
  }
  return cache.trail;
}

function write(trail: Trail) {
  if (trail === cache.trail) return;
  const raw = JSON.stringify(trail);
  cache = { raw, trail };
  try {
    window.localStorage.setItem(KEY, raw);
  } catch {
    // see read()
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Remember something the visitor started, so Home can offer to carry on with it. */
export function remember(item: Omit<TrailItem, "at">) {
  write(withItem(read(), item, Date.now()));
}

/** Forget something that was deleted. */
export function forget(kind: TrailKind, id: string) {
  write(withoutItem(read(), kind, id));
}

export function rememberRoom(room: RoomId) {
  write(withRoom(read(), room));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useTrail(): Trail {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
