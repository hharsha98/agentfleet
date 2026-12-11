// Pure logic for the mission history list (no React): grouping identical
// goals, search and status filters, relative time and a per-run summary.
// Tested with `npx tsx --test components/mission/history-logic.test.ts`.
import { isTerminalStatus, parseTime, runElapsedMs, type MissionRun } from "./helpers";

export type HistoryFilter = "all" | "active" | "needs-you" | "done" | "failed" | "sample";

export const HISTORY_FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Running" },
  { value: "needs-you", label: "Needs approval" },
  { value: "done", label: "Done" },
  { value: "failed", label: "Failed" },
  { value: "sample", label: "Sample" },
];

/** Which filter chip a run status belongs to. */
export function statusGroup(status: string): Exclude<HistoryFilter, "all" | "sample"> | "other" {
  if (status === "planning" || status === "running") return "active";
  if (status === "awaiting_approval") return "needs-you";
  if (status === "done" || status === "done_with_issues") return "done";
  if (status === "failed") return "failed";
  return "other";
}

/** Lower-case, collapse spaces: two runs with the same key have the same goal. */
export function goalKey(goal: string | null | undefined): string {
  return (goal ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function matchesFilter(run: MissionRun, filter: HistoryFilter): boolean {
  if (filter === "all") return true;
  if (filter === "sample") return !!run.sample;
  return statusGroup(run.status) === filter;
}

export function matchesQuery(run: MissionRun, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    (run.goal ?? "").toLowerCase().includes(q) ||
    (run.status ?? "").replaceAll("_", " ").includes(q)
  );
}

export function filterRuns(runs: MissionRun[], query: string, filter: HistoryFilter): MissionRun[] {
  return runs.filter((r) => matchesFilter(r, filter) && matchesQuery(r, query));
}

export type RunGroup = {
  key: string;
  /** The newest run of the group. */
  latest: MissionRun;
  runs: MissionRun[];
  /** Status counts, in first-seen order: [["done", 7], ["failed", 2]]. */
  counts: [string, number][];
};

/** Collapse runs with the same goal into one group. Order follows the first run seen. */
export function groupRuns(runs: MissionRun[]): RunGroup[] {
  const byKey = new Map<string, RunGroup>();
  const order: RunGroup[] = [];
  for (const run of runs) {
    // An empty goal never merges with another empty goal: key by id instead.
    const k = goalKey(run.goal) || `id:${run.id}`;
    let group = byKey.get(k);
    if (!group) {
      group = { key: k, latest: run, runs: [], counts: [] };
      byKey.set(k, group);
      order.push(group);
    }
    group.runs.push(run);
    const row = group.counts.find(([s]) => s === run.status);
    if (row) row[1] += 1;
    else group.counts.push([run.status, 1]);
    const a = parseTime(run.created_at) ?? 0;
    const b = parseTime(group.latest.created_at) ?? 0;
    if (a > b) group.latest = run;
  }
  return order;
}

/** "3 done, 1 failed" for a group's expander line. */
export function countsSummary(counts: [string, number][]): string {
  return counts.map(([s, n]) => `${n} ${s.replaceAll("_", " ")}`).join(", ");
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". Never negative. */
export function relativeTime(createdMs: number | null, nowMs: number): string {
  if (createdMs == null) return "";
  const s = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (s < 45) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return d === 1 ? "yesterday" : `${d} days ago`;
  const mo = Math.floor(d / 30);
  return mo <= 1 ? "1 month ago" : `${mo} months ago`;
}

/** What is known about a run once its detail has been opened (the list has no tasks). */
export type RunSummary = { durationMs: number | null; agents: string[] };

export function summarizeRun(run: MissionRun): RunSummary {
  const tasks = run.tasks ?? [];
  const agents: string[] = [];
  for (const t of tasks) {
    if (t.status === "superseded" || !t.agent_slug) continue;
    if (!agents.includes(t.agent_slug)) agents.push(t.agent_slug);
  }
  // Only a finished run has a duration worth showing in a list.
  const durationMs = isTerminalStatus(run.status) ? runElapsedMs(run, Date.now()) : null;
  return { durationMs, agents };
}

export type FleetCounts = {
  total: number;
  active: number;
  needsYou: number;
  done: number;
  failed: number;
  samples: number;
};

/** Headline counts. Sample (seeded fake) missions are never counted. */
export function fleetCounts(runs: MissionRun[]): FleetCounts {
  const real = runs.filter((r) => !r.sample);
  const count = (g: string) => real.filter((r) => statusGroup(r.status) === g).length;
  return {
    total: real.length,
    active: count("active"),
    needsYou: count("needs-you"),
    done: count("done"),
    failed: count("failed"),
    samples: runs.length - real.length,
  };
}
