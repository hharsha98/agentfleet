"use client";

// Owns one Studio run: starts a conversation, streams the answer, and turns
// the real stream frames into a timeline of steps. Nothing here is faked:
// every step, every time and every source comes from a frame the server sent
// (or from a recorded run that is always labelled as such by the caller).

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import {
  friendlyError,
  normalizeFrame,
  readChatStream,
  type ChatFrame,
  type ChatUsage,
} from "@/lib/chat-stream";

import { describeCall, extractSources, summarizeToolResult, type Source } from "./tool-meta";

export type StepKind = "tool" | "notice" | "write" | "guard";
export type StepStatus = "running" | "done" | "failed";

export type Step = {
  id: number;
  kind: StepKind;
  tool?: string;
  label: string;
  status: StepStatus;
  startedAt: number;
  endedAt?: number;
  summary?: string;
  preview?: string;
  /** The tool call's arguments (used to link a source to the step that read it). */
  args?: Record<string, unknown>;
};

export type RunStatus = "idle" | "running" | "done" | "error" | "stopped";
export type RunMode = "live" | "replay" | "history";

export type RunState = {
  status: RunStatus;
  mode: RunMode;
  prompt: string;
  steps: Step[];
  answer: string;
  error?: string;
  modelLabel?: string;
  usage?: ChatUsage;
  /** Elapsed ms (in the run's own clock) when it ended. */
  finishedMs: number | null;
};

export const IDLE_RUN: RunState = {
  status: "idle",
  mode: "live",
  prompt: "",
  steps: [],
  answer: "",
  finishedMs: null,
};

type Action =
  | { type: "begin"; prompt: string; mode: RunMode }
  | { type: "frame"; frame: ChatFrame; at: number }
  | { type: "fail"; message: string; at: number }
  | { type: "stopped"; at: number }
  | { type: "load"; state: RunState }
  | { type: "reset" };

function closeRunning(steps: Step[], at: number, to: StepStatus): Step[] {
  return steps.map((s) => (s.status === "running" ? { ...s, status: to, endedAt: at } : s));
}

/** Fold one stream frame into a run. Shared by Studio and Chat. */
export function applyFrame(state: RunState, frame: ChatFrame, at: number): RunState {
  if (state.status !== "running") return state;
  const nextId = state.steps.length + 1;
  switch (frame.type) {
    case "tool_call":
      return {
        ...state,
        steps: [
          ...state.steps,
          {
            id: nextId,
            kind: "tool",
            tool: frame.name,
            label: describeCall(frame.name, frame.arguments),
            status: "running",
            startedAt: at,
            args: frame.arguments,
          },
        ],
      };
    case "tool_result": {
      const steps = [...state.steps];
      const idx = steps.findIndex(
        (s) => s.kind === "tool" && s.tool === frame.name && s.status === "running",
      );
      const summary = summarizeToolResult(frame.name, frame.preview);
      if (idx >= 0) {
        steps[idx] = { ...steps[idx], status: "done", endedAt: at, summary, preview: frame.preview };
      } else {
        steps.push({
          id: nextId,
          kind: "tool",
          tool: frame.name,
          label: describeCall(frame.name, {}),
          status: "done",
          startedAt: at,
          endedAt: at,
          summary,
          preview: frame.preview,
        });
      }
      return { ...state, steps };
    }
    case "notice":
      return {
        ...state,
        steps: [
          ...state.steps,
          {
            id: nextId,
            kind: "notice",
            label: frame.message || "The assistant switched to another model.",
            status: "done",
            startedAt: at,
            endedAt: at,
          },
        ],
      };
    case "guardrail":
      return {
        ...state,
        steps: [
          ...state.steps,
          {
            id: nextId,
            kind: "guard",
            label: "A safety check flagged part of a tool result, so it was handled with extra care.",
            status: "done",
            startedAt: at,
            endedAt: at,
          },
        ],
      };
    case "token": {
      const hasWrite = state.steps.some((s) => s.kind === "write");
      const steps = hasWrite
        ? state.steps
        : [
            ...state.steps,
            {
              id: nextId,
              kind: "write" as const,
              label: "Writing the answer",
              status: "running" as const,
              startedAt: at,
            },
          ];
      return { ...state, steps, answer: state.answer + frame.content };
    }
    case "error":
      return {
        ...state,
        status: "error",
        error: frame.message || friendlyError(500),
        steps: closeRunning(state.steps, at, "failed"),
        finishedMs: at,
      };
    case "done":
      return {
        ...state,
        status: "done",
        steps: closeRunning(state.steps, at, "done"),
        usage: frame.usage,
        modelLabel: frame.model_label ?? state.modelLabel,
        finishedMs: at,
      };
    default:
      return state;
  }
}

/** A run that ended with an error (network, rate limit, server). */
export function failedRun(state: RunState, message: string, at: number): RunState {
  return {
    ...state,
    status: "error",
    error: message,
    steps: closeRunning(state.steps, at, "failed"),
    finishedMs: at,
  };
}

/** A run the person stopped. The answer so far is kept. */
export function stoppedRun(state: RunState, at: number): RunState {
  return {
    ...state,
    status: "stopped",
    steps: closeRunning(state.steps, at, "done"),
    finishedMs: at,
  };
}

/** A fresh run that has just started. */
export function beginRun(prompt: string, mode: RunMode = "live"): RunState {
  return { ...IDLE_RUN, status: "running", mode, prompt };
}

function reducer(state: RunState, action: Action): RunState {
  switch (action.type) {
    case "begin":
      return beginRun(action.prompt, action.mode);
    case "frame":
      return applyFrame(state, action.frame, action.at);
    case "fail":
      return failedRun(state, action.message, action.at);
    case "stopped":
      return stoppedRun(state, action.at);
    case "load":
      return action.state;
    case "reset":
      return IDLE_RUN;
    default:
      return state;
  }
}

// -- Recorded runs (Contract 6) -------------------------------------------------

export type Recording = {
  agent_slug?: string;
  prompt: string;
  captured_at?: string;
  real_duration_ms?: number;
  model_label?: string;
  events: { t_ms: number; event: unknown }[];
};

export function parseRecording(raw: unknown): Recording | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.events) || r.events.length === 0 || typeof r.prompt !== "string") return null;
  const events = r.events
    .filter((e): e is { t_ms: number; event: unknown } => {
      return !!e && typeof e === "object" && typeof (e as { t_ms?: unknown }).t_ms === "number";
    })
    .map((e) => ({ t_ms: e.t_ms, event: e.event }));
  if (events.length === 0) return null;
  return {
    agent_slug: typeof r.agent_slug === "string" ? r.agent_slug : undefined,
    prompt: r.prompt,
    captured_at: typeof r.captured_at === "string" ? r.captured_at : undefined,
    real_duration_ms: typeof r.real_duration_ms === "number" ? r.real_duration_ms : undefined,
    model_label: typeof r.model_label === "string" ? r.model_label : undefined,
    events,
  };
}

// -- Saved conversations (Contract 3) ---------------------------------------------

type RawToolCall = Record<string, unknown>;
type RawMessage = {
  role?: string;
  content?: string;
  tool_calls?: RawToolCall[] | null;
  latency_ms?: number | null;
};

function toolCallInfo(tc: RawToolCall): { name: string; args: Record<string, unknown> } {
  const fn = tc.function && typeof tc.function === "object" ? (tc.function as RawToolCall) : null;
  const name = String(tc.name ?? fn?.name ?? "tool");
  let args: unknown = tc.arguments ?? tc.args ?? fn?.arguments ?? {};
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      args = {};
    }
  }
  return {
    name,
    args: args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {},
  };
}

/** Build a finished, read-only run from GET /api/v1/conversations/{id}. */
export function runFromConversation(messages: RawMessage[]): RunState {
  let start = 0;
  messages.forEach((m, i) => {
    if (m.role === "user") start = i;
  });
  const slice = messages.slice(start);
  const prompt = slice[0]?.role === "user" ? (slice[0].content ?? "") : "";
  const steps: Step[] = [];
  let answer = "";
  let latency: number | null = null;
  for (const m of slice.slice(1)) {
    if (m.role === "assistant") {
      for (const tc of m.tool_calls ?? []) {
        const { name, args } = toolCallInfo(tc);
        steps.push({
          id: steps.length + 1,
          kind: "tool",
          tool: name,
          label: describeCall(name, args),
          status: "done",
          startedAt: 0,
          args,
        });
      }
      if (m.content) answer = m.content;
      if (typeof m.latency_ms === "number") latency = m.latency_ms;
    } else if (m.role === "tool") {
      const pending = steps.find((s) => s.kind === "tool" && s.preview === undefined);
      if (pending) {
        pending.preview = m.content ?? "";
        pending.summary = summarizeToolResult(pending.tool, m.content ?? undefined);
      }
    }
  }
  if (answer) {
    steps.push({
      id: steps.length + 1,
      kind: "write",
      label: "Wrote the answer",
      status: "done",
      startedAt: 0,
    });
  }
  return {
    status: "done",
    mode: "history",
    prompt,
    steps,
    answer,
    finishedMs: latency,
  };
}

// -- The hook ---------------------------------------------------------------------------

export function useStudioRun(agentId: string) {
  const [run, dispatch] = useReducer(reducer, IDLE_RUN);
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
      dispatch({ type: "begin", prompt: text, mode: "live" });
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
            dispatch({ type: "fail", message: friendlyError(res.status), at: at() });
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
          dispatch({ type: "fail", message: friendlyError(res.status), at: at() });
          return;
        }
        let ended = false;
        await readChatStream(res, (frame) => {
          if (frame.type === "done" || frame.type === "error") ended = true;
          dispatch({ type: "frame", frame, at: at() });
        });
        if (!ended) {
          // Stream closed without a final frame: show what we have honestly.
          dispatch({ type: "frame", frame: { type: "done" }, at: at() });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          dispatch({ type: "stopped", at: at() });
        } else {
          dispatch({ type: "fail", message: friendlyError(null), at: at() });
        }
      } finally {
        abortRef.current = null;
      }
    },
    [agentId, clearTimers],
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

  const loadHistory = useCallback(
    async (conversationId: string): Promise<boolean> => {
      if (abortRef.current) return false;
      clearTimers();
      try {
        const res = await apiFetch(`/api/v1/conversations/${conversationId}`);
        if (!res.ok) return false;
        const body = (await res.json()) as { messages?: RawMessage[] };
        dispatch({ type: "load", state: runFromConversation(body.messages ?? []) });
        conversationRef.current = null;
        setConversationReady(false);
        return true;
      } catch {
        return false;
      }
    },
    [clearTimers],
  );

  const reset = useCallback(() => {
    clearTimers();
    abortRef.current?.abort();
    conversationRef.current = null;
    setConversationReady(false);
    dispatch({ type: "reset" });
  }, [clearTimers]);

  const sources: Source[] = extractSources(
    run.steps.map((s) => s.preview ?? "").filter(Boolean),
    run.answer,
  );

  return {
    run,
    sources,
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
    reset,
  };
}
