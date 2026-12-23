"use client";

// One row per job, in plain words. Switch, last run, next run, Run now, edit, delete.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  missionHref,
  parseApiDate,
  relativeTime,
} from "@/components/dash/format";
import { Button, IconButton, Skeleton, Toggle } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { EmptyRoom, LitCard } from "@/components/room";

import { deleteSchedule, runScheduleNow } from "./actions";
import {
  describeCronLocal,
  formatWhen,
  nextRuns,
  untilText,
} from "./cron-sentence";
import { displayName, sameSentence } from "./job-text";
import type { ScheduledRun } from "./types";

type RunState = {
  state: "idle" | "busy" | "done" | "failed";
  runId?: string;
  message?: string;
};

function JobRow({
  job,
  now,
  zone,
  selected,
  planned,
  onSelect,
  onEdit,
  onToggle,
  onDeleted,
}: {
  job: ScheduledRun;
  /** The server does not start jobs by itself: say "Planned for", not "Next run". */
  planned: boolean;
  now: Date;
  zone: string;
  selected: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onToggle: (enabled: boolean) => Promise<string | null>;
  onDeleted: () => void;
}) {
  const ref = now.getTime();
  const [run, setRun] = useState<RunState>({ state: "idle" });
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (selected)
      rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [selected]);

  const shown = displayName(job.name);
  const repeats = sameSentence(job.name, job.goal);
  const next = job.enabled ? nextRuns(job.cron, ref, 1)[0] : undefined;
  const last = parseApiDate(job.last_run_at);

  async function flip(enabled: boolean) {
    setProblem(null);
    const message = await onToggle(enabled);
    if (message) setProblem(message);
  }

  async function runNow() {
    setRun({ state: "busy" });
    const result = await runScheduleNow(job.id);
    setRun(
      result.ok
        ? { state: "done", runId: result.runId }
        : { state: "failed", message: result.message },
    );
  }

  async function remove() {
    setDeleting(true);
    setProblem(null);
    const result = await deleteSchedule(job.id);
    if (result.ok) {
      onDeleted();
      return;
    }
    setDeleting(false);
    setProblem(result.message);
  }

  return (
    <li ref={rowRef} className="list-none">
      <LitCard selected={selected} className="rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0 flex-1 basis-64">
            <button
              type="button"
              onClick={onSelect}
              className="kit-focus -mx-1 flex max-w-full items-center gap-2 rounded px-1 text-left"
              aria-label={`Show ${shown.name} on the dial`}
            >
              <h3 className="truncate text-base font-medium text-foreground">
                {shown.name}
              </h3>
              {shown.sample ? (
                <span className="shrink-0 rounded-full border border-white/15 px-2 text-xs leading-5 text-muted">
                  Sample
                </span>
              ) : null}
            </button>
            <p className="mt-0.5 truncate text-[15px] room-ink">
              {describeCronLocal(job.cron, zone, ref)}
            </p>
            {repeats ? null : (
              <p className="mt-0.5 truncate text-[13px] text-muted">
                {job.goal}
              </p>
            )}
          </div>
          <Toggle
            checked={job.enabled}
            onChange={(v) => void flip(v)}
            label={
              <>
                {job.enabled ? "On" : "Off"}
                <span className="sr-only"> {shown.name}</span>
              </>
            }
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
            <span>
              {last ? (
                <>
                  Last run{" "}
                  <span className="tabular-nums text-foreground">
                    {Math.abs(last.getTime() - ref) < 60_000
                      ? "just now"
                      : relativeTime(last, now)}
                  </span>
                </>
              ) : (
                "Has not run yet"
              )}
            </span>
            <span>
              {job.enabled ? (
                next !== undefined ? (
                  planned ? (
                    <>
                      Planned for{" "}
                      <span className="tabular-nums text-foreground">
                        {formatWhen(next, ref, zone)}
                      </span>
                    </>
                  ) : (
                    <>
                      Next run{" "}
                      <span className="tabular-nums text-foreground">
                        {formatWhen(next, ref, zone)}
                      </span>
                      , in {untilText(next, ref)}
                    </>
                  )
                ) : (
                  "No coming run"
                )
              ) : (
                "Paused. Switch it on to run again."
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {run.state === "done" && run.runId ? (
              <Link
                href={missionHref(run.runId)}
                className="kit-focus inline-flex h-10 items-center gap-1.5 rounded-lg border border-hue-green/35 bg-hue-green/12 px-3 text-sm text-foreground sm:h-8 sm:text-[13px]"
              >
                <Icon name="check" className="h-4 w-4 text-ok-soft" />
                Started. Open the mission
              </Link>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                icon="play"
                loading={run.state === "busy"}
                onClick={() => void runNow()}
              >
                Run now
              </Button>
            )}
            <IconButton
              icon="pencil"
              size="sm"
              aria-label={`Edit ${shown.name}`}
              onClick={onEdit}
            />
            {confirming ? (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  icon="trash"
                  loading={deleting}
                  onClick={() => void remove()}
                >
                  Yes, delete
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={deleting}
                  onClick={() => setConfirming(false)}
                >
                  Keep it
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                icon="trash"
                onClick={() => setConfirming(true)}
              >
                Delete
              </Button>
            )}
          </div>
        </div>

        {run.state === "failed" || problem ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 text-[13px] text-danger-soft"
          >
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
            {run.state === "failed" ? run.message : problem}
          </p>
        ) : null}
      </LitCard>
    </li>
  );
}

export function JobList({
  schedules,
  error,
  now,
  zone,
  selectedId,
  onSelect,
  onEdit,
  onToggle,
  onDeleted,
  onRetry,
  onAdd,
  planned,
  footnote,
}: {
  /** See JobRow. */
  planned: boolean;
  /** One quiet line under the list. */
  footnote?: string | null;
  schedules: ScheduledRun[] | null;
  error: string | null;
  now: Date;
  zone: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onEdit: (job: ScheduledRun) => void;
  onToggle: (id: string, enabled: boolean) => Promise<string | null>;
  /** Called with the job id as soon as the server has deleted it. */
  onDeleted: (id: string) => void;
  onRetry: () => void;
  onAdd: () => void;
}) {
  if (schedules === null && !error) {
    return (
      <div
        className="space-y-3"
        aria-busy="true"
        aria-label="Loading your jobs"
      >
        <Skeleton height={132} className="rounded-xl" />
        <Skeleton height={132} className="rounded-xl" />
      </div>
    );
  }
  if (schedules === null) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-4"
      >
        <p className="flex items-start gap-2 text-sm text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
        <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (schedules.length === 0) {
    return (
      <EmptyRoom
        picture="automations"
        title="No jobs yet."
        body="A job is a task with a time. For example: every weekday at 09:00, read the AI news and write 5 bullet points."
        action={
          <Button icon="plus" onClick={onAdd}>
            Set up your first job
          </Button>
        }
      />
    );
  }
  return (
    <>
      {error ? (
        <p className="mb-3 text-[13px] text-danger-soft">{error}</p>
      ) : null}
      <ul className="space-y-3">
        {schedules.map((job) => (
          <JobRow
            key={job.id}
            job={job}
            now={now}
            zone={zone}
            selected={selectedId === job.id}
            planned={planned}
            onSelect={() => onSelect(job.id)}
            onEdit={() => onEdit(job)}
            onToggle={(enabled) => onToggle(job.id, enabled)}
            onDeleted={() => onDeleted(job.id)}
          />
        ))}
      </ul>
      {footnote ? (
        <p className="mt-5 text-[13px] text-muted">{footnote}</p>
      ) : null}
    </>
  );
}
