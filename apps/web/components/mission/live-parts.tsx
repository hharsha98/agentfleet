"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { HUE_CLASSES, type Hue } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";
import { agentDisplayName } from "@/components/workflow/format";
import { nextPreset } from "@/lib/mission-presets";

import {
  agentCount,
  buildReportMarkdown,
  deliverableMarkdown,
  formatDuration,
  hasReportStatus,
  mergeActivity,
  parseTime,
  PLAIN_FAILURE,
  reportFileName,
  runElapsedMs,
  taskProgress,
  type FeedItem,
  type MissionRun,
  type MissionTask,
} from "./helpers";
import styles from "./mission.module.css";

const HUE_DOT: Record<Hue, string> = {
  blue: "bg-hue-blue",
  violet: "bg-hue-violet",
  cyan: "bg-hue-cyan",
  amber: "bg-hue-amber",
  green: "bg-hue-green",
  red: "bg-hue-red",
};

export function agentHue(slug: string): Hue {
  return AGENT_VISUALS[slug]?.hue ?? hueForSlug(slug);
}

export function taskAgentName(task: Pick<MissionTask, "agent_slug" | "agent_name">): string {
  return task.agent_name || agentDisplayName(task.agent_slug);
}

const BTN_PRIMARY =
  "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const BTN_GHOST =
  "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-md border border-hairline px-3 py-2 text-sm text-foreground transition-colors duration-200 hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40";

// --- results --------------------------------------------------------------

/** A finished task's answer as Markdown, clamped to a few lines until opened. */
export function ResultBlock({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 240 || text.split("\n").length > 5;
  const clamped = long && !open;
  return (
    <div className="mt-2 text-[12px] leading-relaxed text-muted">
      <div className={`relative ${clamped ? "max-h-[5.5rem] overflow-hidden" : ""}`}>
        <MessageMarkdown text={text} />
        {clamped && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-background to-transparent"
          />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="mt-1 inline-flex min-h-10 cursor-pointer items-center text-[11px] font-medium text-accent hover:opacity-80 md:min-h-8"
        >
          {open ? "Show less" : "Show full result"}
        </button>
      )}
    </div>
  );
}

// --- live activity ---------------------------------------------------------

/** The newest activity line on an in-progress card; re-animates when it changes. */
export function LiveLine({ message }: { message: string }) {
  return (
    <p
      key={message}
      className={`mt-1.5 line-clamp-2 text-[11px] leading-snug text-foreground/90 ${styles.lineIn}`}
    >
      {message}
    </p>
  );
}

export function ActivityFeed({ run, startMs }: { run: MissionRun; startMs: number | null }) {
  const items = mergeActivity(run, agentDisplayName);
  // Rows present on first paint just appear; only rows that arrive later
  // slide in, so the animation always means "this just happened".
  const [initial] = useState(() => new Set(items.map((i) => i.key)));
  return (
    <div>
      {items.length === 0 ? (
        <p className="text-xs text-muted">
          No activity yet. Each search, page read and answer shows up here as the agents work.
        </p>
      ) : (
        <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {items.map((item) => (
            <FeedRow
              key={item.key}
              item={item}
              startMs={startMs}
              animate={!initial.has(item.key)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function FeedRow({
  item,
  startMs,
  animate,
}: {
  item: FeedItem;
  startMs: number | null;
  animate: boolean;
}) {
  const hue = agentHue(item.agentSlug);
  const offset = startMs != null ? `+${formatDuration(Math.max(0, item.ms - startMs))}` : "";
  return (
    <li className={`flex items-start gap-2 text-xs leading-snug ${animate ? styles.feedIn : ""}`}>
      <span
        aria-hidden="true"
        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${HUE_DOT[hue]}`}
      />
      <span className="min-w-0 flex-1 break-words">
        <span className={`font-medium ${HUE_CLASSES[hue].icon}`}>{item.agentName}</span>{" "}
        <span className={item.kind === "error" ? "text-red-300" : "text-muted"}>
          {item.message}
        </span>
      </span>
      {offset && (
        <time className="shrink-0 font-mono text-[10px] tabular-nums text-muted">{offset}</time>
      )}
    </li>
  );
}

// --- header, planning, banners -----------------------------------------------

export function MissionHeader({
  run,
  tasks,
  nowMs,
  statusPill,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
  statusPill: ReactNode;
}) {
  const elapsed = runElapsedMs(run, nowMs);
  const { done, total } = taskProgress(tasks);
  const finished =
    run.status === "done" || run.status === "done_with_issues" || run.status === "failed";
  let progress: string;
  if (total === 0) progress = run.status === "planning" ? "Planning the mission…" : "No tasks yet";
  else progress = `${done} of ${total} task${total === 1 ? "" : "s"} done`;
  return (
    <div>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span className="shrink-0">{statusPill}</span>
        <p className="min-w-0 flex-1 basis-56 break-words text-sm font-medium leading-snug">
          {run.goal}
        </p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-xs text-muted">
        <span>
          {finished ? "Took" : "Elapsed"}{" "}
          <span className="tabular-nums text-foreground">{formatDuration(elapsed)}</span>
        </span>
        <span className="tabular-nums">{progress}</span>
      </div>
    </div>
  );
}

export function PlanningView({ run, nowMs }: { run: MissionRun; nowMs: number }) {
  const start = parseTime(run.created_at);
  const events = (run.live ?? []).filter((e) => e.message).slice(-6);
  return (
    <div className="mt-4 rounded-lg border border-hairline bg-white/[0.02] p-4">
      <div className="flex items-center gap-3">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-pulse-soft rounded-full bg-hue-cyan" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-hue-cyan" />
        </span>
        <div>
          <p className="text-sm font-medium">The Orchestrator is splitting your goal into tasks</p>
          <p className="mt-0.5 text-xs text-muted">
            It decides how many steps are needed and which agent suits each one. The board fills in
            as soon as the plan is ready
            {start != null ? ` (${formatDuration(Math.max(0, nowMs - start))} so far)` : ""}.
          </p>
        </div>
      </div>
      <ol aria-live="polite" className="mt-3 space-y-1 border-t border-hairline pt-3">
        {events.length === 0 ? (
          <li className="text-xs text-muted">Waiting for the first update…</li>
        ) : (
          events.map((e, i) => (
            <li
              key={`${e.t}|${i}`}
              className={`flex gap-2 text-xs ${e.kind === "error" ? "text-red-300" : "text-muted"}`}
            >
              <span aria-hidden="true" className="text-hue-cyan">
                ›
              </span>
              <span className="min-w-0 break-words">{e.message}</span>
            </li>
          ))
        )}
      </ol>
    </div>
  );
}

export function NoteBanner({ text }: { text: string }) {
  return (
    <p
      role="status"
      className="mt-3 rounded-md border border-hue-blue/25 bg-hue-blue/5 px-3 py-2 text-xs leading-relaxed text-foreground/90"
    >
      <span className="font-medium text-hue-blue">Note · </span>
      {text}
    </p>
  );
}

export function ApprovalBanner({
  tasks,
  onApprove,
}: {
  tasks: MissionTask[];
  onApprove?: (taskId: string) => void;
}) {
  const waiting = tasks.filter((t) => t.status === "review");
  if (waiting.length === 0) return null;
  return (
    <section
      aria-label="Waiting for your approval"
      className="af-glow-amber mt-4 rounded-lg border border-amber-400/40 bg-amber-400/[0.06] p-4"
    >
      <p className="text-sm font-semibold text-amber-200">The fleet is waiting for you</p>
      <p className="mt-0.5 text-xs text-muted">
        A human approval step: nothing that depends on {waiting.length === 1 ? "it" : "these"} runs
        until you say go.
      </p>
      <ul className="mt-3 space-y-2">
        {waiting.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 basis-48 text-sm leading-snug">
              <span className="font-mono text-[11px] text-muted">Step {t.ordinal} · </span>
              {t.title}
            </span>
            {onApprove ? (
              <button type="button" onClick={() => onApprove(t.id)} className={BTN_PRIMARY}>
                Approve &amp; continue
              </button>
            ) : (
              <span className="font-mono text-[11px] text-muted">Recorded run: view only</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FailedPanel({
  run,
  busy,
  canWatchRecorded,
  onRetry,
  onWatchRecorded,
}: {
  run: MissionRun;
  busy: boolean;
  canWatchRecorded: boolean;
  onRetry: () => void;
  onWatchRecorded: () => void;
}) {
  return (
    <section
      role="alert"
      className="mt-4 rounded-lg border border-red-400/30 bg-red-400/[0.05] p-4"
    >
      <p className="text-sm font-semibold text-red-200">This mission couldn&apos;t finish</p>
      <p className="mt-1 break-words text-sm leading-relaxed text-foreground/90">
        {run.note?.trim() || PLAIN_FAILURE}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onRetry} disabled={busy} className={BTN_PRIMARY}>
          {busy ? "Launching…" : "Try again"}
        </button>
        {canWatchRecorded && (
          <button type="button" onClick={onWatchRecorded} className={BTN_GHOST}>
            Watch a recorded mission
          </button>
        )}
      </div>
    </section>
  );
}

export function RecordedBar({
  label,
  finished,
  onExit,
  onRunLive,
  busy,
}: {
  label: string;
  finished: boolean;
  onExit: () => void;
  onRunLive: () => void;
  busy: boolean;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-hue-violet/30 bg-hue-violet/[0.07] px-3 py-2">
      <p className="min-w-0 flex-1 basis-60 text-xs leading-snug text-foreground/90">
        <span className="font-medium text-hue-violet">{label}</span>
        {finished ? " · replay finished" : ""}
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={onRunLive} disabled={busy} className={BTN_GHOST}>
          Run this goal live
        </button>
        <button type="button" onClick={onExit} className={BTN_GHOST}>
          Exit replay
        </button>
      </div>
    </div>
  );
}

// --- finish ---------------------------------------------------------------

function CheckMark({ tone }: { tone: "green" | "amber" }) {
  const stroke = tone === "green" ? "text-hue-green" : "text-amber-300";
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-7 w-7 shrink-0 ${stroke}`}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" className={styles.checkCircle} />
      <path d="M7.5 12.5l3 3 6-7" className={styles.checkMark} />
    </svg>
  );
}

function topAgentSlug(tasks: MissionTask[]): string {
  const counts = new Map<string, number>();
  for (const t of tasks) {
    if (t.status !== "done" || t.agent_slug === "orchestrator") continue;
    counts.set(t.agent_slug, (counts.get(t.agent_slug) ?? 0) + 1);
  }
  let best = "deep-research";
  let bestN = 0;
  for (const [slug, n] of counts) {
    if (n > bestN) {
      best = slug;
      bestN = n;
    }
  }
  return best;
}

export function FinishCard({
  run,
  tasks,
  nowMs,
  busy,
  onLaunch,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
  busy: boolean;
  onLaunch: (goal: string) => void;
}) {
  const clean = run.status === "done";
  const elapsed = runElapsedMs(run, nowMs);
  const agents = agentCount(tasks);
  const doneTasks = tasks.filter((t) => t.status === "done").length;
  const headline = clean ? "Mission complete" : "Mission finished";
  const parts = [
    elapsed != null ? `${headline} in ${formatDuration(elapsed)}` : headline,
    `${agents} agent${agents === 1 ? "" : "s"}`,
    `${doneTasks} task${doneTasks === 1 ? "" : "s"}`,
  ];
  const slug = topAgentSlug(tasks);
  const example = nextPreset(run.goal);
  return (
    <section
      aria-label="Mission finished"
      className={`mt-4 rounded-lg border p-4 ${
        clean
          ? "border-emerald-400/30 bg-emerald-400/[0.05]"
          : "border-amber-400/30 bg-amber-400/[0.05]"
      }`}
    >
      <div className="flex items-center gap-3">
        <CheckMark tone={clean ? "green" : "amber"} />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{parts.join(" · ")}</p>
          <p className="mt-0.5 text-xs text-muted">
            {clean
              ? "The report is just below. Copy it or download it as Markdown."
              : "Some steps did not finish, so the report below may be incomplete. The board shows which ones."}
          </p>
        </div>
      </div>
      <p className="mt-4 font-mono text-[10px] uppercase tracking-wide text-muted">Try this next</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => onLaunch(example.goal)}
          className="af-hover-nav min-h-12 cursor-pointer rounded-md border border-hairline bg-background/40 p-3 text-left disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="block text-sm font-medium">Launch another example</span>
          <span className="mt-0.5 block text-xs text-muted">“{example.title}”</span>
        </button>
        <Link
          href={`/agents/${slug}`}
          className="af-hover-nav block min-h-12 rounded-md border border-hairline bg-background/40 p-3"
        >
          <span className="block text-sm font-medium">
            Open {agentDisplayName(slug)}&apos;s studio
          </span>
          <span className="mt-0.5 block text-xs text-muted">
            Chat with the agent that did the most work
          </span>
        </Link>
        <Link
          href="/lab"
          className="af-hover-nav block min-h-12 rounded-md border border-hairline bg-background/40 p-3"
        >
          <span className="block text-sm font-medium">Try the Self-Improving Lab</span>
          <span className="mt-0.5 block text-xs text-muted">
            Watch a team of agents coach itself to better answers
          </span>
        </Link>
      </div>
    </section>
  );
}

export function ReportPanel({
  run,
  tasks,
  nowMs,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  if (!hasReportStatus(run.status)) return null;
  const deliverable = deliverableMarkdown(tasks);
  if (!deliverable && run.status === "awaiting_approval") return null;
  const partial = run.status !== "done";

  function markdown() {
    return buildReportMarkdown(run, agentDisplayName, nowMs);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown());
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2200);
  }

  function download() {
    const blob = new Blob([markdown()], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = reportFileName(run.goal);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-label="Mission report"
      className="mt-4 rounded-lg border border-hairline bg-white/[0.02] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Mission report</h3>
          <p className="text-xs text-muted">
            {partial ? "Partial: what the fleet has produced so far." : "The final deliverable."}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={copy} className={BTN_GHOST}>
            {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
          </button>
          <button type="button" onClick={download} className={BTN_GHOST}>
            Download .md
          </button>
        </div>
      </div>
      <div className="mt-3 max-h-[32rem] overflow-y-auto rounded-md border border-hairline bg-background/60 p-3 text-sm leading-relaxed">
        {deliverable ? (
          <MessageMarkdown text={deliverable} />
        ) : (
          <p className="text-xs text-muted">No finished result to show yet.</p>
        )}
      </div>
    </section>
  );
}
