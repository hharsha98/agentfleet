"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  frameIndexAt,
  isReplayFinished,
  parseRecordedIndex,
  parseRecordedMission,
  parseTime,
  recordedLabel,
  type MissionRun,
  type RecordedIndexEntry,
  type RecordedMission,
} from "./helpers";

/** A clock that ticks once a second while `enabled` — drives live timers. */
export function useNow(enabled: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [enabled, intervalMs]);
  return now;
}

/**
 * Contract 6: GET /recorded/missions/index.json. Returns null until known and
 * an empty array when the file is missing or malformed (callers hide the
 * "Watch a recorded mission" option in that case).
 */
export function useRecordedIndex(): RecordedIndexEntry[] | null {
  const [entries, setEntries] = useState<RecordedIndexEntry[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/recorded/missions/index.json", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const parsed = parseRecordedIndex(await res.json());
        if (!cancelled) setEntries(parsed);
      } catch {
        if (!cancelled) setEntries([]);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);
  return entries;
}

type ReplayState = {
  mission: RecordedMission;
  speed: number;
  run: MissionRun;
  nowMs: number;
  finished: boolean;
};

const TICK_MS = 250;

/**
 * Replays a recorded mission through the same live view: every 250 ms it
 * picks the latest frame whose t_ms has been reached (at real time or sped
 * up) and exposes that frame's run plus a "virtual now" so the elapsed
 * timers read like they did in the real run.
 */
export function useMissionReplay() {
  const [state, setState] = useState<ReplayState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const token = useRef(0);

  const clear = useCallback(() => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    token.current += 1;
    clear();
    setState(null);
    setLoading(false);
  }, [clear]);

  const start = useCallback(
    async (key: string, speed: number) => {
      token.current += 1;
      const mine = token.current;
      clear();
      setError(null);
      setLoading(true);
      try {
        const res = await fetch(`/recorded/missions/${encodeURIComponent(key)}.json`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(String(res.status));
        const mission = parseRecordedMission(await res.json());
        if (!mission) throw new Error("malformed");
        if (token.current !== mine) return;
        const t0 = Date.now();
        const lastT = mission.frames[mission.frames.length - 1].t_ms;
        const apply = () => {
          const elapsed = Math.min((Date.now() - t0) * speed, lastT);
          const frame = mission.frames[frameIndexAt(mission.frames, elapsed)];
          const created = parseTime(frame.run.created_at) ?? Date.now();
          const finished = isReplayFinished(mission.frames, elapsed);
          setState({ mission, speed, run: frame.run, nowMs: created + elapsed, finished });
          if (finished) clear();
        };
        apply();
        if (!isReplayFinished(mission.frames, 0)) {
          timer.current = setInterval(apply, TICK_MS);
        }
      } catch {
        if (token.current === mine) setError("That recording isn't available right now.");
      } finally {
        if (token.current === mine) setLoading(false);
      }
    },
    [clear],
  );

  useEffect(() => clear, [clear]);

  return {
    active: state !== null,
    run: state?.run ?? null,
    nowMs: state?.nowMs ?? 0,
    finished: state?.finished ?? false,
    speed: state?.speed ?? 1,
    label: state
      ? recordedLabel({
          captured_at: state.mission.captured_at,
          real_duration_ms: state.mission.real_duration_ms,
          speed: state.speed,
        })
      : null,
    loading,
    error,
    start,
    stop,
  };
}
