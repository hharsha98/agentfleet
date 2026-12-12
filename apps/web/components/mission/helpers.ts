// Pure helpers for the Missions page (no React, no DOM) so they can be unit
// tested with node:test. Every new API field (Contract 2) may be missing on
// older responses, so everything here treats them as optional.
import type { Task } from "@/components/workflow/types";
import { formatLocalTime } from "@/lib/format-time";

export type ActivityEvent = {
  t: string;
  kind: string;
  tool?: string | null;
  message: string;
};

export type MissionTask = Task & {
  started_at?: string | null;
  finished_at?: string | null;
  cost_usd?: number | null;
  agent_name?: string | null;
  live?: ActivityEvent[] | null;
};

export type MissionRun = {
  id: string;
  goal: string;
  status: string;
  created_at: string;
  tasks?: MissionTask[];
  note?: string | null;
  live?: ActivityEvent[] | null;
  /** True for the seeded fake missions (goal starts with "[demo]"). */
  sample?: boolean;
  workflow_id?: string | null;
};

export type RecordedIndexEntry = {
  key: string;
  goal: string;
  real_duration_ms?: number | null;
  captured_at?: string | null;
};

export type RecordedFrame = { t_ms: number; run: MissionRun };

export type RecordedMission = {
  goal: string;
  captured_at?: string | null;
  real_duration_ms?: number | null;
  frames: RecordedFrame[];
};

export const TERMINAL_STATUSES = ["done", "done_with_issues", "failed"] as const;

export function isTerminalStatus(status: string): boolean {
  return (TERMINAL_STATUSES as readonly string[]).includes(status);
}

/** Statuses where there is something worth reading in a report. */
export function hasReportStatus(status: string): boolean {
  return status === "done" || status === "done_with_issues" || status === "awaiting_approval";
}

/** How long to wait before the next poll; null = stop polling. */
export function pollDelayFor(status: string): number | null {
  if (isTerminalStatus(status)) return null;
  if (status === "awaiting_approval") return 5000;
  if (status === "planning" || status === "running") return 2000;
  return 3000;
}

/** Parse an API timestamp. Naive ISO strings (no Z / offset) are read as UTC. */
export function parseTime(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const hasZone = /(Z|[+-]\d\d:?\d\d)$/i.test(iso);
  const ms = Date.parse(hasZone || !iso.includes("T") ? iso : `${iso}Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds} s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes === 0 ? `${hours} h` : `${hours} h ${restMinutes} min`;
}

export function formatCost(usd: number | null | undefined): string | null {
  if (usd == null || !Number.isFinite(usd)) return null;
  if (usd > 0 && usd < 0.01) return "<$0.01";
  return `$${usd.toFixed(2)}`;
}

export function lastFinishedMs(run: MissionRun): number | null {
  let best: number | null = null;
  for (const t of run.tasks ?? []) {
    const f = parseTime(t.finished_at);
    if (f != null && (best == null || f > best)) best = f;
  }
  return best;
}

function lastEventMs(run: MissionRun): number | null {
  let best: number | null = null;
  for (const e of run.live ?? []) {
    const f = parseTime(e.t);
    if (f != null && (best == null || f > best)) best = f;
  }
  return best;
}

/**
 * Real elapsed time of a mission: created_at -> the last task's finished_at
 * (or now while it is still open). null when it cannot be known honestly.
 */
export function runElapsedMs(run: MissionRun, nowMs: number): number | null {
  const start = parseTime(run.created_at);
  if (start == null) return null;
  let end: number | null;
  if (isTerminalStatus(run.status)) {
    end = lastFinishedMs(run) ?? lastEventMs(run);
  } else {
    end = nowMs;
  }
  if (end == null) return null;
  return Math.max(0, end - start);
}

/** started_at -> finished_at, or -> now for a task that is running. */
export function taskElapsedMs(task: MissionTask, nowMs: number): number | null {
  const start = parseTime(task.started_at);
  if (start == null) return null;
  const finish = parseTime(task.finished_at);
  if (finish != null) return Math.max(0, finish - start);
  if (task.status === "in_progress") return Math.max(0, nowMs - start);
  return null;
}

/** "2 of 4 tasks done". Superseded tasks were replaced, so they do not count. */
export function taskProgress(tasks: MissionTask[]): { done: number; total: number } {
  const counted = tasks.filter((t) => t.status !== "superseded");
  return { done: counted.filter((t) => t.status === "done").length, total: counted.length };
}

export function latestActivity(task: MissionTask): ActivityEvent | null {
  const live = task.live ?? [];
  for (let i = live.length - 1; i >= 0; i--) {
    if (live[i]?.message) return live[i];
  }
  return null;
}

export type FeedItem = {
  key: string;
  ms: number;
  message: string;
  kind: string;
  agentSlug: string;
  agentName: string;
};

/** All run-level and task-level events merged, newest first. */
export function mergeActivity(
  run: MissionRun,
  agentName: (slug: string) => string,
  limit = 60,
): FeedItem[] {
  const items: FeedItem[] = [];
  (run.live ?? []).forEach((e, i) => {
    const ms = parseTime(e.t);
    if (ms == null || !e.message) return;
    items.push({
      key: `run|${e.t}|${i}|${e.message}`,
      ms,
      message: e.message,
      kind: e.kind,
      agentSlug: "orchestrator",
      agentName: "Orchestrator",
    });
  });
  for (const task of run.tasks ?? []) {
    (task.live ?? []).forEach((e, i) => {
      const ms = parseTime(e.t);
      if (ms == null || !e.message) return;
      items.push({
        key: `${task.id}|${e.t}|${i}|${e.message}`,
        ms,
        message: e.message,
        kind: e.kind,
        agentSlug: task.agent_slug,
        agentName: task.agent_name || agentName(task.agent_slug),
      });
    });
  }
  items.sort((a, b) => b.ms - a.ms);
  return items.slice(0, limit);
}

/**
 * The deliverable: finished tasks nothing else depends on. Falls back to the
 * last finished task when every finished task has a (non-finished) dependent.
 */
export function finalDeliverables(tasks: MissionTask[]): MissionTask[] {
  const live = tasks.filter((t) => t.status !== "superseded");
  const finished = live.filter((t) => t.status === "done" && t.result?.trim());
  const depended = new Set<number>();
  for (const t of live) for (const d of t.depends_on ?? []) depended.add(d);
  const leaves = finished.filter((t) => !depended.has(t.ordinal));
  if (leaves.length > 0) return [...leaves].sort((a, b) => a.ordinal - b.ordinal);
  if (finished.length === 0) return [];
  return [[...finished].sort((a, b) => a.ordinal - b.ordinal).at(-1) as MissionTask];
}

/**
 * Agents whose job is to check someone else's work, not to produce it, and
 * the heading their check gets in the report. (The planner sometimes ends a
 * writing mission with a Code Reviewer or Meeting Summarizer "review and
 * finalize" step; its output is a review or summary, not the deliverable.)
 */
const CHECK_HEADINGS = new Map([
  ["fact-checker", "Fact check"],
  ["code-reviewer", "Review"],
  ["meeting-summarizer", "Summary"],
]);

/**
 * The report body. When a final step only checks earlier work (a fact
 * check, a review), the checked work is the deliverable and the check
 * follows it: the visitor asked for the recommendation, not for a review
 * of it.
 */
export function deliverableMarkdown(tasks: MissionTask[]): string {
  const finals = finalDeliverables(tasks);
  const byOrdinal = new Map(tasks.map((t) => [t.ordinal, t]));
  const work: MissionTask[] = [];
  const checks: MissionTask[] = [];
  for (const f of finals) {
    const checked = CHECK_HEADINGS.has(f.agent_slug)
      ? (f.depends_on ?? [])
          .map((o) => byOrdinal.get(o))
          .filter((t): t is MissionTask => !!t && t.status === "done" && !!t.result?.trim())
      : [];
    if (checked.length === 0) {
      work.push(f);
      continue;
    }
    for (const c of checked) if (!work.includes(c)) work.push(c);
    checks.push(f);
  }
  if (checks.length === 0) {
    if (work.length === 1) return work[0].result.trim();
    return work.map((t) => `### ${t.title}\n\n${t.result.trim()}`).join("\n\n");
  }
  const body =
    work.length === 1
      ? work[0].result.trim()
      : work.map((t) => `### ${t.title}\n\n${t.result.trim()}`).join("\n\n");
  const checkText = checks.map((c) => c.result.trim()).join("\n\n");
  const headings = [...new Set(checks.map((c) => CHECK_HEADINGS.get(c.agent_slug)))];
  const heading = headings.length === 1 ? headings[0] : "Review";
  return `${body}\n\n---\n\n### ${heading}\n\n${checkText}`;
}

export function formatReportDate(ms: number | null): string {
  if (ms == null) return "";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]}, ${hh}:${mm}`;
}

export function buildReportMarkdown(
  run: MissionRun,
  agentName: (slug: string) => string,
  nowMs: number,
): string {
  const tasks = [...(run.tasks ?? [])].sort((a, b) => a.ordinal - b.ordinal);
  const when = formatReportDate(parseTime(run.created_at) ?? nowMs);
  const lines: string[] = [
    "# Mission report",
    "",
    `**Goal:** ${run.goal}`,
    `**Date:** ${when} UTC`,
    `**Status:** ${run.status.replaceAll("_", " ")}`,
    "",
  ];
  const deliverable = deliverableMarkdown(tasks);
  if (deliverable) lines.push("## Final deliverable", "", deliverable, "");
  lines.push("## Tasks", "");
  for (const t of tasks) {
    lines.push(
      `### ${t.ordinal}. ${t.title} (${t.agent_name || agentName(t.agent_slug)}, ${t.status.replaceAll("_", " ")})`,
      "",
      t.result?.trim() || (t.error ? `Error: ${t.error}` : "_No result._"),
      "",
    );
  }
  return lines.join("\n").trimEnd() + "\n";
}

export function reportFileName(goal: string): string {
  const slug = goal
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return `mission-${slug || "report"}.md`;
}

export function launchErrorMessage(status: number | null): string {
  if (status === 429 || status === 503) {
    return "The free AI models are busy right now. Try again in a minute.";
  }
  if (status === 401 || status === 403) {
    return "Your session has expired. Reload the page and try again.";
  }
  if (status === 422) {
    return "That goal didn't look right. Check it is not empty or longer than 2000 characters.";
  }
  if (status == null) {
    return "Couldn't reach the Fleet server. Check your connection and try again.";
  }
  return `The mission couldn't be started (error ${status}). Please try again.`;
}

/**
 * A failed step's error in plain words. The raw text stays available in a
 * "Technical detail" disclosure on the card; this is the sentence on top.
 */
export function plainTaskFailure(error: string | null | undefined): string {
  const text = (error ?? "").trim();
  if (!text) return "The agent stopped without saying why.";
  if (/\b(429|503)\b|rate.?limit|too many requests|overloaded|busy|quota/i.test(text)) {
    return "The free AI models were busy. Try again in a minute.";
  }
  if (/time.?out|timed out|deadline/i.test(text)) {
    return "This step took too long and was stopped.";
  }
  if (/network|connection|unreachable|dns/i.test(text)) {
    return "The agent could not reach a service it needed.";
  }
  return text.length > 220 ? `${text.slice(0, 217)}...` : text;
}

export const PLAIN_FAILURE =
  "The mission stopped before it could finish. This usually means the free AI models were busy.";

export function agentCount(tasks: MissionTask[]): number {
  return new Set(tasks.filter((t) => t.status === "done").map((t) => t.agent_slug)).size;
}

// --- recorded missions ------------------------------------------------------

/** Index of the last frame whose t_ms has been reached (0 before the second frame). */
export function frameIndexAt(frames: { t_ms: number }[], elapsedMs: number): number {
  let idx = 0;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].t_ms <= elapsedMs) idx = i;
    else break;
  }
  return idx;
}

export function isReplayFinished(frames: { t_ms: number }[], elapsedMs: number): boolean {
  if (frames.length === 0) return true;
  return elapsedMs >= frames[frames.length - 1].t_ms;
}

export function recordedLabel(opts: {
  captured_at?: string | null;
  real_duration_ms?: number | null;
  speed: number;
  /** Tests only: pin the zone. In the app the viewer's own zone is used. */
  timeZone?: string;
}): string {
  // The viewer's local time with the zone abbreviation (e.g. "9 Dec, 22:24 CET").
  const captured = formatLocalTime(opts.captured_at, opts.timeZone);
  const sentences = [captured ? `Recorded run, captured ${captured}` : "Recorded run"];
  if (opts.real_duration_ms != null) {
    sentences.push(`The real run took ${formatDuration(opts.real_duration_ms)}`);
  }
  if (opts.speed !== 1) sentences.push(`Replayed at ${opts.speed}×`);
  return `${sentences.join(". ")}.`;
}

/** Accept only a well-formed recording; anything else means "hide the option". */
export function parseRecordedMission(raw: unknown): RecordedMission | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<RecordedMission>;
  if (!Array.isArray(r.frames) || r.frames.length === 0) return null;
  const ok = r.frames.every(
    (f) => f && typeof f.t_ms === "number" && f.run && typeof f.run === "object",
  );
  if (!ok) return null;
  const frames = [...r.frames].sort((a, b) => a.t_ms - b.t_ms);
  return {
    goal: typeof r.goal === "string" ? r.goal : (frames[0].run.goal ?? ""),
    captured_at: r.captured_at ?? null,
    real_duration_ms: r.real_duration_ms ?? null,
    frames,
  };
}

export function parseRecordedIndex(raw: unknown): RecordedIndexEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is RecordedIndexEntry =>
      !!e && typeof e === "object" && typeof e.key === "string" && typeof e.goal === "string",
  );
}
