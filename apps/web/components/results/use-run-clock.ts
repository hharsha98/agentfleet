"use client";

// A real clock for a run that is streaming right now: milliseconds since the
// run started (performance.now based). It ticks only while `running` is true,
// so a finished page has no timers at all.

import { useEffect, useState } from "react";

export function useRunClock(running: boolean, startPerf: number): number {
  const [now, setNow] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [running]);
  return running ? Math.max(0, Math.max(now, startPerf) - startPerf) : 0;
}
