"use client";

// Build a job by finishing one sentence:
// "Every weekday at 09:00, ask the fleet to read the AI news and write 5 bullet points."
// Each blank opens friendly choices underneath. Times are the visitor's own clock;
// cron-sentence.ts turns them into the server's UTC cron.

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Button, Select, TextArea, TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room";
import { missionHref } from "@/components/dash/format";

import { runScheduleNow, saveSchedule } from "./actions";
import {
  DAY_NAMES,
  DAY_SHORT,
  DEFAULT_SENTENCE,
  WEEK_ORDER,
  cronToSentence,
  describeSentence,
  formatWhen,
  hourlyAllowed,
  nextRuns,
  sentenceToCron,
  timeText,
  zoneLabel,
  type Cadence,
  type Sentence,
} from "./cron-sentence";
import { deriveName } from "./cron";
import { firstRunText } from "./dial-points";
import type { ScheduleInfo } from "./info";
import { TASK_IDEAS, whenWords } from "./sentence-words";
import type { ScheduledRun } from "./types";

const WHEN_CHOICES: { cadence: Cadence; title: string; hint: string }[] = [
  { cadence: "daily", title: "Every day", hint: "Seven days a week" },
  { cadence: "weekdays", title: "Every weekday", hint: "Monday to Friday" },
  {
    cadence: "weekly",
    title: "On chosen days",
    hint: "Pick the days yourself",
  },
  { cadence: "monthly", title: "First of the month", hint: "Once a month" },
  {
    cadence: "hourly",
    title: "Every hour",
    hint: "At the same minute each hour",
  },
];

const QUICK_TIMES = [
  { label: "Early, 06:00", hour: 6, minute: 0 },
  { label: "Morning, 09:00", hour: 9, minute: 0 },
  { label: "Lunch, 12:00", hour: 12, minute: 0 },
  { label: "Evening, 18:00", hour: 18, minute: 0 },
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

type Blank = "when" | "time" | "task";

/** "tomorrow 09:00" becomes "Tomorrow 09:00" where it starts a line. */
function firstBig(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Read the news" becomes "read the news" inside a sentence; "AI news" keeps its capitals. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function blankClass(open: boolean, empty: boolean): string {
  return [
    "kit-focus inline-flex max-w-full items-baseline rounded-lg border px-2.5 py-0.5 text-left align-baseline leading-[1.25]",
    "transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
    open
      ? "border-[var(--room)] bg-[color-mix(in_oklab,var(--room)_18%,transparent)] text-foreground"
      : empty
        ? "border-dashed border-[color-mix(in_oklab,var(--room)_60%,transparent)] bg-transparent text-muted hover:bg-[color-mix(in_oklab,var(--room)_10%,transparent)]"
        : "border-[color-mix(in_oklab,var(--room)_45%,transparent)] bg-[color-mix(in_oklab,var(--room)_9%,transparent)] room-ink hover:bg-[color-mix(in_oklab,var(--room)_17%,transparent)]",
  ].join(" ");
}

export type Prefill = { agentName?: string; task?: string };

export type SavedJob = { job: ScheduledRun | null; edited: boolean };

export function SentenceBuilder({
  zone,
  now,
  info,
  editing,
  prefill,
  onSaved,
  onCancelEdit,
  onShowDial,
  planned = false,
}: {
  zone: string;
  now: Date;
  info: ScheduleInfo | null;
  editing: ScheduledRun | null;
  prefill: Prefill | null;
  onSaved: (saved: SavedJob) => void;
  onCancelEdit: () => void;
  /** Brings the dial into view with this job picked. */
  onShowDial: (id: string) => void;
  planned?: boolean;
}) {
  const refMs = now.getTime();
  const initial = useMemo(() => {
    if (!editing) return { sentence: DEFAULT_SENTENCE, custom: false };
    const s = cronToSentence(editing.cron, zone, refMs);
    return { sentence: s ?? DEFAULT_SENTENCE, custom: s === null };
    // Only the job being edited decides the start values; later clock ticks must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  const [sentence, setSentence] = useState<Sentence>(initial.sentence);
  const [task, setTask] = useState(editing?.goal ?? prefill?.task ?? "");
  const [name, setName] = useState(editing?.name ?? "");
  const [agentName, setAgentName] = useState(prefill?.agentName ?? "");
  const [ideaTitle, setIdeaTitle] = useState("");
  const [open, setOpen] = useState<Blank | null>(
    editing || prefill?.task ? null : "task",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // After a save the builder gives way to a finished card: the job and its sentence as saved.
  const [saved, setSaved] = useState<{ job: ScheduledRun; text: string } | null>(null);
  const [run, setRun] = useState<{
    state: "idle" | "busy" | "done" | "failed";
    runId?: string;
    message?: string;
  }>({
    state: "idle",
  });
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const focusFirst = useRef(false);
  const refs = useRef<Record<Blank, HTMLButtonElement | null>>({
    when: null,
    time: null,
    task: null,
  });

  const hourlyOk = hourlyAllowed(info?.min_gap_seconds);
  const cron = sentenceToCron(sentence, zone, refMs);
  const upcoming = nextRuns(cron, refMs, 3);
  const cleanTask = task.trim();
  const goal =
    agentName && cleanTask
      ? `Use the ${agentName} agent for this: ${cleanTask}`
      : cleanTask;
  const canSave = !busy && cleanTask.length > 0;

  function patch(p: Partial<Sentence>) {
    setSentence((s) => ({ ...s, ...p }));
    setSaved(null);
  }

  function pickCadence(cadence: Cadence) {
    patch({ cadence });
    // Pick the day list and move on to the time, the next thing a visitor needs.
    if (cadence !== "weekly") setOpen("time");
  }

  function toggleDay(day: number) {
    const has = sentence.days.includes(day);
    if (has && sentence.days.length === 1) return;
    patch({
      days: has
        ? sentence.days.filter((d) => d !== day)
        : [...sentence.days, day],
    });
  }

  function close(restore: boolean) {
    const was = open;
    setOpen(null);
    if (restore && was) refs.current[was]?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      close(true);
    }
  }

  async function submit() {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    setRun({ state: "idle" });
    const result = await saveSchedule(
      { name: name.trim() || ideaTitle || deriveName(cleanTask), goal, cron },
      editing?.id,
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setOpen(null);
    if (editing) {
      setSaved(null);
      onSaved({ job: result.value, edited: true });
      return;
    }
    if (result.value) {
      setSaved({
        job: result.value,
        text: `${describeSentence(sentence)}, ask ${agentWords} to ${lowerFirst(cleanTask).replace(/([^.!?])$/, "$1.")}`,
      });
    }
    setTask("");
    setName("");
    setIdeaTitle("");
    setAgentName("");
    onSaved({ job: result.value, edited: false });
  }

  async function tryOnce(job: ScheduledRun) {
    setRun({ state: "busy" });
    const result = await runScheduleNow(job.id);
    setRun(
      result.ok
        ? { state: "done", runId: result.runId }
        : { state: "failed", message: result.message },
    );
  }

  const timeWords =
    sentence.cadence === "hourly"
      ? `${sentence.minute} minutes past`
      : timeText(sentence.hour, sentence.minute);
  const agentWords = agentName || "the fleet";

  // The panel's top comes into view when the state changes, so the change is never off screen.
  const isSaved = saved !== null;
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const el = rootRef.current;
    if (el) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (el.getBoundingClientRect().top < 56) el.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    }
    if (isSaved) doneHeading.current?.focus({ preventScroll: true });
    else if (focusFirst.current) {
      focusFirst.current = false;
      refs.current.when?.focus({ preventScroll: true });
    }
  }, [isSaved]);

  function another() {
    setSentence(DEFAULT_SENTENCE);
    setOpen("task");
    setRun({ state: "idle" });
    setError(null);
    focusFirst.current = true;
    setSaved(null);
  }

  if (saved) {
    const first = firstRunText(saved.job.cron, refMs, zone);
    return (
      <div ref={rootRef} className="scroll-mt-20" data-tour="sentence">
        <div role="status" className="room-rise">
          <span className="stage-tile flex h-11 w-11 items-center justify-center">
            <span className="room-ink h-5 w-5">
              <Icon name="check" className="block h-full w-full" />
            </span>
          </span>
          <h2
            ref={doneHeading}
            tabIndex={-1}
            className="mt-4 font-display text-[30px] font-normal leading-tight text-foreground outline-none sm:text-[36px]"
          >
            {planned ? "Your job is saved." : "Your job is on."}
          </h2>
          <p className="mt-3 max-w-[60ch] font-display text-[20px] leading-snug text-foreground/90 sm:text-[22px]">
            {saved.text}
          </p>
          {first ? (
            <p className="mt-3 text-[15px] text-muted">
              {planned ? "Planned for" : "First run"}: <span className="text-foreground">{first}</span>
            </p>
          ) : null}
          {run.state === "failed" ? (
            <p role="alert" className="mt-3 text-sm text-danger-soft">
              {run.message}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {run.state === "done" && run.runId ? (
              <Link
                href={missionHref(run.runId)}
                className="kit-focus inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-foreground underline underline-offset-2"
              >
                The mission has started. Open it
                <Icon name="arrow-right" className="h-4 w-4" />
              </Link>
            ) : (
              <Button icon="play" loading={run.state === "busy"} onClick={() => void tryOnce(saved.job)}>
                Run now
              </Button>
            )}
            <Button variant="secondary" onClick={() => onShowDial(saved.job.id)}>
              Show it on the dial
            </Button>
            <Button variant="ghost" icon="plus" onClick={another}>
              Set up another
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="scroll-mt-20" onKeyDown={onKeyDown} data-tour="sentence">
      {editing ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--room)_35%,transparent)] bg-[color-mix(in_oklab,var(--room)_8%,transparent)] px-4 py-3">
          <p className="text-sm text-foreground">
            You are changing{" "}
            <strong className="font-medium">{editing.name}</strong>.
            {initial.custom
              ? " Its schedule is a custom one the sentence cannot show, so pick a new time below."
              : ""}
          </p>
          <Button size="sm" variant="ghost" onClick={onCancelEdit}>
            Cancel
          </Button>
        </div>
      ) : null}

      <p className="font-display text-[26px] font-normal leading-[1.7] text-foreground sm:text-[32px] sm:leading-[1.65]">
        <button
          ref={(el) => {
            refs.current.when = el;
          }}
          type="button"
          aria-expanded={open === "when"}
          aria-controls={panelId}
          onClick={() => setOpen(open === "when" ? null : "when")}
          className={blankClass(open === "when", false)}
        >
          {whenWords(sentence)}
        </button>{" "}
        at{" "}
        <button
          ref={(el) => {
            refs.current.time = el;
          }}
          type="button"
          aria-expanded={open === "time"}
          aria-controls={panelId}
          onClick={() => setOpen(open === "time" ? null : "time")}
          className={blankClass(open === "time", false)}
        >
          {timeWords}
        </button>
        , ask <span className="room-ink">{agentWords}</span> to{" "}
        <button
          ref={(el) => {
            refs.current.task = el;
          }}
          type="button"
          aria-expanded={open === "task"}
          aria-controls={panelId}
          onClick={() => setOpen(open === "task" ? null : "task")}
          className={blankClass(open === "task", cleanTask.length === 0)}
        >
          <span className="line-clamp-2 break-words">
            {cleanTask || "describe the task"}
          </span>
        </button>
        .
      </p>

      <p className="mt-1 text-[13px] text-muted">
        Press a coloured part of the sentence to change it.
      </p>

      <div id={panelId} className="mt-5">
        {open === "when" ? (
          <div
            role="group"
            aria-label="When should it run?"
            className="room-rise"
          >
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {WHEN_CHOICES.map((c) => {
                const blocked = c.cadence === "hourly" && !hourlyOk;
                return (
                  <LitButton
                    key={c.cadence}
                    selected={sentence.cadence === c.cadence}
                    disabled={blocked}
                    onClick={() => pickCadence(c.cadence)}
                    className="rounded-xl px-4 py-3"
                  >
                    <span className="block text-sm font-medium text-foreground">
                      {c.title}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {blocked ? "Not on this shared demo" : c.hint}
                    </span>
                  </LitButton>
                );
              })}
            </div>
            {sentence.cadence === "weekly" ? (
              <div className="mt-4">
                <p className="mb-2 text-[13px] text-muted">Which days?</p>
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Days of the week"
                >
                  {WEEK_ORDER.map((d) => (
                    <LitButton
                      key={d}
                      selected={sentence.days.includes(d)}
                      aria-label={DAY_NAMES[d]}
                      onClick={() => toggleDay(d)}
                      className="flex h-11 min-w-[52px] items-center justify-center rounded-lg px-3 text-sm text-foreground"
                    >
                      {DAY_SHORT[d]}
                    </LitButton>
                  ))}
                </div>
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setOpen("time")}
                  >
                    Next: pick the time
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {open === "time" ? (
          <div role="group" aria-label="What time?" className="room-rise">
            <p className="mb-3 text-[13px] text-muted">
              {sentence.cadence === "hourly"
                ? "At which minute of the hour?"
                : `What time? This is ${zoneLabel(zone)}.`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {sentence.cadence === "hourly" ? null : (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <span className="sr-only">Hour</span>
                  <Select
                    aria-label="Hour"
                    value={sentence.hour}
                    onChange={(e) => patch({ hour: Number(e.target.value) })}
                    className="w-24"
                  >
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}
                      </option>
                    ))}
                  </Select>
                  <span aria-hidden>:</span>
                </label>
              )}
              <label className="flex items-center gap-2 text-sm text-muted">
                <span className="sr-only">Minute</span>
                <Select
                  aria-label="Minute"
                  value={sentence.minute}
                  onChange={(e) => patch({ minute: Number(e.target.value) })}
                  className="w-24"
                >
                  {(MINUTES.includes(sentence.minute)
                    ? MINUTES
                    : [...MINUTES, sentence.minute].sort((a, b) => a - b)
                  ).map((m) => (
                    <option key={m} value={m}>
                      {String(m).padStart(2, "0")}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            {sentence.cadence === "hourly" ? null : (
              <div className="mt-3 flex flex-wrap gap-2">
                {QUICK_TIMES.map((q) => (
                  <LitButton
                    key={q.label}
                    selected={
                      sentence.hour === q.hour && sentence.minute === q.minute
                    }
                    onClick={() => {
                      patch({ hour: q.hour, minute: q.minute });
                    }}
                    className="rounded-lg px-3 py-2 text-[13px] text-foreground"
                  >
                    {q.label}
                  </LitButton>
                ))}
              </div>
            )}
            <div className="mt-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setOpen("task")}
              >
                Next: say what to do
              </Button>
            </div>
          </div>
        ) : null}

        {open === "task" ? (
          <div
            role="group"
            aria-label="What should the fleet do?"
            className="room-rise"
          >
            <p className="mb-2 text-[13px] text-muted">
              Pick an idea, or write your own.
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {TASK_IDEAS.map((idea) => (
                <LitButton
                  key={idea.title}
                  selected={cleanTask === idea.text}
                  onClick={() => {
                    setTask(idea.text);
                    setIdeaTitle(idea.title);
                    setSaved(null);
                  }}
                  className="rounded-xl px-4 py-3"
                >
                  <span className="block text-sm font-medium text-foreground">
                    {idea.title}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                    {idea.text}
                  </span>
                </LitButton>
              ))}
            </div>
            <div className="mt-3">
              <label
                htmlFor={`${panelId}-task`}
                className="mb-1.5 block text-[13px] text-muted"
              >
                Or describe the task in your own words
              </label>
              <TextArea
                id={`${panelId}-task`}
                autoGrow
                maxHeight={200}
                rows={2}
                maxLength={2000}
                value={task}
                placeholder="Describe the task, for example: summarize today's top three news stories."
                onChange={(e) => {
                  setTask(e.target.value);
                  setIdeaTitle("");
                  setSaved(null);
                }}
              />
            </div>
            {agentName ? (
              <p className="mt-2 text-[13px] text-muted">
                This job asks {agentName} to do it.{" "}
                <button
                  type="button"
                  className="kit-focus rounded text-foreground underline underline-offset-2"
                  onClick={() => setAgentName("")}
                >
                  Let the fleet pick instead
                </button>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-6 grid gap-5 border-t border-hairline pt-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-[13px] text-muted">
              {planned ? "Planned runs" : "The next three runs"}
            </p>
            <p
              className="mt-1 text-[15px] leading-relaxed text-foreground"
              aria-live="polite"
            >
              {upcoming.length
                ? firstBig(upcoming.map((at) => formatWhen(at, refMs, zone)).join(", then "))
                : "No run found. Pick another time."}
            </p>
          </div>
          <div className="max-w-sm">
            <label
              htmlFor={`${panelId}-name`}
              className="mb-1.5 block text-[13px] text-muted"
            >
              Name (optional)
            </label>
            <TextInput
              id={`${panelId}-name`}
              value={name}
              maxLength={120}
              placeholder={
                cleanTask ? ideaTitle || deriveName(cleanTask) : "Morning news"
              }
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="md"
            icon="zap"
            loading={busy}
            disabled={!canSave}
            onClick={() => void submit()}
          >
            {editing ? "Save changes" : "Switch it on"}
          </Button>
          {!cleanTask && !busy ? (
            <span className="text-[13px] text-muted">
              Say what to do first.
            </span>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-hue-red/35 bg-hue-red/10 p-3 text-sm text-danger-soft"
        >
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <details className="group mt-5">
        <summary className="kit-focus flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-lg text-[13px] text-muted hover:text-foreground">
          <Icon name="chevron-right" className="h-4 w-4 group-open:rotate-90" />
          Details
        </summary>
        <div className="mt-2 space-y-2 text-[13px] leading-relaxed text-muted">
          <p>
            The server keeps time in UTC, so your {zoneLabel(zone)} is converted
            for you. Cron text sent to the server:{" "}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-foreground">
              {cron}
            </code>
          </p>
          <p>
            When your clock changes between summer and winter time, the job
            keeps its UTC time, so it can move by an hour on your clock. Open
            the job and save it again to line it up.
          </p>
        </div>
      </details>
    </div>
  );
}
