"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";

import { limitMessage } from "@/components/dash/format";
import { Panel } from "@/components/dash/panel";
import { HowItWorks, type ExplainerStep } from "@/components/explainer";
import { Button, Segmented, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import {
  BOARD_GRID_COLS,
  COLUMNS,
  RETRY_TARGET,
  dotClassFor,
} from "@/components/mission/board-config";
import { StatusLegend } from "@/components/mission/board-legend";
import { GuidedStart } from "@/components/mission/guided-start";
import {
  isTerminalStatus,
  launchErrorMessage,
  parseTime,
  pollDelayFor,
  type MissionRun,
  type MissionTask,
} from "@/components/mission/helpers";
import { MissionHistory } from "@/components/mission/history";
import { summarizeRun, type RunSummary } from "@/components/mission/history-logic";
import { MissionLauncher, WriteYourOwn } from "@/components/mission/launcher";
import {
  ActivityFeed,
  ApprovalBanner,
  FailedPanel,
  FinishCard,
  MissionHeader,
  NoteBanner,
  PlanningView,
  RecordedBar,
  ReportPanel,
} from "@/components/mission/live-parts";
import { TaskCard } from "@/components/mission/task-card";
import { useMissionReplay, useNow, useRecordedIndex } from "@/components/mission/use-mission-hooks";
import { PageHeader } from "@/components/page-header";
import type { Task } from "@/components/workflow/types";
import { apiFetch } from "@/lib/api";

// Lazy + never server-rendered: React Flow touches the DOM during layout,
// and this keeps its chunk out of every other route's bundle. `ssr: false`
// is legal here because this page is already "use client".
const FlowCanvas = dynamic(() => import("@/components/workflow/flow-canvas"), {
  ssr: false,
  loading: () => <p className="pt-24 text-center text-sm text-muted">Loading graph…</p>,
});

type Run = MissionRun;

// A few polls in a row that fail before the board says so (a single blip is
// retried quietly, a real outage is not hidden behind an endless skeleton).
const FAILED_POLLS_BEFORE_MESSAGE = 3;

export default function MissionsPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  // false until the first /runs response (or failure) is in: until then the
  // history shows skeletons instead of a fake "no missions".
  const [runsLoaded, setRunsLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Run | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const lastGoal = useRef("");
  // Bumped after approve / re-queue so the poll loop restarts even when the
  // run had already reached a terminal status and polling had stopped.
  const [pollNonce, setPollNonce] = useState(0);
  // Board | Graph toggle: the graph is a read-only alternate view of the same
  // already-fetched tasks, no new state or requests needed to drive it.
  const [view, setView] = useState<"board" | "graph">("board");
  // The launcher hides while a board is open; this brings it back.
  const [launcherOpen, setLauncherOpen] = useState(false);
  // What the list endpoint cannot tell us (duration, agents), remembered for
  // every mission whose board has been opened.
  const [summaries, setSummaries] = useState<Record<string, RunSummary>>({});

  // Drag-and-drop state.
  const [draggingTask, setDraggingTask] = useState<{ id: string; status: Task["status"] } | null>(
    null,
  );
  const [dragOverColumn, setDragOverColumn] = useState<Task["status"] | null>(null);
  const [dndError, setDndError] = useState<string | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);

  // Recorded missions: the index decides whether the option shows.
  const recordedIndex = useRecordedIndex();
  const replay = useMissionReplay();
  const canWatchRecorded = (recordedIndex?.length ?? 0) > 0;

  const refreshRuns = useCallback(async () => {
    try {
      // limit=200 (the API's max): the history groups and counts runs, and at
      // the default page size of 20 it would silently undercount.
      const res = await apiFetch("/api/v1/runs?limit=200");
      if (res.ok) {
        const body = await res.json();
        setRuns(Array.isArray(body) ? body : []);
        setLoadError(null);
      } else if (res.status === 429 || res.status === 503) {
        setLoadError("The server is busy. Try again in a minute.");
      } else {
        setLoadError(`The mission list could not load (error ${res.status}).`);
      }
    } catch {
      setLoadError("The mission list could not load. Check the connection.");
    } finally {
      setRunsLoaded(true);
    }
  }, []);

  useEffect(() => {
    // refreshRuns() only calls setState after `await apiFetch(...)` resolves:
    // this is the fetch-on-mount idiom, not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshRuns();
  }, [refreshRuns]);

  // Deep link from the workflow builder's Run button (?run=<id>). Read from
  // window.location in a plain mount effect (no useSearchParams, which would
  // need a Suspense boundary). It only seeds the initial selection.
  useEffect(() => {
    function seedSelectedFromQuery() {
      const runId = new URLSearchParams(window.location.search).get("run");
      if (runId) setSelected(runId);
    }
    seedSelectedFromQuery();
  }, []);

  // Poll the selected run. Fast while it is planning/running, slow while it
  // waits for a human, and it stops for every terminal status (done, failed,
  // done_with_issues). The runs list is refreshed when the status changes and
  // every few ticks, so the history follows the run.
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastStatus: string | null = null;
    let ticks = 0;
    let failures = 0;
    async function tick() {
      let next: number | null = 3000;
      let failure: string | null = null;
      try {
        const res = await apiFetch(`/api/v1/runs/${selected}`);
        if (cancelled) return;
        if (res.status === 404) {
          setDetailError("We couldn't find that mission. It may have been deleted.");
          return;
        }
        if (res.ok) {
          const r: Run = await res.json();
          if (cancelled) return;
          failures = 0;
          setDetail(r);
          setDetailError(null);
          setSummaries((prev) => ({ ...prev, [r.id]: summarizeRun(r) }));
          ticks += 1;
          if ((lastStatus !== null && r.status !== lastStatus) || ticks % 4 === 0) {
            void refreshRuns();
          }
          lastStatus = r.status;
          next = pollDelayFor(r.status);
        } else {
          failure =
            res.status === 429 || res.status === 503
              ? "The server is busy. Try again in a minute."
              : "We couldn't load this mission right now.";
        }
      } catch {
        failure = "We couldn't load this mission. Check the connection.";
      }
      if (failure) {
        failures += 1;
        // A single blip retries quietly. Several in a row get said out loud,
        // and the loop keeps trying, so the message clears by itself.
        if (failures >= FAILED_POLLS_BEFORE_MESSAGE) setDetailError(failure);
      }
      if (!cancelled && next !== null) timer = setTimeout(tick, next);
    }
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [selected, pollNonce, refreshRuns]);

  function selectRun(id: string) {
    replay.stop();
    setSelected(id);
    setDetail(null);
    setDetailError(null);
    setLauncherOpen(false);
  }

  function closeBoard() {
    replay.stop();
    setSelected(null);
    setDetail(null);
    setDetailError(null);
    setLauncherOpen(false);
  }

  async function createRun(text: string) {
    const goal = text.trim();
    if (!goal || busy) return;
    lastGoal.current = goal;
    setBusy(true);
    setLaunchError(null);
    try {
      const res = await apiFetch("/api/v1/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal }),
      });
      if (res.ok) {
        const run = await res.json();
        replay.stop();
        setSelected(run.id);
        setDetail(null);
        setDetailError(null);
        setLauncherOpen(false);
        void refreshRuns();
      } else {
        const body = await res.json().catch(() => null);
        setLaunchError(
          limitMessage(res.status, body?.detail, res.headers.get("Retry-After")) ??
            launchErrorMessage(res.status),
        );
      }
    } catch {
      setLaunchError(launchErrorMessage(null));
    } finally {
      setBusy(false);
    }
  }

  async function approve(taskId: string) {
    if (!selected) return;
    await apiFetch(`/api/v1/runs/${selected}/tasks/${taskId}/approve`, {
      method: "POST",
    });
    const res = await apiFetch(`/api/v1/runs/${selected}`);
    if (res.ok) setDetail(await res.json());
    setPollNonce((n) => n + 1);
  }

  // Drag-and-drop and the "Retry this step" button are the same move: put a
  // failed, parked or finished task back in the queue.
  async function requeue(taskId: string, targetStatus: Task["status"] = "todo") {
    const task = tasks.find((t) => t.id === taskId);
    if (!selected || replay.active || !task || RETRY_TARGET[task.status] !== targetStatus) return;

    setDndError(null);
    const prev = { status: task.status, error: task.error, needs_approval: task.needs_approval };

    // Optimistic move: the poll (or the fresh re-fetch below) reconciles with
    // the server either way.
    setDetail((d) =>
      d
        ? {
            ...d,
            tasks: (d.tasks ?? []).map((t) =>
              t.id === taskId
                ? { ...t, status: targetStatus, error: null, needs_approval: false }
                : t,
            ),
          }
        : d,
    );

    let ok = false;
    let message = "That move isn't allowed.";
    try {
      const res = await apiFetch(`/api/v1/runs/${selected}/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: targetStatus }),
      });
      ok = res.ok;
      if (!res.ok) {
        try {
          const body = await res.json();
          const limit = limitMessage(res.status, body?.detail, res.headers.get("Retry-After"));
          if (limit) message = limit;
          else if (typeof body?.detail === "string") message = body.detail;
        } catch {
          /* non-JSON error body: keep the generic message */
        }
      }
    } catch {
      message = "Couldn't reach the server. Try again.";
    }

    if (!ok) {
      setDndError(message);
      // Revert the optimistic move.
      setDetail((d) =>
        d
          ? {
              ...d,
              tasks: (d.tasks ?? []).map((t) => (t.id === taskId ? { ...t, ...prev } : t)),
            }
          : d,
      );
      return;
    }

    const fresh = await apiFetch(`/api/v1/runs/${selected}`);
    if (fresh.ok) setDetail(await fresh.json());
    // A finished run goes back to running after a re-queue: restart polling.
    setPollNonce((n) => n + 1);
  }

  function handleDragStart(e: DragEvent<HTMLDivElement>, task: Task) {
    e.dataTransfer.setData("text/plain", task.id);
    e.dataTransfer.effectAllowed = "move";
    setDndError(null);
    setDraggingTask({ id: task.id, status: task.status });
  }

  function handleDragEnd() {
    setDraggingTask(null);
    setDragOverColumn(null);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>, targetStatus: Task["status"]) {
    e.preventDefault();
    setDragOverColumn(null);
    const taskId = e.dataTransfer.getData("text/plain");
    setDraggingTask(null);
    void requeue(taskId, targetStatus);
  }

  // What the board shows: the replayed recording or the real selected run.
  // Recorded runs never enter `runs`, so they cannot mix into the list.
  const shown: Run | null = replay.active ? replay.run : detail;
  // Defensive copy: older or odd payloads may leave these lists out, and the
  // graph view reads them without a guard.
  const tasks: MissionTask[] = (shown?.tasks ?? []).map((t) => ({
    ...t,
    depends_on: t.depends_on ?? [],
    heal_log: t.heal_log ?? [],
  }));
  const readOnly = replay.active;
  const liveClock = useNow(!!shown && !readOnly && !isTerminalStatus(shown.status));
  const nowMs = replay.active ? replay.nowMs : liveClock;
  // Relative times in the history only need to tick now and then.
  const historyNow = useNow(runsLoaded, 30_000);
  const createdMs = shown ? parseTime(shown.created_at) : null;
  const planning = shown?.status === "planning" && tasks.length === 0;
  const finishedRun = shown?.status === "done" || shown?.status === "done_with_issues";
  // Skipped and Replanned only appear once they hold something.
  const boardColumns = COLUMNS.filter(
    (c) => (c.key !== "skipped" && c.key !== "superseded") || tasks.some((t) => t.status === c.key),
  );

  const boardOpen = !!selected || replay.active || replay.loading;
  const showLauncher = !boardOpen || launcherOpen;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        icon={<Icon name="workflow" />}
        hue="violet"
        title="Missions"
        description="Give the fleet a goal. The orchestrator splits it into tasks, assigns agents and runs them on a live board, pausing for your approval where it matters."
      >
        {boardOpen ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={launcherOpen ? "x" : "plus"}
              onClick={() => setLauncherOpen((v) => !v)}
              aria-expanded={launcherOpen}
            >
              {launcherOpen ? "Hide launcher" : "New mission"}
            </Button>
            <Button variant="ghost" onClick={closeBoard}>
              Close board
            </Button>
          </div>
        ) : null}
      </PageHeader>

      {launchError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hue-red/35 bg-hue-red/[0.06] px-4 py-3 text-sm text-foreground/90"
        >
          <span className="min-w-0 flex-1 basis-60">{launchError}</span>
          <span className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              disabled={busy}
              onClick={() => void createRun(lastGoal.current)}
            >
              Retry
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setLaunchError(null)}>
              Dismiss
            </Button>
          </span>
        </div>
      )}

      {showLauncher && (
        <>
          <MissionLauncher busy={busy} onLaunch={(g) => void createRun(g)} />
          <GuidedStart
            busy={busy}
            recorded={recordedIndex}
            replayLoading={replay.loading}
            replayError={replay.error}
            onLaunch={(g) => void createRun(g)}
            onReplay={(key, speed) => {
              setSelected(null);
              setDetail(null);
              setLauncherOpen(false);
              void replay.start(key, speed);
            }}
          />
          <WriteYourOwn busy={busy} onLaunch={(g) => void createRun(g)} />
        </>
      )}

      {boardOpen && (
        <Panel
          title="Live board"
          description="Tasks move across as agents pick them up. Drag a card back to To do, or use its button, to run it again."
          className="mt-6"
          delay={40}
          hue="violet"
          action={
            <Segmented
              ariaLabel="Board view"
              value={view}
              onChange={(v) => setView(v === "graph" ? "graph" : "board")}
              options={[
                { value: "board", label: "Board" },
                { value: "graph", label: "Graph" },
              ]}
              className="sm:min-w-[11rem]"
            />
          }
        >
          {shown ? (
            <>
              {replay.active && replay.label && (
                <RecordedBar
                  label={replay.label}
                  finished={replay.finished}
                  busy={busy}
                  onExit={() => replay.stop()}
                  onRunLive={() => void createRun(shown.goal)}
                />
              )}

              <MissionHeader run={shown} tasks={tasks} nowMs={nowMs} />

              {shown.note && shown.status !== "failed" && <NoteBanner text={shown.note} />}

              {shown.status === "failed" && (
                <FailedPanel
                  run={shown}
                  busy={busy}
                  canWatchRecorded={canWatchRecorded && !replay.active}
                  canRetry={!shown.sample}
                  onRetry={() => void createRun(shown.goal)}
                  onWatchRecorded={() => {
                    const first = recordedIndex?.[0];
                    if (!first) return;
                    setSelected(null);
                    setDetail(null);
                    void replay.start(first.key, 3);
                  }}
                />
              )}

              {shown.status === "awaiting_approval" && (
                <ApprovalBanner
                  tasks={tasks}
                  onApprove={readOnly ? undefined : (id) => void approve(id)}
                />
              )}

              {finishedRun && (
                <FinishCard
                  run={shown}
                  tasks={tasks}
                  nowMs={nowMs}
                  busy={busy}
                  onLaunch={(g) => {
                    if (replay.active) replay.stop();
                    void createRun(g);
                  }}
                />
              )}

              <ReportPanel run={shown} tasks={tasks} nowMs={nowMs} />

              {dndError && (
                <p
                  role="alert"
                  className="mt-4 flex items-center gap-2 rounded-lg border border-hue-red/35 bg-hue-red/[0.06] px-3 py-2 text-sm text-foreground/90"
                >
                  <Icon name="alert-triangle" className="h-4 w-4 shrink-0 text-danger-soft" />
                  {dndError}
                </p>
              )}

              {planning ? (
                <PlanningView run={shown} nowMs={nowMs} />
              ) : tasks.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-hairline p-6 text-center text-sm text-muted">
                  This mission has no tasks to show yet.
                </p>
              ) : view === "board" ? (
                <div
                  className={`mt-4 grid flex-1 grid-cols-1 gap-3 ${
                    BOARD_GRID_COLS[boardColumns.length] ?? "md:grid-cols-5"
                  }`}
                >
                  {boardColumns.map((col) => {
                    const items = tasks.filter((t) => t.status === col.key);
                    const isLegalTarget =
                      !readOnly &&
                      draggingTask != null &&
                      RETRY_TARGET[draggingTask.status] === col.key;
                    const isDragOver = isLegalTarget && dragOverColumn === col.key;

                    return (
                      <div
                        key={col.key}
                        onDragOver={
                          isLegalTarget
                            ? (e) => {
                                e.preventDefault();
                                setDragOverColumn(col.key);
                              }
                            : undefined
                        }
                        onDragLeave={
                          isLegalTarget
                            ? () => setDragOverColumn((c) => (c === col.key ? null : c))
                            : undefined
                        }
                        onDrop={isLegalTarget ? (e) => handleDrop(e, col.key) : undefined}
                        className={`kit-t min-w-0 rounded-xl border bg-surface-0 p-2 ${
                          items.length === 0 && !isLegalTarget ? "hidden md:block" : ""
                        } ${
                          isDragOver
                            ? "border-accent bg-accent/[0.06] ring-2 ring-accent/40"
                            : "border-hairline"
                        }`}
                      >
                        <div className="flex items-center justify-between px-1 pb-2 pt-0.5">
                          <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                            <span
                              aria-hidden
                              className={`h-1.5 w-1.5 rounded-full ${dotClassFor(col.hue)}`}
                            />
                            {col.label}
                          </span>
                          <span className="rounded-full border border-hairline px-1.5 py-0.5 text-[11px] tabular-nums text-muted">
                            {items.length}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {items.length === 0 ? (
                            <div className="flex h-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-hairline text-muted">
                              <Icon name="list-checks" className="h-3.5 w-3.5" />
                              <span className="text-xs">Nothing here</span>
                            </div>
                          ) : (
                            items.map((t, i) => (
                              <TaskCard
                                key={t.id}
                                task={t}
                                tasks={tasks}
                                delay={i * 40}
                                isDragging={draggingTask?.id === t.id}
                                nowMs={nowMs}
                                readOnly={readOnly}
                                onApprove={(id) => void approve(id)}
                                onRetry={(id) => void requeue(id)}
                                onDragStart={handleDragStart}
                                onDragEnd={handleDragEnd}
                              />
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div key={shown.id} className="mt-4 h-[420px] rounded-xl border border-hairline">
                  <FlowCanvas tasks={tasks} />
                </div>
              )}

              <StatusLegend />

              <section aria-label="Activity feed" className="mt-5 border-t border-hairline pt-4">
                <h3 className="text-sm font-semibold">Activity</h3>
                <p className="mb-2 text-xs text-muted">
                  Everything the fleet did on this mission, newest first.
                </p>
                <ActivityFeed key={shown.id} run={shown} startMs={createdMs} />
              </section>
            </>
          ) : selected && detailError ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 rounded-xl border border-hue-red/30 bg-hue-red/[0.05] px-4 py-10 text-center"
            >
              <p className="max-w-md text-sm text-foreground/90">{detailError}</p>
              <span className="flex gap-2">
                {!detailError.includes("couldn't find") && (
                  <Button
                    variant="secondary"
                    icon="refresh"
                    onClick={() => {
                      setDetailError(null);
                      setPollNonce((n) => n + 1);
                    }}
                  >
                    Retry
                  </Button>
                )}
                <Button variant="ghost" onClick={closeBoard}>
                  Back to missions
                </Button>
              </span>
            </div>
          ) : (
            <div aria-busy="true" aria-label="Loading mission" className="space-y-3 pt-2">
              <Skeleton height={20} width="66%" />
              <Skeleton height={16} width="33%" />
              <Skeleton height={160} className="rounded-xl" />
              <p className="text-center text-xs text-muted">Loading mission…</p>
            </div>
          )}
        </Panel>
      )}

      <Panel
        title="Mission history"
        description="Pick one to open its board. Identical goals are grouped."
        className="mt-6"
        delay={80}
        hue="violet"
      >
        <MissionHistory
          runs={runs}
          loaded={runsLoaded}
          loadError={loadError}
          selectedId={replay.active ? null : selected}
          nowMs={historyNow}
          summaries={summaries}
          onSelect={selectRun}
          onRetry={() => void refreshRuns()}
        />
        {loadError && runs.length > 0 && (
          <p role="alert" className="mt-3 text-xs text-danger-soft">
            {loadError}{" "}
            <button
              type="button"
              onClick={() => void refreshRuns()}
              className="kit-focus rounded text-[var(--accent-soft)] underline underline-offset-2"
            >
              Retry
            </button>
          </p>
        )}
      </Panel>

      {/* Same three-card explainer every other screen in the app ends with. */}
      <HowItWorks
        title="How a mission works"
        className="mt-6"
        delay={20}
        steps={MISSION_STEPS}
        hue="violet"
      />
    </main>
  );
}

const MISSION_STEPS: ExplainerStep[] = [
  {
    hue: "violet",
    title: "Say what you want done",
    description:
      "Pick a mission type, answer a couple of questions and press Launch. The orchestrator writes the plan: how many steps there are, what each one does, and which agent suits it.",
  },
  {
    hue: "violet",
    title: "Watch it run",
    description:
      "Cards move left to right across the board as agents pick them up. Each one shows its step number, its agent, how long it took, what it produced, and what it cost. Switch to Graph for the same tasks drawn as a dependency map.",
  },
  {
    hue: "violet",
    title: "Step in where it matters",
    description:
      "Approve anything parked in Needs approval, retry a step that failed, and drag a Done, Failed or Needs approval card back to To do to put that step back in the queue.",
  },
];
