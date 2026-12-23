"use client";

import { useEffect } from "react";

// Lights the page behind a screen that is not one of the rooms (sign-in), the
// same way <Room> does: it writes the colour to <html data-room>.
export function RoomLight({ hue = "accent" }: { hue?: string }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.room = hue;
    return () => {
      if (root.dataset.room === hue) delete root.dataset.room;
    };
  }, [hue]);
  return null;
}
