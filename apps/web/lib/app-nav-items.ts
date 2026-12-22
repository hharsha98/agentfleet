/** Single source of truth for app-shell destinations.

The hosted demo looked Chat-only when these links were missing from an
older web image, or when they existed but client pages failed silently.
E2E imports this list so a deploy without /agents /workflows /missions
cannot go green.

The list itself now lives in lib/rooms.ts (one entry per room); this file
only decides which rooms sit in the always-visible row.
*/
import { ROOMS, type RoomId } from "./rooms";

type NavItem = { href: string; label: string };

const PRIMARY_IDS: readonly RoomId[] = [
  "home",
  "agents",
  "chat",
  "missions",
  "workflows",
  "documents",
  "lab",
];

function toItem(id: RoomId): NavItem {
  const room = ROOMS.find((r) => r.id === id);
  if (!room) throw new Error(`Unknown room: ${id}`);
  return { href: room.href, label: room.label };
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = PRIMARY_IDS.map(toItem);

export const OVERFLOW_NAV_ITEMS: readonly NavItem[] = ROOMS.filter(
  (r) => !PRIMARY_IDS.includes(r.id),
).map((r) => ({ href: r.href, label: r.label }));
