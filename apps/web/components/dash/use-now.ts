"use client";

import { useEffect, useState } from "react";

/** Current time as a Date, refreshed every `everyMs` so "in 5 minutes" stays right. Not an animation. */
export function useNow(everyMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
