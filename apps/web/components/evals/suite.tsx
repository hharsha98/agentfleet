"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Panel } from "@/components/dash/panel";
import { Button, Skeleton, useToast } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import { AddCaseDrawer } from "./add-case-drawer";
import {
  createCase,
  deleteCase,
  listCases,
  listRuns,
  runEvalsBlocking,
  streamEvalRun,
  type NewCase,
} from "./api";
import { CaseCard } from "./case-card";
import {
  applyEvent,
  finishFromDetail,
  initialMatrix,
  lastRealRun,
  passRate,
  realRunCount,
  type EvalAgent,
  type EvalCase,
  type MatrixState,
  type RunSummary,
} from "./logic";
import { PassRing } from "./pass-ring";
import { RunHistory } from "./run-history";
import { RunMatrix } from "./run-matrix";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "an unknown date"
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
      <p className="flex items-start gap-2 text-sm">
        <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
        {message}
      </p>
      <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

// Everything for one agent. The page renders this with key={agent.id}, so
// switching agents starts clean (no stale run or open drawer carried over).
export function AgentSuite({ agent }: { agent: EvalAgent }) {
  const { toast } = useToast();

  const [cases, setCases] = useState<EvalCase[]>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const [casesError, setCasesError] = useState<string | null>(null);

  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [runsTotal, setRunsTotal] = useState<number | null>(null);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);

  const [matrix, setMatrix] = useState<MatrixState | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const runningRef = useRef(false);

  const loadCases = useCallback(async () => {
    const res = await listCases(agent.id);
    if (res.ok) {
      setCases(res.value);
      setCasesError(null);
    } else {
      setCasesError(res.message);
    }
    setCasesLoading(false);
  }, [agent.id]);

  const loadRuns = useCallback(async () => {
    const res = await listRuns(agent.id);
    if (res.ok) {
      setRuns(res.value.runs);
      setRunsTotal(res.value.total);
      setRunsError(null);
    } else {
      setRunsError(res.message);
    }
    setRunsLoading(false);
  }, [agent.id]);

  useEffect(() => {
    // Both loaders only set state after `await` resolves: the fetch-on-mount idiom.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCases();
    void loadRuns();
  }, [loadCases, loadRuns]);

  const running =
    matrix !== null && (matrix.phase === "connecting" || matrix.phase === "running" || matrix.phase === "waiting");

  async function runEvals() {
    if (runningRef.current || cases.length === 0) return;
    runningRef.current = true;
    const startedAt = Date.now();
    setMatrix(initialMatrix(cases, startedAt, "stream"));
    // Filled in by the stream (or the fallback) when a run really finishes.
    const done: { counts: { passed: number; total: number } | null } = { counts: null };
    try {
      const outcome = await streamEvalRun(agent.id, (ev) => {
        if (ev.type === "run_finished") done.counts = { passed: ev.passed, total: ev.total };
        setMatrix((m) => (m ? applyEvent(m, ev, Date.now()) : m));
      });

      if (outcome.kind === "unsupported") {
        // An older server without the stream: one blocking request, honest elapsed time.
        setMatrix(initialMatrix(cases, startedAt, "waiting"));
        const res = await runEvalsBlocking(agent.id);
        if (res.ok) {
          setMatrix((m) => (m ? finishFromDetail(m, res.value, Date.now()) : m));
          done.counts = { passed: res.value.passed, total: res.value.total };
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
                message: "The connection closed before the run finished. Check the history to see if it was saved.",
              }
            : m,
        );
      }

      const counts = done.counts;
      if (counts) {
        toast({
          title: "Run finished",
          description: `${counts.passed} of ${counts.total} cases passed.`,
          tone: counts.passed === counts.total ? "success" : "info",
        });
      }
      if (counts || outcome.kind === "incomplete") await loadRuns();
    } finally {
      runningRef.current = false;
    }
  }

  async function handleCreate(payload: NewCase): Promise<string | null> {
    const res = await createCase(agent.id, payload);
    if (!res.ok) return res.message;
    await loadCases();
    toast({ title: "Case added", tone: "success" });
    return null;
  }

  async function handleDelete(caseId: string): Promise<string | null> {
    const res = await deleteCase(agent.id, caseId);
    if (!res.ok) return res.message;
    await loadCases();
    toast({ title: "Case deleted", tone: "success" });
    return null;
  }

  const lastReal = lastRealRun(runs);
  const realCount = realRunCount(runs, runsTotal);
  const caseCount = cases.length;

  return (
    <>
      <Panel title="Suite overview" description="The latest real score and what you can do next." delay={0} hue="red">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {runsLoading ? (
            <Skeleton width={132} height={132} round />
          ) : runsError ? null : (
            <PassRing
              rate={lastReal ? passRate(lastReal.passed, lastReal.total) : null}
              passed={lastReal?.passed ?? 0}
              total={lastReal?.total ?? 0}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              <AgentGlyph slug={agent.slug} name={agent.name} size="md" />
              <h3 className="truncate text-base font-semibold">{agent.name}</h3>
            </div>
            {runsError ? (
              <div className="mt-3">
                <InlineError message={runsError} onRetry={() => void loadRuns()} />
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">
                {runsLoading
                  ? "Loading the latest run."
                  : lastReal
                    ? `Last run on ${formatWhen(lastReal.created_at)}.`
                    : "Not run yet. Press Run evals to get a score."}
              </p>
            )}
            <dl className="mt-3 grid max-w-xs grid-cols-2 gap-4">
              <div>
                <dt className="text-xs text-muted">Test cases</dt>
                <dd className="text-xl font-semibold tabular-nums">{casesLoading ? "..." : caseCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Real runs</dt>
                <dd className="text-xl font-semibold tabular-nums">{runsLoading || runsError ? "..." : realCount}</dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                icon="play"
                loading={running}
                disabled={casesLoading || caseCount === 0}
                onClick={() => void runEvals()}
              >
                Run evals
              </Button>
              <Button variant="secondary" icon="plus" onClick={() => setDrawerOpen(true)}>
                Add case
              </Button>
            </div>
            {!casesLoading && !casesError && caseCount === 0 && (
              <p className="mt-2 text-[13px] text-muted">Add at least one test case to run this suite.</p>
            )}
          </div>
        </div>
      </Panel>

      {matrix && (
        <div className="mt-4">
          <Panel
            title="Live run"
            description="Each case moves from queued to running to passed or failed."
            delay={0}
            hue="red"
          >
            <RunMatrix
              state={matrix}
              onRetry={() => void runEvals()}
              onRunAgain={() => void runEvals()}
              onAddCase={() => setDrawerOpen(true)}
            />
          </Panel>
        </div>
      )}

      <div className="mt-4">
        <Panel
          title="Test cases"
          description="Each case is a question plus what a good answer must and must not contain."
          action={
            caseCount > 0 ? (
              <Button variant="secondary" size="sm" icon="plus" onClick={() => setDrawerOpen(true)}>
                Add case
              </Button>
            ) : undefined
          }
          delay={0}
          hue="red"
        >
          {casesLoading ? (
            <div aria-busy="true" className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Skeleton height={120} className="rounded-xl" />
              <Skeleton height={120} className="rounded-xl" />
            </div>
          ) : casesError ? (
            <InlineError message={casesError} onRetry={() => void loadCases()} />
          ) : caseCount === 0 ? (
            <div className="rounded-xl border border-dashed border-white/20 px-4 py-8 text-center">
              <p className="text-sm font-medium">No test cases yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                A case is one question and the answer you expect. Add a few to build this agent&apos;s test suite.
              </p>
              <Button className="mt-4" icon="plus" onClick={() => setDrawerOpen(true)}>
                Add the first case
              </Button>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {cases.map((c, i) => (
                <CaseCard key={c.id} item={c} index={i} onDelete={handleDelete} disabled={running} />
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="Run history" description="Every saved run for this agent, newest first." delay={0} hue="red">
          <RunHistory
            agentId={agent.id}
            runs={runs}
            loading={runsLoading}
            error={runsError}
            onRetry={() => void loadRuns()}
          />
        </Panel>
      </div>

      <AddCaseDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} onSubmit={handleCreate} />
    </>
  );
}
