// The pure part of a Studio run: what a run looks like, how each stream frame
// changes it, how a saved conversation becomes runs again, and how several
// runs of one conversation (a thread of follow-ups) are kept together. No
// React in here, so all of it is tested in plain node. Chat uses it too.

import {
  friendlyError,
  type ChatFrame,
  type ChatUsage,
} from "@/lib/chat-stream";
import { askedText } from "@/lib/asked-text";
import { modelName } from "@/lib/model-name";
import { parseToolData, type ToolData } from "@/lib/tool-data";

import { describeCall, summarizeToolResult } from "./tool-meta";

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
  /** The complete result (rows, links, videos, passages), when the server sent it. */
  data?: ToolData;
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

function closeRunning(steps: Step[], at: number, to: StepStatus): Step[] {
  return steps.map((s) => (s.status === "running" ? { ...s, status: to, endedAt: at } : s));
}

/** Fold one stream frame into a run. Shared by Studio and Chat. */
export function applyFrame(state: RunState, frame: ChatFrame, at: number): RunState {
  if (state.status !== "running") return state;
  // Not length + 1: reset_answer removes a step from the middle, and ids must stay unique.
  const nextId = (state.steps[state.steps.length - 1]?.id ?? 0) + 1;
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
      const summary = summarizeToolResult(frame.name, frame.preview, frame.data);
      if (idx >= 0) {
        steps[idx] = {
          ...steps[idx],
          status: "done",
          endedAt: at,
          summary,
          preview: frame.preview,
          data: frame.data,
        };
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
          data: frame.data,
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
    case "reset_answer":
      // The text so far only announced a tool call. It goes, and so does its "writing" step.
      return { ...state, answer: "", steps: state.steps.filter((s) => s.kind !== "write") };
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
        modelLabel: frame.model_label ? modelName(frame.model_label) : state.modelLabel,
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

// -- A thread: the turns of one conversation -----------------------------------------------------

/**
 * One conversation as the page shows it: the current turn (`run`), the turns
 * that come before it and the turns that come after it. A live thread only
 * grows at the end (`before` fills up as follow-ups are asked). A saved thread
 * opens on its first question, with the follow-ups waiting in `after`.
 */
export type Thread = { run: RunState; before: RunState[]; after: RunState[] };

export const EMPTY_THREAD: Thread = { run: IDLE_RUN, before: [], after: [] };

export type ThreadAction =
  | { type: "begin"; prompt: string; mode: RunMode; keep?: boolean }
  | { type: "frame"; frame: ChatFrame; at: number }
  | { type: "fail"; message: string; at: number }
  | { type: "stopped"; at: number }
  | { type: "load"; runs: RunState[] }
  | { type: "reset" };

/** A turn worth keeping above the next one: it finished (or was stopped) with an answer. */
function worthKeeping(run: RunState): boolean {
  return (run.status === "done" || run.status === "stopped") && run.answer.trim().length > 0;
}

export function threadReducer(state: Thread, action: ThreadAction): Thread {
  switch (action.type) {
    case "begin": {
      const before = action.keep ? (worthKeeping(state.run) ? [...state.before, state.run] : state.before) : [];
      return { run: beginRun(action.prompt, action.mode), before, after: [] };
    }
    case "frame":
      return { ...state, run: applyFrame(state.run, action.frame, action.at) };
    case "fail":
      return { ...state, run: failedRun(state.run, action.message, action.at) };
    case "stopped":
      return { ...state, run: stoppedRun(state.run, action.at) };
    case "load": {
      if (action.runs.length === 0) return EMPTY_THREAD;
      return { run: action.runs[0], before: [], after: action.runs.slice(1) };
    }
    case "reset":
      return EMPTY_THREAD;
    default:
      return state;
  }
}

// -- Recorded runs --------------------------------------------------------------------------------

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

// -- Saved conversations ----------------------------------------------------------------------------

type RawToolCall = Record<string, unknown>;
export type RawMessage = {
  role?: string;
  content?: string | null;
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

function runFromTurn(slice: RawMessage[]): RunState {
  const prompt = askedText(slice[0]?.content ?? "");
  const steps: Step[] = [];
  let answer = "";
  let latency: number | null = null;
  for (const m of slice.slice(1)) {
    if (m.role === "assistant") {
      for (const tc of m.tool_calls ?? []) {
        const { name, args } = toolCallInfo(tc);
        // The API keeps the result inside the call; older rows have separate tool messages.
        const preview = typeof tc.result_preview === "string" ? tc.result_preview : undefined;
        const data = parseToolData(tc.data);
        steps.push({
          id: steps.length + 1,
          kind: "tool",
          tool: name,
          label: describeCall(name, args),
          status: "done",
          startedAt: 0,
          args,
          preview,
          summary: preview !== undefined ? summarizeToolResult(name, preview, data) : undefined,
          data,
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
  return { status: "done", mode: "history", prompt, steps, answer, finishedMs: latency };
}

/** One finished, read-only run for every question in a saved conversation, in the order asked. */
export function runsFromConversation(messages: RawMessage[]): RunState[] {
  const starts: number[] = [];
  messages.forEach((m, i) => {
    if (m.role === "user") starts.push(i);
  });
  return starts.map((from, k) => runFromTurn(messages.slice(from, starts[k + 1] ?? messages.length)));
}
