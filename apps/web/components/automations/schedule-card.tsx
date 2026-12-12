"use client";

import { useState } from "react";

import { Icon } from "@/components/landing/icons";
import { Button, StatusPill, Toggle, useToast } from "@/components/kit";
import { failureText, formatUtc, missionHref, parseApiDate, relativeTime } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import { runScheduleNow } from "./actions";
import { describeCron } from "./cron";
import type { ScheduledRun } from "./types";

/** The "next run" line: the hero of the Automations page. Shared by the cards and the top strip. */
export function NextRunText({ schedule, now, big = false }: { schedule: ScheduledRun; now: Date; big?: boolean }) {
  if (!schedule.enabled) {
    return <p className="text-sm text-muted">Paused. Turn it on to schedule the next run.</p>;
  }
  const next = parseApiDate(schedule.next_run_at);
  if (!next) {
    return <p className="text-sm text-muted">Next run time is not available right now.</p>;
  }
  const rel = next.getTime() <= now.getTime() ? "any moment now" : relativeTime(next, now);
  return (
    <p className={big ? "text-2xl font-semibold tracking-tight sm:text-3xl" : "text-base font-semibold"}>
      <span className="text-[0.6em] font-medium text-muted">Next run</span>{" "}
      <span className="tabular-nums">{rel}</span>
      <span
        className={
          big ? "mt-1 block text-sm font-normal text-muted sm:ml-2 sm:mt-0 sm:inline" : "ml-2 text-[13px] font-normal text-muted"
        }
      >
        {formatUtc(next)}
      </span>
    </p>
  );
}

export function ScheduleCard({
  schedule,
  now,
  onChanged,
}: {
  schedule: ScheduledRun;
  now: Date;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [toggling, setToggling] = useState(false);
  const [running, setRunning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const last = parseApiDate(schedule.last_run_at);

  async function toggle(enabled: boolean) {
    if (toggling) return;
    setToggling(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/schedules/${schedule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) onChanged();
      else setError(await failureText(res, "Could not change the schedule"));
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setToggling(false);
    }
  }

  async function runNow() {
    if (running) return;
    setRunning(true);
    setError(null);
    const result = await runScheduleNow(schedule.id);
    setRunning(false);
    if (result.ok) {
      toast({
        title: "Mission started",
        description: schedule.name,
        tone: "success",
        action: { label: "Open mission", href: missionHref(result.runId) },
      });
      onChanged();
    } else {
      setError(result.message);
    }
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/schedules/${schedule.id}`, { method: "DELETE" });
      if (res.ok) {
        onChanged();
        return;
      }
      setError(await failureText(res, "Could not delete the automation"));
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setDeleting(false);
  }

  return (
    <li className="rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold tracking-tight">{schedule.name}</h3>
          <p className="mt-1 line-clamp-2 break-words text-sm text-muted">{schedule.goal}</p>
        </div>
        <Toggle
          checked={schedule.enabled}
          disabled={toggling}
          onChange={(v) => void toggle(v)}
          label={schedule.enabled ? "On" : "Off"}
        />
      </div>

      <div className="mt-3 border-t border-hairline pt-3">
        <NextRunText schedule={schedule} now={now} />
        <p className="mt-1.5 text-[13px] text-foreground">{describeCron(schedule.cron)}</p>
        <p className="mt-1 text-xs text-muted">
          <code className="font-mono">{schedule.cron}</code>
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-3">
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <Icon name="history" className="h-4 w-4" />
          {last ? (
            <span>
              Last run <span className="tabular-nums text-foreground">{relativeTime(last, now)}</span>
            </span>
          ) : (
            <StatusPill status="not-run" label="Not run yet" />
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" icon="play" loading={running} onClick={() => void runNow()}>
            Run now
          </Button>
          {confirming ? (
            <>
              <Button size="sm" variant="danger" icon="trash" loading={deleting} onClick={() => void remove()}>
                Yes, delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>
                Keep
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirming(true)}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {confirming && !deleting ? (
        <p className="mt-2 text-[13px] text-muted" role="status">
          Delete this automation? It stops running and this cannot be undone.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 flex items-start gap-2 text-[13px] text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </li>
  );
}
