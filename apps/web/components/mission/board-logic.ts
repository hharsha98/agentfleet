// Pure logic for the live board (no React, no DOM): plain words for every
// state, the three lanes, the story, the map layout. Tested in board-logic.test.ts.
import type { StageState } from "@/components/room";
import type { StoryItem, StoryTone } from "@/components/room/story";
import type { Task } from "@/components/workflow/types";

import {
  isTerminalStatus,
  latestActivity,
  parseTime,
  plainTaskFailure,
  runElapsedMs,
  taskElapsedMs,
  type ActivityEvent,
  type MissionRun,
  type MissionTask,
} from "./helpers";

// --- numbers and words ------------------------------------------------------

/** People count from 1. The API's ordinals start at 0. */
export function stepNo(ordinal: number): number {
  return ordinal + 1;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "1 second" for exactly one (also "1.0"), otherwise the plural: "1.4 seconds". */
function unitWord(num: string, one: string): string {
  return Number(num) === 1 ? `1 ${one}` : `${num} ${one}s`;
}

/** "14 seconds", "1 minute 42 seconds", "2 minutes". Under 10 s one decimal. */
export function plainDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "";
  if (ms < 10_000) return unitWord((Math.max(0, ms) / 1000).toFixed(1), "second");
  const total = Math.round(ms / 1000);
  if (total < 60) return plural(total, "second");
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest === 0 ? plural(h, "hour") : `${plural(h, "hour")} ${plural(rest, "minute")}`;
  }
  return s === 0 ? plural(m, "minute") : `${plural(m, "minute")} ${plural(s, "second")}`;
}

/** A clock for the story: "0:17", "1:42". */
export function clockOffset(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** The first `max` characters, cut at a word boundary. */
export function clampAtWord(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, "")}...`;
}

/** The first sentence of a goal, whole (CSS cuts it where the line ends). */
export function goalSentence(goal: string | null | undefined): string {
  const text = (goal ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "Untitled mission";
  return text.split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, "") || text;
}

/** What a step will do, for "X will ...": the first thought of its instruction. The full text is in the step's details. */
export function stepPromise(description: string | null | undefined): string {
  const text = (description ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "do this step";
  let first = goalSentence(text).split(/[:;]\s/)[0];
  for (const [re, word] of TOOL_WORDS) first = first.replace(re, word);
  return clampAtWord(first.charAt(0).toLowerCase() + first.slice(1), 140);
}

/** A short title for a goal: its first sentence, at most 60 characters. */
export function shortGoalTitle(goal: string | null | undefined): string {
  const text = (goal ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "Untitled mission";
  const sentence = text.split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, "");
  return clampAtWord(sentence || text, 60);
}

/**
 * The title a step card shows. Steps from a workflow often carry just the
 * agent's name as title; then the first sentence of the instruction says more.
 * Only the step's own description is used, nothing is made up.
 */
export function stepCardTitle(task: { title: string; description?: string | null; agent_slug: string; agent_name?: string | null }): string {
  const norm = (v: string) => v.toLowerCase().replace(/[\s_-]+/g, " ").trim();
  const title = task.title.trim();
  const names = [agentLabel(task.agent_slug, task.agent_name), task.agent_name ?? "", task.agent_slug].map(norm);
  if (!names.includes(norm(title))) return task.title;
  const text = (task.description ?? "").replace(/\s+/g, " ").trim();
  if (!text) return task.title;
  const first = text.split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, "");
  return clampAtWord(first || text, 80);
}

// --- live lines: never raw data ---------------------------------------------

const TOOL_WORDS: [RegExp, string][] = [
  [/\bsql_query\b/g, "the database"],
  [/\bsearch_documents\b/g, "your documents"],
  [/\bweb_search\b/g, "the web"],
  [/\byoutube_\w+\b/g, "YouTube"],
  [/\bsend_slack\b/g, "Slack"],
  [/\bpush_to_crm\b/g, "the CRM"],
];

function looksLikeData(text: string): boolean {
  const t = text.trimStart();
  return t.startsWith("{") || t.startsWith("[");
}

function titleIn(text: string): string | null {
  const m = /"(?:title|name)"\s*:\s*"([^"]{3,})/.exec(text);
  return m ? clampAtWord(m[1], 56) : null;
}

/**
 * One live line as a plain sentence. Lines that are really data (JSON from a
 * tool, or an answer that starts with { or [) become a short sentence about
 * what came back; tool names become words.
 */
export function plainLine(message: string | null | undefined, tool?: string | null): string {
  let text = (message ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (looksLikeData(text)) {
    let count: number | null = null;
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) count = parsed.length;
      else if (parsed && typeof parsed === "object") count = Object.keys(parsed).length > 0 ? 1 : 0;
    } catch {
      /* cut off in the middle: fall through to the title, if any */
    }
    const what = tool?.startsWith("youtube") ? "videos" : tool === "sql_query" ? "rows" : "results";
    if (count === 0) return `Found no ${what}`;
    if (count != null && count > 1) return `Found ${count} ${what}`;
    const title = titleIn(text);
    if (title) return `Found "${title}"`;
    return `Got ${what} back`;
  }
  for (const [re, word] of TOOL_WORDS) text = text.replace(re, word);
  text = text
    .replace(/\b([a-z]+(?:_[a-z]+)+)\b/g, (w) => w.replace(/_/g, " "))
    .replace(/\s[\u2014\u2013]\s/g, ", ")
    .replace(/(\d+(?:\.\d+)?) s\b/g, (_m, n: string) => unitWord(n, "second"))
    .replace(/(\d+) ms\b/g, (_m, n: string) => unitWord(n, "millisecond"))
    .replace(/…/g, "...")
    .replace(/\.\.\.+$/, "");
  return clampAtWord(text, 120);
}

/** The newest plain line of a task, or null. */
export function taskLiveLine(task: MissionTask): string | null {
  const e = latestActivity(task);
  const line = e ? plainLine(e.message, e.tool) : "";
  return line || null;
}

export function agentLabel(slug: string, name?: string | null): string {
  if (slug === "orchestrator") return "The planner";
  if (name) return name;
  return slug
    .split("-")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

// --- lanes -------------------------------------------------------------------

export type Lane = "next" | "working" | "done";
export const LANES: { key: Lane; label: string; empty: string }[] = [
  { key: "next", label: "Up next", empty: "Nothing waiting" },
  { key: "working", label: "Working now", empty: "Nobody is working right now" },
  { key: "done", label: "Done", empty: "Nothing finished yet" },
];

/** Which lane a task lives in. Failed, skipped and replaced steps stay in Done, with their own badge. */
export function laneOf(status: Task["status"]): Lane {
  if (status === "todo" || status === "review") return "next";
  if (status === "in_progress") return "working";
  return "done";
}

export function tasksByLane(tasks: MissionTask[]): Record<Lane, MissionTask[]> {
  const out: Record<Lane, MissionTask[]> = { next: [], working: [], done: [] };
  for (const t of [...tasks].sort((a, b) => a.ordinal - b.ordinal)) out[laneOf(t.status)].push(t);
  return out;
}

/** Steps that wait for the visitor: parked for approval, or failed. */
export function needsYou(tasks: MissionTask[]): { kind: "approve" | "retry"; task: MissionTask }[] {
  const out: { kind: "approve" | "retry"; task: MissionTask }[] = [];
  for (const t of [...tasks].sort((a, b) => a.ordinal - b.ordinal)) {
    if (t.status === "review") out.push({ kind: "approve", task: t });
    else if (t.status === "failed") out.push({ kind: "retry", task: t });
  }
  return out;
}

/** "Waits for step 1" or "Waits for steps 1 and 2". Empty when nothing is pending. */
export function waitsFor(task: MissionTask, tasks: MissionTask[]): string {
  const done = new Set(tasks.filter((t) => t.status === "done").map((t) => t.ordinal));
  const pending = (task.depends_on ?? []).filter((d) => !done.has(d)).map(stepNo).sort((a, b) => a - b);
  if (pending.length === 0) return "";
  if (pending.length === 1) return `Waits for step ${pending[0]}`;
  return `Waits for steps ${pending.slice(0, -1).join(", ")} and ${pending[pending.length - 1]}`;
}

/** Healed: the first try failed and the agent fixed it by itself. */
export function wasHealed(task: MissionTask): boolean {
  return task.attempts > 1 && task.status === "done";
}

/** The state of one step in words, for its card. */
export function taskStateText(task: MissionTask, tasks: MissionTask[], nowMs: number): string {
  const took = plainDuration(taskElapsedMs(task, nowMs));
  switch (task.status) {
    case "in_progress":
      return taskLiveLine(task) ?? "Getting started";
    case "done":
      return took ? `Took ${took}` : "Finished";
    case "failed":
      return "Could not finish";
    case "review":
      return "Waiting for your OK";
    case "skipped":
      return "Skipped, an earlier step did not finish";
    case "superseded":
      return task.superseded_by != null
        ? `Replaced by step ${stepNo(task.superseded_by)}`
        : "Replaced by a repair plan";
    default:
      return waitsFor(task, tasks) || "Ready to start";
  }
}

/** A small badge for the unusual states, or null. */
export function taskBadge(task: MissionTask): { text: string; tone: "amber" | "red" | "muted" | "green" } | null {
  if (task.status === "review") return { text: "Needs your OK", tone: "amber" };
  if (task.status === "failed") return { text: "Failed", tone: "red" };
  if (task.status === "skipped") return { text: "Skipped", tone: "muted" };
  if (task.status === "superseded") return { text: "Replaced", tone: "muted" };
  if (wasHealed(task)) return { text: "Fixed by itself", tone: "green" };
  return null;
}

export const HEALED_SENTENCE = "The first try failed, the agent fixed it by itself.";

// --- the status line ------------------------------------------------------------

export function stepCounts(tasks: MissionTask[]): { done: number; total: number; working: number } {
  const counted = tasks.filter((t) => t.status !== "superseded" && t.status !== "skipped");
  return {
    done: counted.filter((t) => t.status === "done").length,
    total: counted.length,
    working: counted.filter((t) => t.status === "in_progress").length,
  };
}

const STALE_AFTER_MS = 15 * 60 * 1000;

/** The newest sign that anything happened in a mission: an event, a start, a finish, or its creation. */
export function lastSignOfLife(run: MissionRun, tasks: MissionTask[]): number | null {
  let best = parseTime(run.created_at);
  const see = (iso: string | null | undefined) => {
    const ms = parseTime(iso);
    if (ms != null && (best == null || ms > best)) best = ms;
  };
  (run.live ?? []).forEach((e) => see(e.t));
  for (const t of tasks) {
    see(t.started_at);
    see(t.finished_at);
    (t.live ?? []).forEach((e) => see(e.t));
  }
  return best;
}

/** How long a mission that says "running" has been silent, or null when it is not suspicious. */
export function silentForMs(run: MissionRun, tasks: MissionTask[], nowMs: number): number | null {
  if (run.status !== "planning" && run.status !== "running") return null;
  const last = lastSignOfLife(run, tasks);
  return last != null && nowMs - last > STALE_AFTER_MS ? nowMs - last : null;
}

/** "12 days", "3 hours", "20 minutes". */
export function plainSpan(ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 60) return plural(Math.max(1, m), "minute");
  const h = Math.floor(m / 60);
  if (h < 48) return plural(h, "hour");
  return plural(Math.floor(h / 24), "day");
}

/** The big sentence on top of the board. */
export function statusSentence(run: MissionRun, tasks: MissionTask[], nowMs: number): string {
  const silent = silentForMs(run, tasks, nowMs);
  if (silent != null) return `No sign of life for ${plainSpan(silent)}. It was probably interrupted.`;
  const { done, total, working } = stepCounts(tasks);
  const progress = total > 0 ? `${done} of ${plural(total, "step")} done.` : "";
  const took = plainDuration(runElapsedMs({ ...run, tasks }, nowMs));
  switch (run.status) {
    case "planning":
      return "The planner is working out the steps.";
    case "awaiting_approval":
      return `Waiting for your OK. ${progress}`.trim();
    case "done":
      return took ? `Finished in ${took}.` : "Finished.";
    case "done_with_issues":
      return took ? `Finished in ${took}, with a few problems.` : "Finished, with a few problems.";
    case "failed":
      return "This mission could not finish.";
    default:
      if (tasks.length === 0) return "Getting ready.";
      if (working === 0 && tasks.some((t) => t.status === "failed")) return `A step could not finish. ${progress}`.trim();
      if (working === 0) return `Getting the next step ready. ${progress}`.trim();
      return `${plural(working, "agent")} ${working === 1 ? "is" : "are"} working. ${progress}`.trim();
  }
}

export type DotState = "done" | "working" | "waiting" | "failed" | "idle" | "skipped";

export function dotState(status: Task["status"]): DotState {
  switch (status) {
    case "done":
      return "done";
    case "in_progress":
      return "working";
    case "review":
      return "waiting";
    case "failed":
      return "failed";
    case "skipped":
      return "skipped";
    default:
      return "idle";
  }
}

/** The steps that get a dot: replaced steps are shown by what replaced them. */
export function dotTasks(tasks: MissionTask[]): MissionTask[] {
  return [...tasks].filter((t) => t.status !== "superseded").sort((a, b) => a.ordinal - b.ordinal);
}

/** Who ends up as the "main" agent of a mission: the one that finished the most steps. */
export function topAgentSlug(tasks: MissionTask[]): string {
  const counts = new Map<string, number>();
  for (const t of tasks) {
    if (t.status !== "done" || t.agent_slug === "orchestrator") continue;
    counts.set(t.agent_slug, (counts.get(t.agent_slug) ?? 0) + 1);
  }
  let best = "deep-research";
  let n = 0;
  for (const [slug, c] of counts) {
    if (c > n) {
      best = slug;
      n = c;
    }
  }
  return best;
}

// --- the story --------------------------------------------------------------------

export function plannerSentence(message: string): string {
  const planned = /^Planned (\d+) tasks? for (\d+) agents?/i.exec(message.trim());
  if (planned) {
    return `The planner split the goal into ${plural(Number(planned[1]), "step")} for ${plural(Number(planned[2]), "agent")}.`;
  }
  const line = plainLine(message);
  if (/^planning the mission/i.test(line)) return "The planner started working out the steps.";
  return line.endsWith(".") ? line : `${line}.`;
}

type Dated = { ms: number; item: StoryItem };

/**
 * Everything that happened, oldest first, as plain sentences. Built from the
 * saved times of each step (they survive a server restart), plus the newest
 * live line of every step that is working right now.
 */
export function buildStory(run: MissionRun, tasks: MissionTask[], nowMs: number): StoryItem[] {
  const start = parseTime(run.created_at);
  const at = (ms: number | null) => (ms != null && start != null ? `after ${clockOffset(ms - start)}` : undefined);
  const rows: Dated[] = [];
  const base = start ?? 0;

  rows.push({
    ms: base,
    item: { id: "start", text: "The mission started.", agentSlug: "orchestrator", icon: "rocket", tone: "info", at: at(base) },
  });
  (run.live ?? []).forEach((e: ActivityEvent, i) => {
    const ms = parseTime(e.t);
    if (ms == null || !e.message || /^planning the mission/i.test(e.message.trim())) return;
    rows.push({
      ms,
      item: {
        id: `plan-${i}`,
        text: plannerSentence(e.message),
        agentSlug: "orchestrator",
        icon: "list-checks",
        tone: e.kind === "error" ? "warn" : "info",
        at: at(ms),
      },
    });
  });

  let tail = base;
  for (const t of [...tasks].sort((a, b) => a.ordinal - b.ordinal)) {
    const who = agentLabel(t.agent_slug, t.agent_name);
    const n = stepNo(t.ordinal);
    const s = parseTime(t.started_at);
    const f = parseTime(t.finished_at);
    if (s != null) {
      rows.push({
        ms: s,
        item: { id: `s-${t.id}`, text: `${who} started step ${n}: ${t.title}.`, agentSlug: t.agent_slug, tone: "info", at: at(s) },
      });
    }
    if (t.status === "done" && f != null) {
      const took = plainDuration(taskElapsedMs(t, nowMs));
      rows.push({
        ms: f,
        item: {
          id: `f-${t.id}`,
          text: `${who} finished step ${n}${took ? ` in ${took}` : ""}.`,
          agentSlug: t.agent_slug,
          tone: "done",
          at: at(f),
          detail: wasHealed(t) ? HEALED_SENTENCE : undefined,
        },
      });
    } else if (t.status === "failed") {
      rows.push({
        ms: f ?? s ?? tail,
        item: {
          id: `x-${t.id}`,
          text: `${who} could not finish step ${n}.`,
          agentSlug: t.agent_slug,
          tone: "fail",
          at: at(f),
          detail: plainTaskFailure(t.error),
        },
      });
    } else if (t.status === "review") {
      rows.push({
        ms: Math.max(tail, f ?? 0) + 1,
        item: { id: `r-${t.id}`, text: `Step ${n} is waiting for your OK.`, agentSlug: t.agent_slug, tone: "warn", icon: "lock" },
      });
    } else if (t.status === "in_progress") {
      const line = taskLiveLine(t);
      rows.push({
        ms: Math.max(s ?? 0, nowMs - 1),
        item: {
          id: `l-${t.id}`,
          text: line ? `${who}: ${line}` : `${who} is working on step ${n}.`,
          agentSlug: t.agent_slug,
          tone: "live",
        },
      });
    } else if (t.status === "skipped") {
      rows.push({
        ms: tail,
        item: { id: `k-${t.id}`, text: `Step ${n} was skipped because an earlier step did not finish.`, agentSlug: t.agent_slug, tone: "warn" },
      });
    } else if (t.status === "superseded") {
      rows.push({
        ms: f ?? tail,
        item: {
          id: `p-${t.id}`,
          text:
            t.superseded_by != null
              ? `Step ${n} was replaced by step ${stepNo(t.superseded_by)}.`
              : `Step ${n} was replaced by a repair plan.`,
          agentSlug: "orchestrator",
          tone: "info",
        },
      });
    }
    tail = Math.max(tail, s ?? 0, f ?? 0);
  }

  if (isTerminalStatus(run.status)) {
    const end = tail || nowMs;
    const tone: StoryTone = run.status === "done" ? "done" : run.status === "failed" ? "fail" : "warn";
    rows.push({
      ms: end + 1,
      item: {
        id: "end",
        text: run.status === "done" ? "Every step is finished. The report is ready." : run.status === "failed" ? "The mission stopped." : "The mission finished, with a few problems.",
        icon: run.status === "failed" ? "x" : "check",
        tone,
        at: at(end),
      },
    });
  }
  return rows.sort((a, b) => a.ms - b.ms).map((r) => r.item);
}

// --- the map -------------------------------------------------------------------------

/** Dependency layers, left to right: layer 0 has no dependencies. Steps in a loop land in layer 0. */
export function stepLevels(tasks: MissionTask[]): string[][] {
  const byOrdinal = new Map(tasks.map((t) => [t.ordinal, t]));
  const memo = new Map<number, number>();
  function level(t: MissionTask, seen: Set<number>): number {
    const known = memo.get(t.ordinal);
    if (known != null) return known;
    if (seen.has(t.ordinal)) return 0;
    seen.add(t.ordinal);
    let best = 0;
    for (const d of t.depends_on ?? []) {
      const dep = byOrdinal.get(d);
      if (dep) best = Math.max(best, level(dep, seen) + 1);
    }
    memo.set(t.ordinal, best);
    return best;
  }
  const levels: string[][] = [];
  for (const t of [...tasks].sort((a, b) => a.ordinal - b.ordinal)) {
    const l = level(t, new Set());
    (levels[l] ??= []).push(t.id);
  }
  return levels.filter((l) => l && l.length > 0);
}

export function stageStateOf(status: Task["status"]): StageState {
  switch (status) {
    case "in_progress":
      return "active";
    case "done":
      return "done";
    case "failed":
      return "failed";
    case "review":
      return "waiting";
    case "skipped":
    case "superseded":
      return "dim";
    default:
      return "idle";
  }
}

export function linkStateOf(from: MissionTask, to: MissionTask): "idle" | "active" | "done" {
  if (from.status === "done" && to.status === "in_progress") return "active";
  if (from.status === "done" && to.status === "done") return "done";
  return "idle";
}

// --- reports ------------------------------------------------------------------------------

/** "3 minutes ago"-style words for a time in the past. */
export function agoWords(ms: number | null, nowMs: number): string {
  if (ms == null) return "";
  const s = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (s < 45) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${plural(Math.max(1, m), "minute")} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${plural(h, "hour")} ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

// --- the latest events, one quiet line each ---------------------------------------

const PAST_VERB = /^(found|opened|read|got|started|finished|looked|searched|wrote|checked|asked)\b/i;

export type FeedLine = { key: string; text: string; ms: number };

/** The newest events of the real stream, newest first, as short sentences. */
export function feedLines(run: MissionRun, tasks: MissionTask[], limit = 5): FeedLine[] {
  const rows: FeedLine[] = [];
  for (const t of tasks) {
    const who = agentLabel(t.agent_slug, t.agent_name);
    (t.live ?? []).forEach((e, i) => {
      const ms = parseTime(e.t);
      const line = plainLine(e.message, e.tool);
      if (ms == null || !line) return;
      const done = /^done in (.+)$/i.exec(line);
      const text = done
        ? `${who} finished in ${done[1]}`
        : PAST_VERB.test(line)
          ? `${who} ${line.charAt(0).toLowerCase()}${line.slice(1)}`
          : `${who}: ${line}`;
      rows.push({ key: `${t.id}|${e.t}|${i}`, text, ms });
    });
  }
  rows.sort((a, b) => b.ms - a.ms);
  return rows.slice(0, limit);
}
