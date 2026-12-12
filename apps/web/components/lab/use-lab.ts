"use client";

// The Lab's data layer: loads state, starts a cycle, polls it once a second,
// replays a recorded run, and performs the human decisions (promote, reject,
// roll back, reset). The page components stay presentational.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { limitMessage } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import { mergeCycle, visibleGenerations } from "./lab-logic";
import { recordedEndMs, replayCycleAt, replayStateAt } from "./recorded";
import type { CycleBody, LabState, Playbook, RecordedBody } from "./types";

const API = "/api/v1/lab";
const MAX_POLL_FAILURES = 6;

export type Note = { kind: "ok" | "info" | "limit" | "error"; text: string };
export type ReplayState = { pos: number; speed: 1 | 3; done: boolean };

const NETWORK_MESSAGE = "We could not reach the lab. Check your connection and try again.";

async function readJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function detailOf(body: unknown): string | null {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
  }
  return null;
}

export function useLab() {
  const [labState, setLabState] = useState<LabState | null>(null);
  const [stateError, setStateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState<CycleBody | null>(null);
  const [watchId, setWatchId] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<RecordedBody | null>(null);
  const [replay, setReplay] = useState<ReplayState | null>(null);
  const [startNote, setStartNote] = useState<Note | null>(null);
  const [actionNote, setActionNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const afterRef = useRef<number | null>(null);

  const loadState = useCallback(async (): Promise<LabState | null> => {
    try {
      const res = await apiFetch(`${API}/state`);
      if (!res.ok) {
        setStateError(
          res.status >= 500
            ? "The lab had a problem loading. It is usually fixed by trying again."
            : `The lab could not be loaded (error ${res.status}).`,
        );
        return null;
      }
      const body = await readJson<LabState>(res);
      if (!body) {
        setStateError("The lab sent back something we could not read. Please try again.");
        return null;
      }
      setLabState(body);
      setStateError(null);
      return body;
    } catch {
      setStateError(NETWORK_MESSAGE);
      return null;
    }
  }, []);

  const attach = useCallback((id: string) => {
    afterRef.current = null;
    setCycle(null);
    setPollError(null);
    setWatchId(id);
  }, []);

  const viewCycle = useCallback(async (id: string) => {
    try {
      const res = await apiFetch(`${API}/cycles/${id}`);
      if (!res.ok) return;
      const body = await readJson<CycleBody>(res);
      if (!body) return;
      setCycle((prev) => (prev && prev.status === "running" ? prev : body));
    } catch {
      // Viewing an old cycle is a nice-to-have; stay quiet if it fails.
    }
  }, []);

  // First load: state, then attach to a running cycle or show the latest one.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const s = await loadState();
      if (cancelled) return;
      setLoading(false);
      if (!s) return;
      if (s.active_cycle_id) {
        attach(s.active_cycle_id);
        return;
      }
      const latest = visibleGenerations(s.generations)
        .filter((g) => g.cycle_id)
        .pop();
      if (latest?.cycle_id) await viewCycle(latest.cycle_id);
    })();
    void (async () => {
      try {
        const res = await apiFetch(`${API}/recorded`);
        if (!res.ok) return;
        const body = await readJson<RecordedBody>(res);
        if (!cancelled && body?.cycle && body.state_before) setRecorded(body);
      } catch {
        // No recording is fine.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadState, attach, viewCycle]);

  // Poll the running cycle once a second until it stops.
  useEffect(() => {
    if (!watchId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const tick = async () => {
      try {
        const query = afterRef.current == null ? "" : `?after=${afterRef.current}`;
        const res = await apiFetch(`${API}/cycles/${watchId}${query}`);
        if (cancelled) return;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await readJson<CycleBody>(res);
        if (!body) throw new Error("unreadable");
        failures = 0;
        setPollError(null);
        afterRef.current = body.next_after;
        setCycle((prev) => mergeCycle(prev, body));
        if (body.status !== "running") {
          await loadState();
          if (!cancelled) setWatchId(null);
          return;
        }
      } catch {
        if (cancelled) return;
        failures += 1;
        if (failures >= MAX_POLL_FAILURES) {
          setPollError(
            "We lost the connection to the running cycle. It may still be running on the server.",
          );
          return;
        }
      }
      timer = setTimeout(tick, 1000);
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [watchId, loadState]);

  // Replay clock: advances a position in the recording's own time.
  const replayActive = replay !== null && !replay.done;
  useEffect(() => {
    if (!replayActive || !recorded) return;
    const end = recordedEndMs(recorded);
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      setReplay((r) => {
        if (!r || r.done) return r;
        const pos = Math.min(end, r.pos + dt * r.speed);
        return { ...r, pos, done: pos >= end };
      });
    }, 100);
    return () => clearInterval(timer);
  }, [replayActive, recorded]);

  const start = useCallback(async () => {
    setReplay(null);
    setStartNote(null);
    setActionNote(null);
    try {
      const res = await apiFetch(`${API}/cycles`, { method: "POST" });
      const body = await readJson<{ cycle_id?: string; detail?: string }>(res);
      if (res.ok && body?.cycle_id) {
        attach(body.cycle_id);
        return;
      }
      if (res.status === 409 && body?.cycle_id) {
        setStartNote({ kind: "info", text: "A cycle is already running, so you are watching it live." });
        attach(body.cycle_id);
        return;
      }
      if (res.status === 429) {
        setStartNote({
          kind: "limit",
          text:
            limitMessage(res.status, body?.detail, res.headers.get("Retry-After")) ??
            detailOf(body) ??
            "The lab has reached today's limit of improvement cycles. You can still watch the recorded run, or try again tomorrow.",
        });
        return;
      }
      setStartNote({
        kind: "error",
        text:
          res.status >= 500
            ? "The lab could not start a cycle right now (the free AI models may be busy). Please try again in a minute."
            : (detailOf(body) ?? "The lab could not start a cycle. Please try again."),
      });
    } catch {
      setStartNote({ kind: "error", text: NETWORK_MESSAGE });
    }
  }, [attach]);

  const startReplay = useCallback(
    (speed: 1 | 3 = 3) => {
      if (!recorded) return;
      setStartNote(null);
      setActionNote(null);
      setReplay({ pos: 0, speed, done: false });
    },
    [recorded],
  );

  const setReplaySpeed = useCallback((speed: 1 | 3) => {
    setReplay((r) => (r ? { ...r, speed } : r));
  }, []);

  const stopReplay = useCallback(() => setReplay(null), []);

  const post = useCallback(
    async (path: string, onOk: (body: unknown) => string, onConflict: string) => {
      setBusy(true);
      setActionNote(null);
      try {
        const res = await apiFetch(`${API}${path}`, { method: "POST" });
        const body = await readJson<unknown>(res);
        if (res.ok) {
          setActionNote({ kind: "ok", text: onOk(body) });
          await loadState();
          return true;
        }
        setActionNote({
          kind: "error",
          text:
            res.status === 409
              ? onConflict
              : (detailOf(body) ?? "That did not work. Please try again."),
        });
      } catch {
        setActionNote({ kind: "error", text: NETWORK_MESSAGE });
      } finally {
        setBusy(false);
      }
      return false;
    },
    [loadState],
  );

  const promote = useCallback(
    (id: string) =>
      post(
        `/generations/${id}/promote`,
        (body) => {
          const champ = (body as { champion?: Playbook } | null)?.champion;
          return champ
            ? `Done: G${champ.generation} is now the champion playbook.`
            : "Done: the new playbook is now the champion.";
        },
        "This playbook can't be promoted any more. It may already have been decided, or its cycle is still running.",
      ),
    [post],
  );

  const reject = useCallback(
    (id: string) =>
      post(
        `/generations/${id}/reject`,
        () => "Rejected. The champion playbook stays exactly as it was.",
        "This playbook can't be rejected any more. It may already have been decided.",
      ),
    [post],
  );

  const rollback = useCallback(
    () =>
      post(
        "/rollback",
        (body) => {
          const champ = (body as { champion?: Playbook } | null)?.champion;
          return champ
            ? `Rolled back: G${champ.generation} is the champion again.`
            : "Rolled back to the previous champion.";
        },
        "There is nothing to roll back to: the lab is already at generation 0.",
      ),
    [post],
  );

  const reset = useCallback(async () => {
    const ok = await post(
      "/reset",
      () => "The lab is reset to a fresh generation 0. Earlier history is archived.",
      "The lab could not be reset right now.",
    );
    if (ok) {
      setCycle(null);
      setWatchId(null);
    }
    return ok;
  }, [post]);

  const retryState = useCallback(async () => {
    setStateError(null);
    setLoading(true);
    const s = await loadState();
    setLoading(false);
    if (s?.active_cycle_id) attach(s.active_cycle_id);
  }, [loadState, attach]);

  const retryWatch = useCallback(() => {
    if (!watchId) return;
    const id = watchId;
    setWatchId(null);
    setPollError(null);
    // Re-attach on the next tick so the polling effect restarts.
    setTimeout(() => {
      afterRef.current = null;
      setWatchId(id);
    }, 0);
  }, [watchId]);

  const dismissActionNote = useCallback(() => setActionNote(null), []);

  const view = useMemo(() => {
    if (replay && recorded) {
      return {
        state: replayStateAt(recorded, replay.done),
        cycle: replayCycleAt(recorded, replay.pos, replay.done),
      };
    }
    return { state: labState, cycle };
  }, [replay, recorded, labState, cycle]);

  const running = replay
    ? !replay.done
    : cycle?.status === "running" || (watchId !== null && cycle === null);

  return {
    state: view.state,
    cycle: view.cycle,
    loading,
    stateError,
    pollError,
    running,
    replay,
    recorded,
    startNote,
    actionNote,
    busy,
    start,
    startReplay,
    setReplaySpeed,
    stopReplay,
    viewCycle,
    promote,
    reject,
    rollback,
    reset,
    retryState,
    retryWatch,
    dismissActionNote,
  };
}
