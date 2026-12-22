"use client";

// Owns one Studio conversation: starts it, streams the answer, and turns the
// real stream frames into steps. Nothing here is faked: every step, every time
// and every source comes from a frame the server sent (or from a recorded run
// that is always labelled as such by the caller). The pure parts live in
// run-state.ts; this file only adds React state, timers and the network.

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { friendlyError, normalizeFrame, readChatStream } from "@/lib/chat-stream";
import { remember } from "@/lib/trail";

import {
  EMPTY_THREAD,
  runsFromConversation,
  threadReducer,
  type RawMessage,
  type Recording,
  type ThreadAction,
} from "./run-state";

export * from "./run-state";

// -- The hook ---------------------------------------------------------------------------

export function useStudioRun(agentId: string, slug: string) {
  const [thread, dispatch] = useReducer(threadReducer, EMPTY_THREAD);
  const run = thread.run;
  const [speed, setSpeed] = useState<1 | 3>(1);
  const [now, setNow] = useState(0);
  const [startAt, setStartAt] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [conversationReady, setConversationReady] = useState(false);

  const conversationRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startRef = useRef(0);
  const speedRef = useRef<1 | 3>(1);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const lastPromptRef = useRef("");
  const lastWasFollowUp = useRef(false);
  // Bumped whenever the screen's run is replaced, so a slow old answer cannot overwrite the live one.
  const epochRef = useRef(0);

  const running = run.status === "running";

  // Real timer: only ticks while something is actually running.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(id);
  }, [running]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  useEffect(
    () => () => {
      clearTimers();
      abortRef.current?.abort();
    },
    [clearTimers],
  );

  const elapsedMs = running
    ? Math.max(0, (Math.max(now, startAt) - startAt) * speed)
    : (run.finishedMs ?? 0);

  const send = useCallback(
    async (prompt: string, opts: { followUp?: boolean } = {}) => {
      const text = prompt.trim();
      if (!text || abortRef.current) return;
      const epoch = ++epochRef.current;
      // After "New request" or another run took the screen, this one stays silent.
      const say = (action: ThreadAction) => {
        if (epoch === epochRef.current) dispatch(action);
      };
      clearTimers();
      lastPromptRef.current = text;
      lastWasFollowUp.current = !!opts.followUp;
      if (!opts.followUp) {
        conversationRef.current = null;
        setConversationReady(false);
      }
      speedRef.current = 1;
      setSpeed(1);
      startRef.current = performance.now();
      setNow(startRef.current);
      setStartAt(startRef.current);
      dispatch({ type: "begin", prompt: text, mode: "live", keep: !!opts.followUp });
      const at = () => performance.now() - startRef.current;
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        if (!conversationRef.current) {
          const res = await apiFetch("/api/v1/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agent_id: agentId }),
            signal: controller.signal,
          });
          if (!res.ok) {
            say({ type: "fail", message: friendlyError(res.status), at: at() });
            return;
          }
          conversationRef.current = ((await res.json()) as { id: string }).id;
          setConversationReady(true);
        }
        const res = await apiFetch(`/api/v1/conversations/${conversationRef.current}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          say({ type: "fail", message: friendlyError(res.status), at: at() });
          return;
        }
        const id = conversationRef.current;
        if (id) remember({ kind: "chat", id, title: text, href: `/agents/${encodeURIComponent(slug)}?open=${encodeURIComponent(id)}` });
        let ended = false;
        await readChatStream(res, (frame) => {
          if (frame.type === "done" || frame.type === "error") ended = true;
          say({ type: "frame", frame, at: at() });
        });
        if (!ended) {
          // Stream closed without a final frame: show what we have honestly.
          say({ type: "frame", frame: { type: "done" }, at: at() });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          say({ type: "stopped", at: at() });
        } else {
          say({ type: "fail", message: friendlyError(null), at: at() });
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [agentId, slug, clearTimers],
  );

  const retry = useCallback(() => {
    if (lastPromptRef.current) void send(lastPromptRef.current, { followUp: lastWasFollowUp.current });
  }, [send]);

  const stop = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
    } else if (timersRef.current.length > 0) {
      clearTimers();
      dispatch({ type: "stopped", at: (performance.now() - startRef.current) * speedRef.current });
    }
  }, [clearTimers]);

  const replay = useCallback(
    (rec: Recording, rate: 1 | 3) => {
      if (abortRef.current) return;
      epochRef.current += 1;
      clearTimers();
      speedRef.current = rate;
      setSpeed(rate);
      startRef.current = performance.now();
      setNow(startRef.current);
      setStartAt(startRef.current);
      conversationRef.current = null;
      setConversationReady(false);
      dispatch({ type: "begin", prompt: rec.prompt, mode: "replay" });
      let sawEnd = false;
      for (const ev of rec.events) {
        const frame = normalizeFrame(ev.event);
        if (!frame) continue;
        if (frame.type === "done" || frame.type === "error") sawEnd = true;
        const withLabel =
          frame.type === "done" && !frame.model_label && rec.model_label
            ? { ...frame, model_label: rec.model_label }
            : frame;
        timersRef.current.push(
          setTimeout(() => dispatch({ type: "frame", frame: withLabel, at: ev.t_ms }), ev.t_ms / rate),
        );
      }
      if (!sawEnd) {
        const last = rec.events[rec.events.length - 1].t_ms + 200;
        timersRef.current.push(
          setTimeout(() => dispatch({ type: "frame", frame: { type: "done" }, at: last }), last / rate),
        );
      }
    },
    [clearTimers],
  );

  /** Shows a saved run. True when it is on screen, false when it could not be read,
      null when something newer took its place while it was loading. */
  const loadHistory = useCallback(
    async (conversationId: string): Promise<boolean | null> => {
      if (abortRef.current) return false;
      clearTimers();
      const epoch = ++epochRef.current;
      try {
        const res = await apiFetch(`/api/v1/conversations/${encodeURIComponent(conversationId)}`);
        const body = res.ok ? ((await res.json()) as { messages?: RawMessage[] }) : {};
        // A new run was started while this one was on its way: keep the live one.
        if (epoch !== epochRef.current) return null;
        const runs = runsFromConversation(body.messages ?? []);
        if (runs.length === 0) return false;
        dispatch({ type: "load", runs });
        conversationRef.current = null;
        setConversationReady(false);
        return true;
      } catch {
        return epoch === epochRef.current ? false : null;
      }
    },
    [clearTimers],
  );

  /** The first question of a saved conversation (the list only holds a shortened one). */
  const promptOf = useCallback(async (conversationId: string): Promise<string | null> => {
    try {
      const res = await apiFetch(`/api/v1/conversations/${conversationId}`);
      if (!res.ok) return null;
      const body = (await res.json()) as { messages?: RawMessage[] };
      return runsFromConversation(body.messages ?? [])[0]?.prompt ?? null;
    } catch {
      return null;
    }
  }, []);

  const reset = useCallback(() => {
    epochRef.current += 1;
    clearTimers();
    abortRef.current?.abort();
    abortRef.current = null;
    conversationRef.current = null;
    setConversationReady(false);
    dispatch({ type: "reset" });
  }, [clearTimers]);

  return {
    run,
    before: thread.before,
    after: thread.after,
    elapsedMs,
    speed,
    recording,
    setRecording,
    canFollowUp: conversationReady && run.mode === "live" && run.status === "done",
    send,
    retry,
    stop,
    replay,
    loadHistory,
    promptOf,
    reset,
  };
}
