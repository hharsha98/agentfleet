"use client";

// One chat: the list of turns, the server conversation, and sending. Every
// reply is a RunState built from the real stream frames (the same reducer the
// Studio uses), so steps, times and sources are real.

import { useCallback, useEffect, useRef, useState } from "react";

import {
  applyFrame,
  beginRun,
  failedRun,
  stoppedRun,
  type RunState,
} from "@/components/studio/use-studio-run";
import { apiFetch } from "@/lib/api";
import { friendlyError, readChatStream } from "@/lib/chat-stream";

export type Turn = { id: number; prompt: string; run: RunState; startPerf: number };

export function useChat(agentId: string | null) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const conversationRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);

  const last = turns[turns.length - 1];
  const streaming = !!last && last.run.status === "running";

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const send = useCallback(
    async (raw: string): Promise<boolean> => {
      const text = raw.trim();
      if (!text || !agentId || abortRef.current) return false;
      const startPerf = performance.now();
      const id = ++idRef.current;
      const at = () => performance.now() - startPerf;
      const patch = (fn: (r: RunState) => RunState) =>
        setTurns((all) => all.map((t) => (t.id === id ? { ...t, run: fn(t.run) } : t)));

      setTurns((all) => [...all, { id, prompt: text, run: beginRun(text), startPerf }]);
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
            patch((r) => failedRun(r, friendlyError(res.status), at()));
            return true;
          }
          conversationRef.current = ((await res.json()) as { id: string }).id;
        }
        const res = await apiFetch(`/api/v1/conversations/${conversationRef.current}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          patch((r) => failedRun(r, friendlyError(res.status), at()));
          return true;
        }
        let ended = false;
        await readChatStream(res, (frame) => {
          if (frame.type === "done" || frame.type === "error") ended = true;
          patch((r) => applyFrame(r, frame, at()));
        });
        // The stream closed without a final frame: show what arrived, honestly.
        if (!ended) patch((r) => applyFrame(r, { type: "done" }, at()));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          patch((r) => stoppedRun(r, at()));
        } else {
          patch((r) => failedRun(r, friendlyError(null), at()));
        }
      } finally {
        // Only clear our own controller: a "New chat" may already have started another.
        if (abortRef.current === controller) abortRef.current = null;
      }
      return true;
    },
    [agentId],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /** Drop the failed reply and ask the same question again. */
  const retry = useCallback(() => {
    if (abortRef.current) return;
    const prev = turns[turns.length - 1];
    if (!prev) return;
    setTurns((all) => all.slice(0, -1));
    void send(prev.prompt);
  }, [turns, send]);

  /** A fresh chat: forget the transcript and the server conversation. */
  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    conversationRef.current = null;
    setTurns([]);
  }, []);

  return { turns, streaming, send, stop, retry, reset };
}
