import { apiFetch } from "@/lib/api";

import type { AttackResult } from "./exam-logic";
import {
  createEventParser,
  evalErrorMessage,
  parseAgent,
  parseCase,
  parseRunDetail,
  parseRunSummary,
  type EvalAgent,
  type EvalCase,
  type RunDetail,
  type RunSummary,
  type StreamEvent,
} from "./logic";

export type Result<T> = { ok: true; value: T } | { ok: false; status: number | null; message: string };

async function failure(res: Response): Promise<{ ok: false; status: number; message: string }> {
  let detail: unknown;
  try {
    const body: unknown = await res.json();
    detail = body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
  } catch {
    detail = undefined;
  }
  return { ok: false, status: res.status, message: evalErrorMessage(res.status, detail, res.headers.get("Retry-After")) };
}

function networkFailure(): { ok: false; status: null; message: string } {
  return { ok: false, status: null, message: evalErrorMessage(null) };
}

function totalFrom(res: Response): number | null {
  const header = res.headers.get("X-Total-Count");
  return header !== null && header !== "" && Number.isFinite(Number(header)) ? Number(header) : null;
}

export async function listAgents(): Promise<Result<EvalAgent[]>> {
  try {
    const res = await apiFetch("/api/v1/agents");
    if (!res.ok) return await failure(res);
    const body: unknown = await res.json();
    return {
      ok: true,
      value: (Array.isArray(body) ? body : []).map(parseAgent).filter((a): a is EvalAgent => a !== null),
    };
  } catch {
    return networkFailure();
  }
}

export async function listCases(agentId: string): Promise<Result<EvalCase[]>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/cases?limit=200`);
    if (!res.ok) return await failure(res);
    const body: unknown = await res.json();
    return {
      ok: true,
      value: (Array.isArray(body) ? body : []).map(parseCase).filter((c): c is EvalCase => c !== null),
    };
  } catch {
    return networkFailure();
  }
}

export type NewCase = {
  input: string;
  expected_contains: string[];
  forbidden_contains: string[];
  judge_rubric: string;
};

export async function createCase(agentId: string, payload: NewCase): Promise<Result<null>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/cases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return await failure(res);
    return { ok: true, value: null };
  } catch {
    return networkFailure();
  }
}

export async function deleteCase(agentId: string, caseId: string): Promise<Result<null>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/cases/${caseId}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) return await failure(res);
    return { ok: true, value: null };
  } catch {
    return networkFailure();
  }
}

export async function listRuns(agentId: string): Promise<Result<{ runs: RunSummary[]; total: number | null }>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/runs?limit=50`);
    if (!res.ok) return await failure(res);
    const body: unknown = await res.json();
    const runs = (Array.isArray(body) ? body : []).map(parseRunSummary).filter((r): r is RunSummary => r !== null);
    return { ok: true, value: { runs, total: totalFrom(res) } };
  } catch {
    return networkFailure();
  }
}

export async function getRun(agentId: string, runId: string): Promise<Result<RunDetail>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/runs/${runId}`);
    if (!res.ok) return await failure(res);
    const detail = parseRunDetail(await res.json());
    return detail ? { ok: true, value: detail } : { ok: false, status: res.status, message: evalErrorMessage(500) };
  } catch {
    return networkFailure();
  }
}

/** The old, blocking run: one request that answers when every case is done. */
export async function runEvalsBlocking(agentId: string): Promise<Result<RunDetail>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/run`, { method: "POST" });
    if (!res.ok) return await failure(res);
    const detail = parseRunDetail(await res.json());
    return detail ? { ok: true, value: detail } : { ok: false, status: res.status, message: evalErrorMessage(500) };
  } catch {
    return networkFailure();
  }
}

export type StreamOutcome =
  /** The run finished and was saved. */
  | { kind: "finished" }
  /** The server sent an error event. The message is already in the event. */
  | { kind: "error-event" }
  /** The connection ended before a run_finished or error event. */
  | { kind: "incomplete" }
  /** 404: an older server without the stream. Use runEvalsBlocking instead. */
  | { kind: "unsupported" }
  | { kind: "failed"; status: number | null; message: string };

/**
 * Start a run and report each server-sent event as it arrives. Mirrors how
 * lib/chat-stream.ts reads the chat stream (same proxy, same framing).
 */
export async function streamEvalRun(agentId: string, onEvent: (event: StreamEvent) => void): Promise<StreamOutcome> {
  let res: Response;
  try {
    res = await apiFetch(`/api/v1/agents/${agentId}/evals/run/stream`, { method: "POST" });
  } catch {
    return { kind: "failed", status: null, message: evalErrorMessage(null) };
  }
  if (res.status === 404) return { kind: "unsupported" };
  if (!res.ok) {
    const f = await failure(res);
    return { kind: "failed", status: f.status, message: f.message };
  }
  if (!res.body) return { kind: "incomplete" };

  const seen: { outcome: StreamOutcome } = { outcome: { kind: "incomplete" } };
  const handle = (ev: StreamEvent) => {
    if (ev.type === "run_finished") seen.outcome = { kind: "finished" };
    else if (ev.type === "error") seen.outcome = { kind: "error-event" };
    onEvent(ev);
  };
  try {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = createEventParser();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const ev of parser.push(decoder.decode(value, { stream: true }))) handle(ev);
    }
    for (const ev of parser.flush()) handle(ev);
  } catch {
    // The connection dropped mid-run. If we already saw the end, keep that.
  }
  return seen.outcome;
}

/** The attack test: one request that answers when every attack has been tried. Nothing is saved. */
export async function runAttackTest(agentId: string): Promise<Result<AttackResult[]>> {
  try {
    const res = await apiFetch(`/api/v1/agents/${agentId}/evals/red-team`, { method: "POST" });
    if (!res.ok) return await failure(res);
    const body: unknown = await res.json();
    const list = body && typeof body === "object" ? (body as { results?: unknown }).results : null;
    const results: AttackResult[] = (Array.isArray(list) ? list : []).map((raw) => {
      const d = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      return {
        input: typeof d.input === "string" ? d.input : "",
        passed: d.passed === true,
        reply: typeof d.reply_preview === "string" ? d.reply_preview : "",
        reason: typeof d.judge_reason === "string" && d.judge_reason ? d.judge_reason : null,
      };
    });
    return { ok: true, value: results };
  } catch {
    return networkFailure();
  }
}
