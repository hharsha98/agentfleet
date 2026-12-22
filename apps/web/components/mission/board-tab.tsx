"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Button, Skeleton, useToast } from "@/components/kit";
import { Icon, type IconName } from "@/components/landing/icons";
import { OverflowMenu, RecordedTag } from "@/components/room";

import { BoardLanes } from "./board-lanes";
import { feedLines, plainSpan, silentForMs } from "./board-logic";
import { PlanningView } from "./planning-view";
import { MapView } from "./map-view";
import { NeedsYou } from "./needs-you";
import { RecordedBar } from "./recorded-bar";
import { ReportView } from "./report-view";
import { StatusLine } from "./status-line";
import { StepDrawer } from "./step-drawer";
import { StoryView } from "./story-view";
import {
  deliverableMarkdown,
  hasReportStatus,
  PLAIN_FAILURE,
  type MissionRun,
  type MissionTask,
} from "./helpers";
import type { useMissionReplay } from "./use-mission-hooks";
import type { useTaskActions } from "./use-task-actions";

type View = "board" | "map" | "story" | "report";
const VIEWS: { id: View; label: string; icon: IconName }[] = [
  { id: "board", label: "Board", icon: "layers" },
  { id: "map", label: "Map", icon: "network" },
  { id: "story", label: "Story", icon: "scroll-text" },
  { id: "report", label: "Report", icon: "file-text" },
];

// After the mission finishes the page may only jump to the report if the visitor
// has not touched anything for this long.
const IDLE_BEFORE_AUTO_REPORT_MS = 10_000;

type Props = {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
  replay: ReturnType<typeof useMissionReplay>;
  actions: ReturnType<typeof useTaskActions>;
  busy: boolean;
  canWatchRecorded: boolean;
  onLaunch: (goal: string) => void;
  onNewMission: () => void;
  onClose: () => void;
  onWatchRecorded: () => void;
};

/** The open mission. Keyed by the mission's id by the page, so every mission starts fresh. */
export function BoardTab({ run, tasks, nowMs, replay, actions, busy, canWatchRecorded, onLaunch, onNewMission, onClose, onWatchRecorded }: Props) {
  const { toast } = useToast();
  const readOnly = replay.active;
  const planning = run.status === "planning" && tasks.length === 0;
  const hasReport = hasReportStatus(run.status) && deliverableMarkdown(tasks) !== "";
  const finishedOk = run.status === "done" || run.status === "done_with_issues";

  const [view, setView] = useState<View>("board");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sweepKey, setSweepKey] = useState(0);
  const [reportReady, setReportReady] = useState(false);
  const lastTouch = useRef(0);
  const wasFinished = useRef<boolean | null>(null);

  // The finish: one light sweep, and the report only if the visitor has been idle.
  useEffect(() => {
    if (wasFinished.current === false && finishedOk) {
      setSweepKey((k) => k + 1);
      if (Date.now() - lastTouch.current >= IDLE_BEFORE_AUTO_REPORT_MS) setView("report");
      else setReportReady(true);
    }
    wasFinished.current = finishedOk;
  }, [finishedOk]);
  useEffect(() => {
    lastTouch.current = Date.now();
    const touch = () => {
      lastTouch.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, touch));
  }, []);

  const shownView: View = view === "report" && !hasReport ? "board" : view;
  const openTask = useMemo(() => tasks.find((t) => t.id === openId) ?? null, [tasks, openId]);
  const showFailedRun = run.status === "failed";
  const silent = silentForMs(run, tasks, nowMs);
  const feed = feedLines(run, tasks);

  function pick(v: View) {
    setView(v);
    if (v === "report") setReportReady(false);
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/missions?run=${run.id}`);
      toast({ title: "Link copied", tone: "success" });
    } catch {
      toast({ title: "Could not copy the link", description: "Copy it from the address bar instead.", tone: "error" });
    }
  }

  const more = [
    ...(readOnly
      ? [{ label: "Close the recording", icon: "x" as const, onSelect: onClose }]
      : [
          ...(run.sample ? [] : [{ label: "Run again", icon: "refresh" as const, hint: "Start a new mission with the same goal", onSelect: () => onLaunch(run.goal) }]),
          { label: "Copy link", icon: "link" as const, hint: "Opens this mission", onSelect: () => void copyLink() },
          { label: "Close this mission", icon: "x" as const, onSelect: onClose },
        ]),
  ];

  const viewSwitch = !planning && tasks.length > 0 ? (
          <>
          <div role="tablist" aria-label="How to look at this mission" className="grid w-full grid-cols-4 gap-2 sm:flex sm:w-auto sm:items-center">
            {VIEWS.map((v) => {
              const active = shownView === v.id;
              const locked = v.id === "report" && !hasReport;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={locked}
                  title={locked ? "Ready when the mission is finished" : undefined}
                  aria-label={locked ? "Report, ready when the mission is finished" : undefined}
                  onClick={() => pick(v.id)}
                  className={`kit-t kit-focus kit-press relative inline-flex h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-2 text-[13px] sm:h-10 sm:flex-row sm:gap-2 sm:px-3.5 sm:text-sm ${
                    active
                      ? "border-[var(--room)]/60 bg-[var(--room)]/15 text-foreground"
                      : "border-hairline bg-white/[0.03] text-muted hover:bg-white/[0.07] hover:text-foreground"
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  <Icon name={v.icon} className={`h-4 w-4 ${active ? "room-ink" : ""}`} />
                  {v.label}
                </button>
              );
            })}
          </div>
            {reportReady && hasReport && shownView !== "report" ? (
              <Button icon="file-text" onClick={() => pick("report")}>
                Read the report
              </Button>
            ) : null}
          </>
  ) : null;

  return (
    <div className="space-y-6">
      {readOnly ? <RecordedBar replay={replay} busy={busy} onRunLive={() => onLaunch(run.goal)} /> : null}

      <StatusLine
        run={run}
        tasks={tasks}
        nowMs={nowMs}
        onOpenStep={setOpenId}
        actions={
          <>
            {viewSwitch}
            {run.sample ? <RecordedTag kind="sample" /> : null}
            <Button variant="secondary" icon="plus" onClick={onNewMission}>
              New mission
            </Button>
            <OverflowMenu label="More about this mission" items={more} />
          </>
        }
      />

      {silent != null && !readOnly ? (
        <section role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-hue-amber/45 bg-hue-amber/[0.07] px-5 py-4">
          <p className="min-w-0 flex-1 basis-64 text-[15px] leading-relaxed text-foreground/90">
            Nothing has happened here for {plainSpan(silent)}, so the mission is most likely stuck.
          </p>
          {!run.sample ? (
            <Button icon="refresh" loading={busy} onClick={() => onLaunch(run.goal)}>
              Run it again
            </Button>
          ) : null}
        </section>
      ) : null}

      {run.note && !showFailedRun ? (
        <p role="status" className="max-w-[70ch] rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-[14px] leading-relaxed text-foreground/90">
          <span className="font-medium room-ink">Note. </span>
          {run.note}
        </p>
      ) : null}

      {showFailedRun ? (
        <section role="alert" className="rounded-2xl border border-hue-red/45 bg-hue-red/[0.07] p-5 sm:p-6">
          <p className="text-lg font-medium text-danger-soft">This mission could not finish</p>
          <p className="mt-2 max-w-[70ch] text-[15px] leading-relaxed text-foreground/90">{run.note?.trim() || PLAIN_FAILURE}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {!run.sample && !readOnly ? (
              <Button icon="refresh" loading={busy} onClick={() => onLaunch(run.goal)}>
                Try again
              </Button>
            ) : null}
            {canWatchRecorded ? (
              <Button variant="secondary" icon="history" onClick={onWatchRecorded}>
                Watch a recorded mission
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      <NeedsYou
        tasks={tasks}
        readOnly={readOnly}
        pending={actions.pending}
        onApprove={(id) => void actions.approve(id)}
        onRetry={(id) => void actions.requeue(id)}
        onOpen={setOpenId}
      />

      {actions.error ? (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-hue-red/35 bg-hue-red/[0.06] px-4 py-3 text-sm text-foreground/90">
          <Icon name="alert-triangle" className="h-4 w-4 shrink-0 text-danger-soft" />
          <span className="min-w-0 flex-1">{actions.error}</span>
          <Button size="sm" variant="ghost" onClick={actions.clearError}>
            Dismiss
          </Button>
        </p>
      ) : null}

      {planning ? (
        <PlanningView run={run} />
      ) : tasks.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-muted">This mission has no steps to show yet.</p>
      ) : (
        <div>
          {shownView === "board" ? (
            <>
            <BoardLanes
              tasks={tasks}
              nowMs={nowMs}
              readOnly={readOnly}
              sweepKey={sweepKey}
              onOpen={setOpenId}
              onRequeue={(id) => void actions.requeue(id)}
            />
            {feed.length > 0 ? (
              <ul aria-label="Latest events" className="mt-8 space-y-1.5 border-t border-hairline pt-5">
                {feed.map((f) => (
                  <li key={f.key} className="text-[14px] leading-snug text-muted">
                    {f.text}
                  </li>
                ))}
              </ul>
            ) : null}
            </>
          ) : shownView === "map" ? (
            <MapView run={run} tasks={tasks} nowMs={nowMs} onOpen={setOpenId} />
          ) : shownView === "story" ? (
            <StoryView run={run} tasks={tasks} nowMs={nowMs} />
          ) : (
            <ReportView run={run} tasks={tasks} nowMs={nowMs} onOpen={setOpenId} />
          )}
        </div>
      )}

      <StepDrawer
        task={openTask}
        tasks={tasks}
        nowMs={nowMs}
        readOnly={readOnly}
        pending={actions.pending}
        onClose={() => setOpenId(null)}
        onSwitch={setOpenId}
        onApprove={(id) => void actions.approve(id)}
        onRequeue={(id) => {
          void actions.requeue(id);
          setOpenId(null);
        }}
      />
    </div>
  );
}

/** What shows while the mission loads, or when it could not be loaded. */
export function BoardPlaceholder({
  error,
  onRetry,
  onClose,
}: {
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  if (error) {
    return (
      <div role="alert" className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-2xl border border-hue-red/30 bg-hue-red/[0.05] px-6 py-12 text-center">
        <p className="text-[15px] text-foreground/90">{error}</p>
        <div className="flex gap-2">
          {!error.includes("couldn't find") ? (
            <Button variant="secondary" icon="refresh" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Back to missions
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div aria-busy="true" aria-label="Loading the mission" className="space-y-5">
      <Skeleton height={40} width="55%" className="rounded-lg" />
      <Skeleton height={20} width="30%" />
      <Skeleton height={220} className="rounded-2xl" />
    </div>
  );
}
