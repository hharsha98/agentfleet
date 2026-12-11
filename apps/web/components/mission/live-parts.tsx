"use client";

import Link from "next/link";
import { useState } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Button, CopyButton, DownloadButton, StatusPill } from "@/components/kit";
import { HUE_CLASSES, Icon, type Hue } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";
import { agentDisplayName } from "@/components/workflow/format";
import { nextPreset } from "@/lib/mission-presets";

import {
  agentCount,
  buildReportMarkdown,
  deliverableMarkdown,
  formatCost,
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
import { RunStatusPill } from "./status-pills";

export function agentHue(slug: string): Hue {
  return AGENT_VISUALS[slug]?.hue ?? hueForSlug(slug);
}

export function taskAgentName(task: Pick<MissionTask, "agent_slug" | "agent_name">): string {
  return task.agent_name || agentDisplayName(task.agent_slug);
}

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
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface-1 to-transparent"
          />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="kit-t kit-focus mt-1 inline-flex min-h-10 cursor-pointer items-center rounded-md text-xs font-medium text-[var(--accent-soft)] hover:text-foreground md:min-h-8"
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
      className={`line-clamp-2 text-xs leading-snug text-foreground/90 ${styles.lineIn}`}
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
      <span className="min-w-0 flex-1 break-words">
        <span className={`font-medium ${HUE_CLASSES[hue].icon}`}>{item.agentName}</span>{" "}
        <span className={item.kind === "error" ? "text-danger-soft" : "text-muted"}>
          {item.message}
        </span>
      </span>
      {offset && <time className="shrink-0 text-[11px] tabular-nums text-muted">{offset}</time>}
    </li>
  );
}

// --- header, planning, banners -----------------------------------------------

export function SampleBanner() {
  return (
    <p
      role="note"
      className="flex items-center gap-2 rounded-lg border border-hue-amber/35 bg-hue-amber/[0.08] px-3 py-2 text-sm text-warn-soft"
    >
      <Icon name="flask" className="h-4 w-4 shrink-0" />
      Sample data from the demo seed, not a real run
    </p>
  );
}

// One segment per task, coloured by its real status. It is a count of what
// has happened, not an animation: nothing moves until a task changes state.
const SEGMENT: Record<string, string> = {
  done: "bg-hue-green",
  in_progress: "bg-accent",
  review: "bg-hue-amber",
  failed: "bg-hue-red",
  skipped: "bg-white/25",
  todo: "bg-white/10",
};

function TaskStrip({ tasks }: { tasks: MissionTask[] }) {
  const shown = tasks.filter((t) => t.status !== "superseded");
  if (shown.length === 0) return null;
  return (
    <ol aria-label="One bar per task" className="mt-4 flex gap-1">
      {shown.map((t) => (
        <li
          key={t.id}
          title={`Step ${t.ordinal}: ${t.title}`}
          className={`kit-t h-1.5 min-w-1 flex-1 rounded-full ${SEGMENT[t.status] ?? "bg-white/10"}`}
        >
          <span className="sr-only">
            Step {t.ordinal}, {t.status.replaceAll("_", " ")}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The hero of the page: what mission this is, its status, the real elapsed
 * time (it ticks while the mission is open and stops at the last finished
 * task), and how many tasks are done.
 */
export function MissionHeader({
  run,
  tasks,
  nowMs,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
}) {
  const elapsed = runElapsedMs(run, nowMs);
  const { done, total } = taskProgress(tasks);
  const finished =
    run.status === "done" || run.status === "done_with_issues" || run.status === "failed";
  const anyRan = tasks.some((t) => t.status !== "todo");
  const tokens = tasks.reduce((s, t) => s + (t.tokens_in ?? 0) + (t.tokens_out ?? 0), 0);
  const cost = formatCost(tasks.reduce((s, t) => s + (t.cost_usd ?? 0), 0));
  return (
    <div className="rounded-xl border border-hairline bg-surface-1 p-4 shadow-[var(--e1)] sm:p-5">
      {run.sample ? <SampleBanner /> : null}
      <div className={`flex flex-wrap items-center gap-2 ${run.sample ? "mt-3" : ""}`}>
        <RunStatusPill status={run.status} withTerm />
        {run.sample ? <StatusPill status="sample" /> : null}
      </div>
      <h2 className="mt-3 break-words text-base font-semibold leading-snug sm:text-lg">
        {run.goal}
      </h2>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted">{finished ? "Took" : "Elapsed"}</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums tracking-tight">
            {elapsed != null ? (
              formatDuration(elapsed)
            ) : (
              <span className="text-base text-muted">Not known</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Tasks</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums tracking-tight">
            {total === 0 ? (
              <span className="text-base text-muted">
                {run.status === "planning" ? "Planning…" : "None yet"}
              </span>
            ) : (
              <>
                {done}
                <span className="text-base font-normal text-muted"> of {total} done</span>
              </>
            )}
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-xs text-muted">Tokens spent</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums tracking-tight">
            {anyRan ? (
              <>
                {tokens.toLocaleString()}
                {cost ? <span className="ml-2 text-base font-normal text-muted">{cost}</span> : null}
              </>
            ) : (
              <span className="text-base text-muted">Not run yet</span>
            )}
          </dd>
        </div>
      </dl>

      <TaskStrip tasks={tasks} />
    </div>
  );
}

export function PlanningView({ run, nowMs }: { run: MissionRun; nowMs: number }) {
  const start = parseTime(run.created_at);
  const events = (run.live ?? []).filter((e) => e.message).slice(-6);
  return (
    <div className="mt-4 rounded-xl border border-hairline bg-surface-1 p-4">
      <div className="flex items-start gap-3">
        <span className="relative mt-1.5 flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="kit-pulse inline-flex h-2.5 w-2.5 rounded-full bg-hue-cyan" />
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
              className={`flex gap-2 text-xs ${e.kind === "error" ? "text-danger-soft" : "text-muted"}`}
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
      className="mt-3 rounded-lg border border-hue-blue/25 bg-hue-blue/5 px-3 py-2 text-xs leading-relaxed text-foreground/90"
    >
      <span className="font-medium text-hue-blue">Note: </span>
      {text}
    </p>
  );
}

export function ApprovalBanner({
  tasks,
  onApprove,
}: {
  tasks: MissionTask[];
  /** Left out while a recording is replayed: the banner is then view only. */
  onApprove?: (taskId: string) => void;
}) {
  const waiting = tasks.filter((t) => t.status === "review");
  if (waiting.length === 0) return null;
  return (
    <section
      aria-label="Waiting for your approval"
      className="mt-4 rounded-xl border border-hue-amber/40 bg-hue-amber/[0.06] p-4"
    >
      <p className="text-sm font-semibold text-warn-soft">The fleet is waiting for you</p>
      <p className="mt-0.5 text-xs text-muted">
        A human approval step: nothing that depends on {waiting.length === 1 ? "it" : "these"} runs
        until you say go.
      </p>
      <ul className="mt-3 space-y-2">
        {waiting.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 basis-48 text-sm leading-snug">
              <span className="mr-2 text-xs tabular-nums text-muted">Step {t.ordinal}</span>
              {t.title}
            </span>
            {onApprove ? (
              <Button size="sm" icon="check" onClick={() => onApprove(t.id)}>
                Approve &amp; continue
              </Button>
            ) : (
              <span className="text-xs text-muted">Recorded run: view only</span>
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
  canRetry = true,
  onRetry,
  onWatchRecorded,
}: {
  run: MissionRun;
  busy: boolean;
  canWatchRecorded: boolean;
  /** False for sample missions: their goal is a demo label, not something to launch. */
  canRetry?: boolean;
  onRetry: () => void;
  onWatchRecorded: () => void;
}) {
  return (
    <section role="alert" className="mt-4 rounded-xl border border-hue-red/35 bg-hue-red/[0.06] p-4">
      <p className="text-sm font-semibold text-danger-soft">This mission couldn&apos;t finish</p>
      <p className="mt-1 break-words text-sm leading-relaxed text-foreground/90">
        {run.note?.trim() || PLAIN_FAILURE}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canRetry && (
          <Button icon="refresh" loading={busy} disabled={busy} onClick={onRetry}>
            Try again
          </Button>
        )}
        {canWatchRecorded && (
          <Button variant="secondary" icon="history" onClick={onWatchRecorded}>
            Watch a recorded mission
          </Button>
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
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hue-violet/30 bg-hue-violet/[0.07] px-3 py-2.5">
      <p className="min-w-0 flex-1 basis-60 text-xs leading-snug text-foreground/90">
        <StatusPill status="recorded" className="mr-2" />
        <span>{label}</span>
        {finished ? ". Replay finished" : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={busy} disabled={busy} onClick={onRunLive}>
          Run this goal live
        </Button>
        <Button variant="ghost" size="sm" onClick={onExit}>
          Exit replay
        </Button>
      </div>
    </div>
  );
}

// --- finish ---------------------------------------------------------------

function CheckMark({ tone }: { tone: "green" | "amber" }) {
  const stroke = tone === "green" ? "text-hue-green" : "text-hue-amber";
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

const NEXT_CARD =
  "kit-t kit-focus kit-press kit-lift block min-h-12 w-full rounded-lg border border-hairline bg-surface-0 p-3 text-left hover:border-white/20";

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
      className={`mt-4 rounded-xl border p-4 ${
        clean ? "border-hue-green/30 bg-hue-green/[0.05]" : "border-hue-amber/30 bg-hue-amber/[0.05]"
      }`}
    >
      <div className="flex items-center gap-3">
        <CheckMark tone={clean ? "green" : "amber"} />
        <div className="min-w-0">
          <p className="text-sm font-semibold tabular-nums">{parts.join(", ")}</p>
          <p className="mt-0.5 text-xs text-muted">
            {clean
              ? "The report is just below. Copy it or download it as Markdown."
              : "Some steps did not finish, so the report below may be incomplete. The board shows which ones."}
          </p>
        </div>
      </div>
      <p className="mt-4 text-xs font-medium text-muted">Try this next</p>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => onLaunch(example.goal)}
          className={`${NEXT_CARD} disabled:cursor-not-allowed disabled:opacity-45`}
        >
          <span className="block text-sm font-medium">Launch another example</span>
          <span className="mt-0.5 block text-xs text-muted">“{example.title}”</span>
        </button>
        <Link href={`/agents/${slug}`} className={NEXT_CARD}>
          <span className="block text-sm font-medium">
            Open {agentDisplayName(slug)}&apos;s studio
          </span>
          <span className="mt-0.5 block text-xs text-muted">
            Chat with the agent that did the most work
          </span>
        </Link>
        <Link href="/lab" className={NEXT_CARD}>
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
  if (!hasReportStatus(run.status)) return null;
  const deliverable = deliverableMarkdown(tasks);
  if (!deliverable && run.status === "awaiting_approval") return null;
  const partial = run.status !== "done";
  const markdown = buildReportMarkdown(run, agentDisplayName, nowMs);

  return (
    <section
      aria-label="Mission report"
      className="mt-4 rounded-xl border border-hairline bg-surface-1 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Mission report</h3>
          <p className="text-xs text-muted">
            {partial ? "Partial: what the fleet has produced so far." : "The final deliverable."}
          </p>
        </div>
        <div className="flex gap-2">
          <CopyButton text={markdown} />
          <DownloadButton
            text={markdown}
            filename={reportFileName(run.goal)}
            mime="text/markdown"
            label="Download .md"
          />
        </div>
      </div>
      <div className="mt-3 max-h-[32rem] overflow-y-auto rounded-lg border border-hairline bg-surface-0 p-4 text-sm leading-relaxed">
        {deliverable ? (
          <MessageMarkdown text={deliverable} />
        ) : (
          <p className="text-xs text-muted">No finished result to show yet.</p>
        )}
      </div>
    </section>
  );
}
