"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  frameIndexAt,
  isReplayFinished,
  parseRecordedIndex,
  parseRecordedMission,
  parseTime,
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

/** The recorded mission's last frame, for the small board preview on the Start tab. */
export function useRecordedPreview(key: string | null): MissionRun | null {
  const [state, setState] = useState<{ key: string; run: MissionRun } | null>(null);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    void fetch(`/recorded/missions/${encodeURIComponent(key)}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        const mission = parseRecordedMission(raw);
        if (!cancelled && mission) setState({ key, run: mission.frames[mission.frames.length - 1].run });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key]);
  return state && state.key === key ? state.run : null;
}

type ReplayState = {
  mission: RecordedMission;
  speed: number;
  paused: boolean;
  run: MissionRun;
  nowMs: number;
  finished: boolean;
};

const TICK_MS = 250;

/**
 * Replays a recorded mission through the same live view. Every 250 ms the
 * recording's own clock moves on by (real time x speed), unless paused, and
 * the latest frame whose t_ms has been reached is shown, with a "virtual now"
 * so the elapsed timers read like they did in the real run.
 */
export function useMissionReplay() {
  const [state, setState] = useState<ReplayState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const token = useRef(0);
  // The recording's clock lives in a ref: ticks must not restart when the speed changes.
  const clock = useRef({ elapsed: 0, last: 0, speed: 3, paused: false });
  const missionRef = useRef<RecordedMission | null>(null);

  const clear = useCallback(() => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const apply = useCallback(() => {
    const mission = missionRef.current;
    if (!mission) return;
    const c = clock.current;
    const now = Date.now();
    const lastT = mission.frames[mission.frames.length - 1].t_ms;
    if (!c.paused) c.elapsed = Math.min(c.elapsed + (now - c.last) * c.speed, lastT);
    c.last = now;
    const frame = mission.frames[frameIndexAt(mission.frames, c.elapsed)];
    const created = parseTime(frame.run.created_at) ?? now;
    const finished = isReplayFinished(mission.frames, c.elapsed);
    setState({ mission, speed: c.speed, paused: c.paused, run: frame.run, nowMs: created + c.elapsed, finished });
    if (finished) clear();
  }, [clear]);

  const stop = useCallback(() => {
    token.current += 1;
    clear();
    missionRef.current = null;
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
        const res = await fetch(`/recorded/missions/${encodeURIComponent(key)}.json`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const mission = parseRecordedMission(await res.json());
        if (!mission) throw new Error("malformed");
        if (token.current !== mine) return;
        missionRef.current = mission;
        clock.current = { elapsed: 0, last: Date.now(), speed, paused: false };
        apply();
        if (!isReplayFinished(mission.frames, 0)) timer.current = setInterval(apply, TICK_MS);
      } catch {
        if (token.current === mine) setError("That recording isn't available right now.");
      } finally {
        if (token.current === mine) setLoading(false);
      }
    },
    [clear, apply],
  );

  const setSpeed = useCallback(
    (speed: number) => {
      apply(); // book the time already played at the old speed
      clock.current.speed = speed;
      apply();
    },
    [apply],
  );

  const setPaused = useCallback(
    (paused: boolean) => {
      apply();
      clock.current.paused = paused;
      clock.current.last = Date.now();
      apply();
      // No timer while paused; one again on resume (unless the recording is over).
      const mission = missionRef.current;
      if (paused) clear();
      else if (mission && !timer.current && !isReplayFinished(mission.frames, clock.current.elapsed)) {
        timer.current = setInterval(apply, TICK_MS);
      }
    },
    [apply, clear],
  );

  /** Play it again from the start (after it finished). */
  const restart = useCallback(() => {
    const mission = missionRef.current;
    if (!mission) return;
    clear();
    clock.current = { elapsed: 0, last: Date.now(), speed: clock.current.speed, paused: false };
    apply();
    timer.current = setInterval(apply, TICK_MS);
  }, [clear, apply]);

  useEffect(() => clear, [clear]);

  return {
    active: state !== null,
    run: state?.run ?? null,
    nowMs: state?.nowMs ?? 0,
    finished: state?.finished ?? false,
    speed: state?.speed ?? 3,
    paused: state?.paused ?? false,
    capturedAt: state?.mission.captured_at ?? null,
    realDurationMs: state?.mission.real_duration_ms ?? null,
    loading,
    error,
    start,
    stop,
    setSpeed,
    setPaused,
    restart,
  };
}
