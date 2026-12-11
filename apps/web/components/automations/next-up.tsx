"use client";

import { useState } from "react";

import { Icon } from "@/components/landing/icons";
import { Button, useToast } from "@/components/kit";
import { missionHref, parseApiDate } from "@/components/dash/format";

import { runScheduleNow } from "./actions";
import { NextRunText } from "./schedule-card";
import type { ScheduledRun } from "./types";

/** The enabled schedule that fires soonest, or null. */
export function pickNextUp(schedules: ScheduledRun[]): ScheduledRun | null {
  let best: ScheduledRun | null = null;
  let bestTime = Infinity;
  for (const s of schedules) {
    if (!s.enabled) continue;
    const t = parseApiDate(s.next_run_at)?.getTime();
    if (t !== undefined && t < bestTime) {
      best = s;
      bestTime = t;
    }
  }
  return best;
}

/** Hero moment of the Automations page: the next run, big, with Run now. */
export function NextUp({
  schedules,
  now,
  onChanged,
}: {
  schedules: ScheduledRun[];
  now: Date;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = pickNextUp(schedules);
  const enabledCount = schedules.filter((s) => s.enabled).length;

  async function runNow() {
    if (!next || running) return;
    setRunning(true);
    setError(null);
    const result = await runScheduleNow(next.id);
    setRunning(false);
    if (result.ok) {
      toast({
        title: "Mission started",
        description: next.name,
        tone: "success",
        action: { label: "Open mission", href: missionHref(result.runId) },
      });
      onChanged();
    } else {
      setError(result.message);
    }
  }

  return (
    <section aria-label="Next scheduled run" className="af-card rounded-xl bg-surface-1 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-medium text-muted">
            <Icon name="clock" className="h-4 w-4" />
            Coming up
          </p>
          {next ? (
            <div className="mt-2" aria-live="polite">
              <NextRunText schedule={next} now={now} big />
              <p className="mt-1.5 truncate text-sm text-muted">{next.name}</p>
            </div>
          ) : (
            <div className="mt-2">
              <p className="text-xl font-semibold tracking-tight">
                {enabledCount > 0 ? "Next run time is not available yet" : "Nothing is scheduled"}
              </p>
              <p className="mt-1 text-sm text-muted">
                {enabledCount > 0
                  ? "The server has not reported a next run. Reload in a moment."
                  : "Create an automation below and its next run shows up here."}
              </p>
            </div>
          )}
        </div>
        {next ? (
          <Button icon="play" variant="secondary" loading={running} onClick={() => void runNow()}>
            Run it now
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </section>
  );
}
