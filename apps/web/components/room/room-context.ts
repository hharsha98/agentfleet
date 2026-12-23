"use client";

import { createContext, useContext } from "react";

import type { RoomInfo } from "@/lib/rooms";

export const RoomContext = createContext<RoomInfo | null>(null);

/** The room the current page belongs to, or null outside a <Room>. */
export function useRoom(): RoomInfo | null {
  return useContext(RoomContext);
}
