"use client";

// Everything the exam room needs for ONE agent: its questions, its past runs,
// the live marking and the report card. The room mounts this with key={agent.id},
// so picking another student starts clean.

import { useCallback, useEffect, useRef, useState } from "react";

import { useToast } from "@/components/kit";

import {
  createCase,
  deleteCase,
  getRun,
  listCases,
  listRuns,
  runEvalsBlocking,
  streamEvalRun,
  type NewCase,
} from "./api";
import { compareRuns, type Change } from "./exam-logic";
import {
  applyEvent,
  finishFromDetail,
  initialMatrix,
  rowsFromStored,
  type EvalAgent,
  type EvalCase,
  type MatrixState,
  type RunDetail,
  type RunSummary,
  type StoredResult,
} from "./logic";

export type Report = {
  runId: string | null;
  /** ISO time of a saved run being looked at again; null for the run that just happened. */
  recordedAt: string | null;
  sample: boolean;
  change: Change | null;
  /** Reasons the second AI gave, by question. Only known once the run is saved. */
  stored: Record<string, StoredResult>;
};

export type Exam = {
  cases: EvalCase[];
  casesLoading: boolean;
  casesError: string | null;
  runs: RunSummary[];
  runsTotal: number | null;
  runsLoading: boolean;
  runsError: string | null;
  matrix: MatrixState | null;
  report: Report | null;
  running: boolean;
  opening: string | null;
  start: () => Promise<void>;
  addCase: (payload: NewCase) => Promise<string | null>;
  removeCase: (id: string) => Promise<string | null>;
  openRun: (run: RunSummary) => Promise<void>;
  closeReport: () => void;
  reloadCases: () => Promise<void>;
  reloadRuns: () => Promise<void>;
};

function byOldest(a: RunSummary, b: RunSummary): number {
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
}

/** The real run saved just before `run`, if there is one. */
function previousOf(runs: RunSummary[], run: { id: string; created_at: string }): RunSummary | null {
  const older = runs
    .filter((r) => !r.sample && r.total > 0 && r.id !== run.id && new Date(r.created_at).getTime() < new Date(run.created_at).getTime())
    .sort(byOldest);
  return older[older.length - 1] ?? null;
}

export function useExam(agent: EvalAgent): Exam {
  const { toast } = useToast();
  const agentId = agent.id;

  const [cases, setCases] = useState<EvalCase[]>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [runsTotal, setRunsTotal] = useState<number | null>(null);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<MatrixState | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const runningRef = useRef(false);
  const runsRef = useRef<RunSummary[]>([]);

  const reloadCases = useCallback(async () => {
    const res = await listCases(agentId);
    if (res.ok) {
      setCases(res.value);
      setCasesError(null);
    } else {
      setCasesError(res.message);
    }
    setCasesLoading(false);
  }, [agentId]);

  const reloadRuns = useCallback(async () => {
    const res = await listRuns(agentId);
    if (res.ok) {
      runsRef.current = res.value.runs;
      setRuns(res.value.runs);
      setRunsTotal(res.value.total);
      setRunsError(null);
    } else {
      setRunsError(res.message);
    }
    setRunsLoading(false);
  }, [agentId]);

  useEffect(() => {
    // Both loaders only set state after `await` resolves: the fetch-on-mount idiom.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reloadCases();
    void reloadRuns();
  }, [reloadCases, reloadRuns]);

  const running = matrix !== null && (matrix.phase === "connecting" || matrix.phase === "running" || matrix.phase === "waiting");

  /** Reads a saved run back: the reasons the second AI gave, and what changed since the run before it. */
  const enrich = useCallback(
    async (detail: RunDetail, list: RunSummary[]): Promise<Pick<Report, "change" | "stored">> => {
      const stored: Record<string, StoredResult> = {};
      for (const r of detail.results) if (r.caseId) stored[r.caseId] = r;
      const prev = detail.sample ? null : previousOf(list, detail);
      let change: Change | null = null;
      if (prev) {
        const before = await getRun(agentId, prev.id);
        if (before.ok) {
          change = compareRuns(
            before.value.results.map((r) => ({ caseId: r.caseId, passed: r.passed })),
            detail.results.map((r) => ({ caseId: r.caseId, passed: r.passed })),
          );
        }
      }
      return { change, stored };
    },
    [agentId],
  );

  const start = useCallback(async () => {
    if (runningRef.current || cases.length === 0) return;
    runningRef.current = true;
    const startedAt = Date.now();
    setReport(null);
    setMatrix(initialMatrix(cases, startedAt, "stream"));
    let finishedRunId: string | null = null;
    let counts: { passed: number; total: number } | null = null;
    try {
      const outcome = await streamEvalRun(agentId, (ev) => {
        if (ev.type === "run_finished") {
          finishedRunId = ev.runId;
          counts = { passed: ev.passed, total: ev.total };
        }
        setMatrix((m) => (m ? applyEvent(m, ev, Date.now()) : m));
      });

      if (outcome.kind === "unsupported") {
        // An older server without the stream: one blocking request, honest elapsed time.
        setMatrix(initialMatrix(cases, startedAt, "waiting"));
        const res = await runEvalsBlocking(agentId);
        if (res.ok) {
          setMatrix((m) => (m ? finishFromDetail(m, res.value, Date.now()) : m));
          finishedRunId = res.value.id;
          counts = { passed: res.value.passed, total: res.value.total };
        } else {
          setMatrix((m) => (m ? { ...m, phase: "error", endedAt: Date.now(), message: res.message } : m));
        }
      } else if (outcome.kind === "failed") {
        setMatrix((m) => (m ? { ...m, phase: "error", endedAt: Date.now(), message: outcome.message } : m));
      } else if (outcome.kind === "incomplete") {
        setMatrix((m) =>
          m && m.phase !== "finished" && m.phase !== "error"
            ? {
                ...m,
                phase: "error",
                endedAt: Date.now(),
                message: "The connection closed before the exam was finished. Some answers may have been marked already.",
              }
            : m,
        );
      }

      if (counts || outcome.kind === "incomplete") await reloadRuns();
      if (finishedRunId) {
        const detail = await getRun(agentId, finishedRunId);
        if (detail.ok) {
          const extra = await enrich(detail.value, runsRef.current);
          setReport({ runId: finishedRunId, recordedAt: null, sample: false, ...extra });
        } else {
          setReport({ runId: finishedRunId, recordedAt: null, sample: false, change: null, stored: {} });
        }
      }
    } finally {
      runningRef.current = false;
    }
  }, [agentId, cases, enrich, reloadRuns]);

  const addCase = useCallback(
    async (payload: NewCase): Promise<string | null> => {
      const res = await createCase(agentId, payload);
      if (!res.ok) return res.message;
      await reloadCases();
      return null;
    },
    [agentId, reloadCases],
  );

  const removeCase = useCallback(
    async (id: string): Promise<string | null> => {
      const res = await deleteCase(agentId, id);
      if (!res.ok) return res.message;
      await reloadCases();
      return null;
    },
    [agentId, reloadCases],
  );

  const openRun = useCallback(
    async (run: RunSummary) => {
      if (runningRef.current || opening) return;
      setOpening(run.id);
      const res = await getRun(agentId, run.id);
      setOpening(null);
      // An exam may have been started while this one was loading: it must not be overwritten.
      if (runningRef.current) return;
      if (!res.ok) {
        toast({ title: "Could not open that exam", description: res.message, tone: "error" });
        return;
      }
      const extra = await enrich(res.value, runsRef.current);
      if (runningRef.current) return;
      setMatrix({
        mode: "stream",
        phase: "finished",
        rows: rowsFromStored(res.value.results),
        total: res.value.total,
        startedAt: 0,
        endedAt: 0,
        runId: res.value.id,
      });
      setReport({ runId: run.id, recordedAt: run.created_at, sample: run.sample, ...extra });
    },
    [agentId, enrich, opening, toast],
  );

  const closeReport = useCallback(() => {
    if (runningRef.current) return;
    setMatrix(null);
    setReport(null);
  }, []);

  return {
    cases,
    casesLoading,
    casesError,
    runs,
    runsTotal,
    runsLoading,
    runsError,
    matrix,
    report,
    running,
    opening,
    start,
    addCase,
    removeCase,
    openRun,
    closeReport,
    reloadCases,
    reloadRuns,
  };
}
