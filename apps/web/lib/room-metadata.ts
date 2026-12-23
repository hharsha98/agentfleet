import type { Metadata } from "next";

import { roomById, type RoomId } from "@/lib/rooms";

/** "Missions | AgentFleet" in the browser tab. */
export const TAB_TITLE = "%s | AgentFleet";

/**
 * Names the browser tab after the room, so several open tabs can be told apart.
 * The template is repeated because a page below a named one does not inherit it.
 */
export function roomMetadata(id: RoomId): Metadata {
  return { title: { default: roomById(id).label, template: TAB_TITLE } };
}
