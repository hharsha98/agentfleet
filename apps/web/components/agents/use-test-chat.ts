"use client";

// The workshop's "Test" step. Before saving: one quick answer from the draft's
// own instructions, without its tools. After saving: a real conversation with
// the agent, where every word and every tool step comes from the server's stream.

import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { friendlyError, readChatStream } from "@/lib/chat-stream";
import { modelName } from "@/lib/model-name";
import { plainError } from "@/lib/plain-error";

export type TestState = {
  status: "idle" | "running" | "done" | "failed" | "stopped";
  question: string;
  answer: string;
  /** Plain names of tools the agent really used, in order. */
  tools: string[];
  error: string | null;
  model: string | null;
  /** Answered by a draft that is not saved yet, from its instructions only. */
  quick: boolean;
};

const IDLE: TestState = { status: "idle", question: "", answer: "", tools: [], error: null, model: null, quick: false };

export function useTestChat(agentId: string | null) {
  const [state, setState] = useState<TestState>(IDLE);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const ask = useCallback(
    async (question: string, idOverride?: string) => {
      const text = question.trim();
      const id0 = idOverride ?? agentId;
      if (!id0 || !text || abort.current) return;
      const controller = new AbortController();
      abort.current = controller;
      setState({ ...IDLE, status: "running", question: text });
      try {
        const created = await apiFetch("/api/v1/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agent_id: id0 }),
          signal: controller.signal,
        });
        if (!created.ok) {
          setState((s) => ({ ...s, status: "failed", error: friendlyError(created.status) }));
          return;
        }
        const { id } = (await created.json()) as { id: string };
        const res = await apiFetch(`/api/v1/conversations/${id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          setState((s) => ({ ...s, status: "failed", error: friendlyError(res.status) }));
          return;
        }
        let ended = false;
        await readChatStream(res, (frame) => {
          if (frame.type === "token") setState((s) => ({ ...s, answer: s.answer + frame.content }));
          else if (frame.type === "reset_answer") setState((s) => ({ ...s, answer: "" }));
          else if (frame.type === "tool_call") setState((s) => ({ ...s, tools: [...s.tools, frame.name] }));
          else if (frame.type === "error") {
            ended = true;
            setState((s) => ({ ...s, status: "failed", error: frame.message || friendlyError(500) }));
          } else if (frame.type === "done") {
            ended = true;
            setState((s) => ({ ...s, status: s.status === "failed" ? s.status : "done", model: frame.model_label ?? null }));
          }
        });
        if (!ended) setState((s) => (s.status === "running" ? { ...s, status: "done" } : s));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setState((s) => ({ ...s, status: "stopped" }));
        } else {
          setState((s) => ({ ...s, status: "failed", error: friendlyError(null) }));
        }
      } finally {
        abort.current = null;
      }
    },
    [agentId],
  );

  const tryDraft = useCallback(async (question: string, draft: { prompt: string; model: string }) => {
    const text = question.trim();
    if (!text || !draft.model || abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setState({ ...IDLE, status: "running", question: text, quick: true });
    const fail = (error: string) => setState((s) => ({ ...s, status: "failed", error }));
    try {
      const res = await apiFetch("/api/v1/playground/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ system_prompt: draft.prompt, user_message: text, model: draft.model }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => null)) as { output?: unknown; detail?: unknown } | null;
      if (!res.ok) fail(friendlyError(res.status, typeof body?.detail === "string" ? plainError(body.detail) : undefined));
      else if (typeof body?.output !== "string" || !body.output.trim()) fail("The model sent back an empty answer.");
      else setState((s) => ({ ...s, status: "done", answer: body.output as string, model: modelName(draft.model) }));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") setState((s) => ({ ...s, status: "stopped" }));
      else fail(friendlyError(null));
    } finally {
      abort.current = null;
    }
  }, []);

  const stop = useCallback(() => abort.current?.abort(), []);
  const reset = useCallback(() => {
    abort.current?.abort();
    setState(IDLE);
  }, []);

  return { state, ask, tryDraft, stop, reset };
}
