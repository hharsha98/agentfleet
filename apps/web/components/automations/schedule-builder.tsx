"use client";

import { useState } from "react";

import { Icon } from "@/components/landing/icons";
import { Button, Chip, Field, Segmented, Select, TextArea, TextInput, useToast } from "@/components/kit";
import { MicButton } from "@/components/mic-button";
import { failureText } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import {
  DAY_NAMES,
  DEFAULT_DRAFT,
  GOAL_EXAMPLES,
  WEEKDAY_ORDER,
  buildCron,
  deriveName,
  describeDraft,
  validateCustom,
  type Frequency,
  type ScheduleDraft,
} from "./cron";

const FREQUENCIES = [
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekly", label: "Weekly" },
  { value: "custom", label: "Custom" },
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const two = (n: number) => String(n).padStart(2, "0");

export function ScheduleBuilder({ onCreated }: { onCreated: () => void }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<ScheduleDraft>(DEFAULT_DRAFT);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cron = buildCron(draft);
  const customProblem = draft.frequency === "custom" && cron ? validateCustom(cron) : null;
  const canCreate = !busy && goal.trim().length > 0 && cron.length > 0 && !customProblem;
  const patch = (p: Partial<ScheduleDraft>) => setDraft((d) => ({ ...d, ...p }));
  const minuteOptions = MINUTES.includes(draft.minute) ? MINUTES : [...MINUTES, draft.minute].sort((a, b) => a - b);

  function toggleDay(day: number) {
    const has = draft.days.includes(day);
    // Always keep at least one day picked.
    if (has && draft.days.length === 1) return;
    patch({ days: has ? draft.days.filter((d) => d !== day) : [...draft.days, day] });
  }

  async function create() {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/v1/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || deriveName(goal), goal: goal.trim(), cron }),
      });
      if (res.ok) {
        setName("");
        setGoal("");
        toast({ title: "Automation created", description: describeDraft(draft), tone: "success" });
        onCreated();
      } else {
        setError(await failureText(res, "Could not create the automation"));
      }
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const showTime = draft.frequency !== "hourly" && draft.frequency !== "custom";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
      className="space-y-5 rounded-xl border border-hairline bg-surface-0/40 p-4 sm:p-5"
    >
      <div>
        <h3 className="text-base font-semibold tracking-tight">New automation</h3>
        <p className="mt-0.5 text-[13px] text-muted">Pick when it runs, then say what the agents should do.</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">How often</p>
        <Segmented
          wrap
          ariaLabel="How often"
          value={draft.frequency}
          onChange={(v) => patch({ frequency: v as Frequency })}
          options={FREQUENCIES}
        />
      </div>

      {draft.frequency === "hourly" ? (
        <div className="max-w-[14rem]">
          <Field label="Minute past the hour (UTC)">
            <Select value={draft.minute} onChange={(e) => patch({ minute: Number(e.target.value) })}>
              {minuteOptions.map((m) => (
                <option key={m} value={m}>
                  :{two(m)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}

      {showTime ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-24">
            <Field label="Hour">
              <Select value={draft.hour} onChange={(e) => patch({ hour: Number(e.target.value) })}>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {two(h)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="w-24">
            <Field label="Minute">
              <Select value={draft.minute} onChange={(e) => patch({ minute: Number(e.target.value) })}>
                {minuteOptions.map((m) => (
                  <option key={m} value={m}>
                    {two(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="pb-2.5 text-sm text-muted">UTC (the server clock, not your local time)</p>
        </div>
      ) : null}

      {draft.frequency === "weekly" ? (
        <div role="group" aria-label="Days of the week" className="space-y-2">
          <p className="text-sm font-medium">On these days</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_ORDER.map((d) => (
              <Chip key={d} selected={draft.days.includes(d)} onClick={() => toggleDay(d)} aria-label={DAY_NAMES[d]}>
                {DAY_NAMES[d].slice(0, 3)}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}

      {draft.frequency === "custom" ? (
        <Field
          label="Cron schedule"
          hint="Five parts: minute, hour, day of month, month, weekday. Times are UTC. On the shared demo a schedule can run at most once an hour."
          error={customProblem ?? undefined}
        >
          <TextInput
            value={draft.custom}
            onChange={(e) => patch({ custom: e.target.value })}
            placeholder="0 9 * * *"
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
      ) : null}

      <div className="rounded-lg border border-hairline bg-surface-1 px-3.5 py-3" aria-live="polite">
        <p className="text-sm font-medium text-foreground">{describeDraft(draft)}</p>
        {cron ? (
          <p className="mt-1 text-xs text-muted">
            Behind the scenes: <code className="font-mono text-foreground">{cron}</code>
          </p>
        ) : null}
      </div>

      <Field label="Name (optional)" hint="Shown on the card. Left empty, it uses the start of your goal.">
        <TextInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (e.g. Daily competitor scan)"
          maxLength={120}
        />
      </Field>

      <div className="space-y-2">
        <Field label="What should the agents do?" required>
          <div className="relative">
            <TextArea
              autoGrow
              maxHeight={200}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Describe the task, the same way you would on the Missions page"
              maxLength={2000}
              className="pb-10"
            />
            <MicButton
              className="absolute bottom-2 right-2 py-1"
              onTranscript={(t) => setGoal((v) => (v ? `${v} ${t}` : t))}
            />
          </div>
        </Field>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Example goals">
          {GOAL_EXAMPLES.map((g) => (
            <Chip key={g} onClick={() => setGoal(g)} selected={goal === g}>
              {g}
            </Chip>
          ))}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-hue-red/35 bg-hue-red/10 px-3 py-2 text-sm text-danger-soft"
        >
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}

      <Button type="submit" icon="plus" loading={busy} disabled={!canCreate && !busy}>
        Create
      </Button>
    </form>
  );
}
