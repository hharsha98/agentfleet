"use client";

// One chat: the list of turns, the server conversation, and sending. Every
// reply is a RunState built from the real stream frames (the same reducer the
// Studio uses), so steps, times and sources are real.

import { useCallback, useEffect, useRef, useState } from "react";

import {
  applyFrame,
  beginRun,
  failedRun,
  runsFromConversation,
  stoppedRun,
  type RunState,
} from "@/components/studio/use-studio-run";
import { apiFetch } from "@/lib/api";
import { friendlyError, readChatStream } from "@/lib/chat-stream";
import { remember } from "@/lib/trail";

export type Turn = { id: number; prompt: string; run: RunState; startPerf: number };

export function useChat(agentId: string | null) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const conversationRef = useRef<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);
  // Bumped whenever the screen's chat is replaced, so a slow old answer cannot overwrite the live one.
  const epochRef = useRef(0);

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
      epochRef.current += 1;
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
          setConversationId(conversationRef.current);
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
        const chatId = conversationRef.current;
        if (chatId) remember({ kind: "chat", id: chatId, title: text, href: `/chat?conversation=${encodeURIComponent(chatId)}` });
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

  /** Drop the failed reply of the LATEST turn and ask the same question again. */
  const retry = useCallback(() => {
    if (abortRef.current) return;
    const prev = turns[turns.length - 1];
    if (!prev) return;
    setTurns((all) => all.slice(0, -1));
    void send(prev.prompt);
  }, [turns, send]);

  /** A fresh chat: forget the transcript and the server conversation. */
  const reset = useCallback(() => {
    epochRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    conversationRef.current = null;
    setConversationId(null);
    setTurns([]);
  }, []);

  /** Open a saved chat: show its questions and answers and carry on in the same conversation. Returns the agent's id, null when it could not be read, or undefined when a newer chat took its place meanwhile. */
  const load = useCallback(async (openId: string): Promise<string | null | undefined> => {
    abortRef.current?.abort();
    abortRef.current = null;
    const epoch = ++epochRef.current;
    try {
      const res = await apiFetch(`/api/v1/conversations/${encodeURIComponent(openId)}`);
      if (epoch !== epochRef.current) return undefined;
      if (!res.ok) return null;
      const data = (await res.json()) as { agent_id?: string; messages?: Parameters<typeof runsFromConversation>[0] };
      if (epoch !== epochRef.current) return undefined;
      const runs = runsFromConversation(data.messages ?? []);
      conversationRef.current = openId;
      setConversationId(openId);
      setTurns(runs.map((run) => ({ id: ++idRef.current, prompt: run.prompt, run, startPerf: 0 })));
      return data.agent_id ?? null;
    } catch {
      return epoch === epochRef.current ? null : undefined;
    }
  }, []);

  return { turns, streaming, conversationId, send, stop, retry, reset, load };
}
