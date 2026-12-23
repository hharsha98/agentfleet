"use client";

// "Write me an answer from these": sends the question and the found passages to
// the Deep Research agent through the normal conversation API and streams the
// reply. The agent is asked to answer only from the passages.

import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { readChatStream } from "@/lib/chat-stream";

import { answerErrorMessage, buildAnswerPrompt } from "./logic";

const RESEARCH_SLUG = "deep-research";

export type AnswerState =
  | { phase: "idle" }
  | { phase: "working"; text: string; startedAt: number }
  | { phase: "done"; text: string }
  | { phase: "error"; text: string; message: string };

let cachedAgentId: string | null = null;

async function findResearchAgent(signal: AbortSignal): Promise<{ id: string } | { status: number | null }> {
  if (cachedAgentId) return { id: cachedAgentId };
  const res = await apiFetch("/api/v1/agents", { signal });
  if (!res.ok) return { status: res.status };
  const list = (await res.json()) as { id?: unknown; slug?: unknown }[];
  const found = Array.isArray(list) ? list.find((a) => a.slug === RESEARCH_SLUG) : undefined;
  if (!found || typeof found.id !== "string") return { status: 404 };
  cachedAgentId = found.id;
  return { id: found.id };
}

export function useAnswer() {
  const [state, setState] = useState<AnswerState>({ phase: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState({ phase: "idle" });
  }, []);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const write = useCallback(async (question: string, passages: { filename: string; text: string }[]) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let text = "";
    setState({ phase: "working", text: "", startedAt: Date.now() });
    // A newer question or a reset replaces the controller; the old call must then stay silent.
    const current = () => abortRef.current === controller;
    const fail = (status: number | null) => {
      if (current()) setState({ phase: "error", text, message: answerErrorMessage(status) });
    };
    try {
      const agent = await findResearchAgent(controller.signal);
      if (!("id" in agent)) return fail(agent.status);
      const created = await apiFetch("/api/v1/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agent.id }),
        signal: controller.signal,
      });
      if (!created.ok) return fail(created.status);
      const { id } = (await created.json()) as { id: string };
      const res = await apiFetch(`/api/v1/conversations/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: buildAnswerPrompt(question, passages) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return fail(res.status);
      let failed = false;
      await readChatStream(res, (frame) => {
        if (!current()) return;
        if (frame.type === "token") {
          text += frame.content;
          setState({ phase: "working", text, startedAt: Date.now() });
        } else if (frame.type === "reset_answer") {
          text = "";
        } else if (frame.type === "error") {
          failed = true;
        }
      });
      if (!current()) return;
      if (failed || !text.trim()) return fail(failed ? 500 : 502);
      setState({ phase: "done", text });
    } catch (err) {
      if (!current()) return;
      if (err instanceof DOMException && err.name === "AbortError") {
        setState(text.trim() ? { phase: "done", text } : { phase: "idle" });
      } else {
        fail(null);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, []);

  return { state, write, stop, reset };
}
