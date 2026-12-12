// Pure helpers for the Eval Center page. No React (one pure import, ../dash/format),
// so they can be unit-tested in plain node (see logic.test.ts).

import { limitMessage } from "../dash/format";

// ---------- Data shapes (everything the server may omit is handled) ----------

export type EvalAgent = { id: string; slug: string; name: string; description: string };

export type EvalCase = {
  id: string;
  input: string;
  expected_contains: string[];
  forbidden_contains: string[];
  judge_rubric: string;
};

export type RunSummary = {
  id: string;
  total: number;
  passed: number;
  created_at: string;
  /** True for the one invented run the server seeds. Never counts as a real result. */
  sample: boolean;
};

export type CheckKind = "must_include" | "must_not_include" | "judge";
export type CheckResult = { kind: CheckKind; text: string; passed: boolean };

/** One case result as stored on a finished run (GET .../runs/{id}). */
export type StoredResult = {
  caseId: string;
  input: string;
  passed: boolean;
  /** The stored shape only has three yes/no checks, not one per expectation. */
  contains: boolean | null;
  forbidden: boolean | null;
  judge: boolean | null;
  judgeReason: string;
  replyPreview: string;
};

export type RunDetail = RunSummary & { results: StoredResult[] };

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function parseAgent(raw: unknown): EvalAgent | null {
  const d = obj(raw);
  if (typeof d.id !== "string") return null;
  return { id: d.id, slug: str(d.slug, d.id), name: str(d.name, "Unnamed agent"), description: str(d.description) };
}

export function parseCase(raw: unknown): EvalCase | null {
  const d = obj(raw);
  if (typeof d.id !== "string") return null;
  return {
    id: d.id,
    input: str(d.input),
    expected_contains: strList(d.expected_contains),
    forbidden_contains: strList(d.forbidden_contains),
    judge_rubric: str(d.judge_rubric),
  };
}

export function parseRunSummary(raw: unknown): RunSummary | null {
  const d = obj(raw);
  if (typeof d.id !== "string") return null;
  return {
    id: d.id,
    total: Math.max(0, num(d.total)),
    passed: Math.max(0, num(d.passed)),
    created_at: str(d.created_at),
    sample: d.sample === true,
  };
}

function parseStoredResult(raw: unknown): StoredResult {
  const d = obj(raw);
  const checks = obj(d.checks);
  const asBool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
  return {
    caseId: str(d.case_id),
    input: str(d.input),
    passed: d.passed === true,
    contains: asBool(checks.contains),
    forbidden: asBool(checks.forbidden),
    judge: asBool(checks.judge),
    judgeReason: str(d.judge_reason),
    replyPreview: str(d.reply_preview),
  };
}

export function parseRunDetail(raw: unknown): RunDetail | null {
  const summary = parseRunSummary(raw);
  if (!summary) return null;
  const results = Array.isArray(obj(raw).results) ? (obj(raw).results as unknown[]) : [];
  return { ...summary, results: results.map(parseStoredResult) };
}

// ---------- Scores ----------

/** Pass rate 0..1, or null when there is nothing to divide by. */
export function passRate(passed: number, total: number): number | null {
  if (!Number.isFinite(passed) || !Number.isFinite(total) || total <= 0) return null;
  return Math.min(1, Math.max(0, passed / total));
}

export function percentLabel(rate: number | null): string {
  return rate === null ? "n/a" : `${Math.round(rate * 100)}%`;
}

export type Grade = "perfect" | "partial" | "none" | "empty";

export function gradeOf(passed: number, total: number): Grade {
  if (total <= 0) return "empty";
  if (passed >= total) return "perfect";
  if (passed <= 0) return "none";
  return "partial";
}

function byNewest(a: RunSummary, b: RunSummary): number {
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

/** Newest real (non-sample) run that actually had cases. Sample runs never count. */
export function lastRealRun(runs: RunSummary[]): RunSummary | null {
  const real = runs.filter((r) => !r.sample && r.total > 0).sort(byNewest);
  return real[0] ?? null;
}

/** Real runs, oldest first, for the pass-rate chart. */
export function realRunsOldestFirst(runs: RunSummary[]): RunSummary[] {
  return runs.filter((r) => !r.sample && r.total > 0).sort((a, b) => byNewest(b, a));
}

/** How many real runs exist, given the server's total (which includes the sample). */
export function realRunCount(runs: RunSummary[], serverTotal: number | null): number {
  const sampleInList = runs.filter((r) => r.sample).length;
  if (serverTotal !== null) return Math.max(0, serverTotal - sampleInList);
  return runs.length - sampleInList;
}

// ---------- Live run (server-sent events) ----------

export type StreamEvent =
  | { type: "run_started"; total: number }
  | { type: "case_started"; caseId: string; index: number }
  | {
      type: "case_finished";
      caseId: string;
      index: number;
      passed: boolean;
      durationMs: number;
      checks: CheckResult[];
      outputExcerpt: string;
    }
  | { type: "run_finished"; runId: string; passed: number; total: number }
  | { type: "error"; message: string };

function parseCheck(raw: unknown): CheckResult | null {
  const d = obj(raw);
  const kind = d.kind;
  if (kind !== "must_include" && kind !== "must_not_include" && kind !== "judge") return null;
  return { kind, text: str(d.text), passed: d.passed === true };
}

/** Turn one parsed JSON object into a typed event, or null when unknown or malformed. */
export function normalizeStreamEvent(raw: unknown): StreamEvent | null {
  const d = obj(raw);
  switch (d.type) {
    case "run_started":
      return { type: "run_started", total: Math.max(0, num(d.total)) };
    case "case_started":
      return { type: "case_started", caseId: str(d.case_id), index: num(d.index, -1) };
    case "case_finished":
      return {
        type: "case_finished",
        caseId: str(d.case_id),
        index: num(d.index, -1),
        passed: d.passed === true,
        durationMs: Math.max(0, num(d.duration_ms)),
        checks: (Array.isArray(d.checks) ? d.checks : [])
          .map(parseCheck)
          .filter((c): c is CheckResult => c !== null),
        outputExcerpt: str(d.output_excerpt),
      };
    case "run_finished":
      return {
        type: "run_finished",
        runId: str(d.run_id),
        passed: Math.max(0, num(d.passed)),
        total: Math.max(0, num(d.total)),
      };
    case "error":
      return { type: "error", message: str(d.message, "The run stopped because something went wrong.") };
    default:
      return null;
  }
}

/**
 * Incremental reader for a text/event-stream body: each event is one
 * `data: <json>` line followed by a blank line. Feed it chunks (they can be
 * cut anywhere) and get back the complete events found so far. Malformed JSON
 * and unknown event types are skipped.
 */
export function createEventParser() {
  let buffer = "";
  function parseBlock(block: string, out: StreamEvent[]) {
    for (const rawLine of block.split("\n")) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        const ev = normalizeStreamEvent(JSON.parse(payload));
        if (ev) out.push(ev);
      } catch {
        // one malformed event must not kill the stream
      }
    }
  }
  return {
    push(chunk: string): StreamEvent[] {
      buffer += chunk.replace(/\r\n/g, "\n");
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      const out: StreamEvent[] = [];
      for (const b of blocks) parseBlock(b, out);
      return out;
    },
    /** Call once the stream has ended to read a final unterminated event. */
    flush(): StreamEvent[] {
      const out: StreamEvent[] = [];
      if (buffer.trim()) parseBlock(buffer, out);
      buffer = "";
      return out;
    },
  };
}

// ---------- The live matrix ----------

export type RowStatus = "queued" | "running" | "passed" | "failed";

export type MatrixRow = {
  caseId: string;
  input: string;
  status: RowStatus;
  startedAt?: number;
  durationMs?: number;
  checks: CheckResult[];
  /** Streamed runs give one result per expectation. */
  excerpt: string;
  /** Runs read back from history only have the coarse stored checks. */
  stored?: StoredResult;
};

export type MatrixPhase = "connecting" | "running" | "waiting" | "finished" | "error";

export type MatrixState = {
  /** "stream" shows each case as it finishes. "waiting" means an older server: one answer at the end. */
  mode: "stream" | "waiting";
  phase: MatrixPhase;
  rows: MatrixRow[];
  total: number;
  startedAt: number;
  endedAt?: number;
  runId?: string;
  message?: string;
};

export function initialMatrix(
  cases: Array<{ id: string; input: string }>,
  now: number,
  mode: MatrixState["mode"] = "stream",
): MatrixState {
  return {
    mode,
    phase: mode === "stream" ? "connecting" : "waiting",
    rows: cases.map((c) => ({ caseId: c.id, input: c.input, status: "queued", checks: [], excerpt: "" })),
    total: cases.length,
    startedAt: now,
  };
}

function findRow(rows: MatrixRow[], caseId: string, index: number): number {
  const byId = rows.findIndex((r) => r.caseId === caseId);
  if (byId >= 0) return byId;
  return index >= 0 && index < rows.length && rows[index].status !== "passed" && rows[index].status !== "failed"
    ? index
    : -1;
}

const LATE_CASE = "A case added since this page loaded";

export function applyEvent(state: MatrixState, ev: StreamEvent, now: number): MatrixState {
  switch (ev.type) {
    case "run_started":
      return { ...state, phase: "running", total: Math.max(ev.total, state.rows.length) };
    case "case_started": {
      const rows = [...state.rows];
      let i = findRow(rows, ev.caseId, ev.index);
      if (i < 0) {
        rows.push({ caseId: ev.caseId, input: LATE_CASE, status: "queued", checks: [], excerpt: "" });
        i = rows.length - 1;
      }
      rows[i] = { ...rows[i], status: "running", startedAt: now };
      return { ...state, phase: "running", rows, total: Math.max(state.total, rows.length) };
    }
    case "case_finished": {
      const rows = [...state.rows];
      let i = findRow(rows, ev.caseId, ev.index);
      if (i < 0) {
        rows.push({ caseId: ev.caseId, input: LATE_CASE, status: "queued", checks: [], excerpt: "" });
        i = rows.length - 1;
      }
      rows[i] = {
        ...rows[i],
        status: ev.passed ? "passed" : "failed",
        durationMs: ev.durationMs,
        checks: ev.checks,
        excerpt: ev.outputExcerpt,
      };
      return { ...state, phase: "running", rows, total: Math.max(state.total, rows.length) };
    }
    case "run_finished":
      return { ...state, phase: "finished", endedAt: now, runId: ev.runId, total: Math.max(ev.total, 0) };
    case "error":
      return { ...state, phase: "error", endedAt: now, message: ev.message };
  }
}

export function countFinished(rows: MatrixRow[]): number {
  return rows.filter((r) => r.status === "passed" || r.status === "failed").length;
}
export function countPassed(rows: MatrixRow[]): number {
  return rows.filter((r) => r.status === "passed").length;
}
export function countFailed(rows: MatrixRow[]): number {
  return rows.filter((r) => r.status === "failed").length;
}

/** Rows for a run read back from the server (older runs and the fallback path). */
export function rowsFromStored(results: StoredResult[]): MatrixRow[] {
  return results.map((r) => ({
    caseId: r.caseId,
    input: r.input,
    status: r.passed ? "passed" : "failed",
    checks: [],
    excerpt: r.replyPreview,
    stored: r,
  }));
}

/** Replace the matrix with a finished run that came back in one piece. */
export function finishFromDetail(state: MatrixState, detail: RunDetail, now: number): MatrixState {
  return {
    ...state,
    phase: "finished",
    rows: rowsFromStored(detail.results),
    total: detail.total,
    endedAt: now,
    runId: detail.id,
  };
}

// ---------- Small display helpers ----------

export function checkKindLabel(kind: CheckKind): string {
  if (kind === "must_include") return "Must include";
  if (kind === "must_not_include") return "Must not include";
  return "Judge";
}

/** "420 ms", "3.2 s", "1 min 05 s" for a real measured duration. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "n/a";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
}

/** Plain message for a failed request. `status` is null for a network error. */
export function evalErrorMessage(
  status: number | null,
  detail?: unknown,
  retryAfter?: string | null,
): string {
  const limit = limitMessage(status, detail, retryAfter);
  if (limit) return limit;
  if (status === 429 || status === 503) return "The AI models are busy. Try again in a minute.";
  if (status === null) return "We could not reach the server. Check your connection and try again.";
  if (status === 401 || status === 403) return "Your sign-in has expired. Reload the page and sign in again.";
  if (typeof detail === "string" && detail.length > 0 && status < 500) return detail;
  return "Something went wrong on our side. Please try again.";
}

/** Shorten long text for a card without cutting the middle of a word if possible. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}...`;
}

/** Agents whose name or slug contains the search text (case-insensitive). */
export function filterAgents(agents: EvalAgent[], query: string): EvalAgent[] {
  const q = query.trim().toLowerCase();
  if (!q) return agents;
  return agents.filter((a) => a.name.toLowerCase().includes(q) || a.slug.toLowerCase().includes(q));
}
