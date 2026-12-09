// Pure helpers for the Self-Improving Lab page. No React, no fetch: these are
// unit-tested in lab-logic.test.ts.

import type {
  CycleBody,
  LabEvent,
  Playbook,
  RationaleItem,
} from "./types";

// ---------- formatting ----------

/** "0.4 s", "12.4 s", "1 min 36 s". */
export function formatElapsed(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "–";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} min ${seconds} s`;
}

/** "+18.5" / "-4.0" / "0.0". One decimal, always signed except zero. */
export function formatDelta(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  if (rounded === 0) return "0.0";
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
}

export function formatScore(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "not run";
  return (Math.round(n * 10) / 10).toFixed(1);
}

/** Difference of two scores, or null when either was never computed. */
export function scoreDelta(
  after: number | null | undefined,
  before: number | null | undefined,
): number | null {
  if (after == null || before == null) return null;
  return after - before;
}

export function percentUsed(used: number, max: number): number {
  if (!max || max <= 0) return 0;
  return Math.max(0, Math.min(100, (used / max) * 100));
}

// ---------- phases ----------

export const PHASE_STEPS = [
  "Team answers",
  "Evaluator scores",
  "Coach proposes",
  "You decide",
] as const;

/** Which of the four "How it works" steps a backend phase belongs to. */
export function phaseStep(phase: string | null | undefined): number {
  switch (phase) {
    case "baseline":
    case "team":
      return 0;
    case "evaluate":
    case "retest":
      return 1;
    case "coach":
      return 2;
    case "decide":
    case "finished":
      return 3;
    default:
      return -1;
  }
}

export function phaseWords(phase: string | null | undefined): string {
  switch (phase) {
    case "baseline":
      return "Measuring how the current playbook does";
    case "team":
      return "The team is answering customer emails";
    case "evaluate":
      return "The Evaluator is scoring the replies";
    case "coach":
      return "The Coach is rewriting the playbook";
    case "retest":
      return "Re-testing the new playbook on emails the coach never saw";
    case "decide":
      return "Waiting for your decision";
    case "finished":
      return "Finished";
    default:
      return "Getting ready";
  }
}

// ---------- events ----------

/** Merge new events into the old list: de-duplicated by `i`, sorted by `i`. */
export function mergeEvents(existing: LabEvent[], incoming: LabEvent[]): LabEvent[] {
  if (incoming.length === 0) return existing;
  const byIndex = new Map<number, LabEvent>();
  for (const ev of existing) byIndex.set(ev.i, ev);
  for (const ev of incoming) byIndex.set(ev.i, ev);
  return [...byIndex.values()].sort((a, b) => a.i - b.i);
}

/** Merge a fresh poll response into the cycle we already hold. */
export function mergeCycle(prev: CycleBody | null, next: CycleBody): CycleBody {
  const events = mergeEvents(prev && prev.id === next.id ? prev.events : [], next.events ?? []);
  return { ...next, events };
}

// ---------- replay ----------

/** Events that should be visible `clockMs` into a replay at `speed`× speed. */
export function revealedEvents(events: LabEvent[], clockMs: number, speed: number): LabEvent[] {
  const s = speed > 0 ? speed : 1;
  return events.filter((ev) => ev.elapsed_ms / s <= clockMs);
}

/** How long a replay lasts on the wall clock. */
export function replayTotalMs(events: LabEvent[], realDurationMs: number, speed: number): number {
  const s = speed > 0 ? speed : 1;
  const lastEvent = events.reduce((m, ev) => Math.max(m, ev.elapsed_ms), 0);
  return Math.max(lastEvent, realDurationMs || 0) / s;
}

// ---------- generations ----------

const VISIBLE_STATUSES = new Set(["champion", "candidate", "rejected", "retired"]);

/** Generations the timeline shows (archived history stays hidden), by generation number. */
export function visibleGenerations(generations: Playbook[]): Playbook[] {
  return generations
    .filter((g) => VISIBLE_STATUSES.has(g.status))
    .sort((a, b) => a.generation - b.generation);
}

export function findCandidate(generations: Playbook[]): Playbook | null {
  const candidates = generations
    .filter((g) => g.status === "candidate")
    .sort((a, b) => b.generation - a.generation);
  return candidates[0] ?? null;
}

/**
 * The playbook a rollback returns to: the one the champion was made from
 * (its parent), the same rule the server uses. Not simply generation - 1,
 * because rejected and rolled-back playbooks also take a number. Null when
 * there is nothing to go back to (generation 0, or the parent was reset away).
 */
export function rollbackTarget(champion: Playbook | null, generations: Playbook[]): Playbook | null {
  if (!champion || champion.generation === 0 || !champion.parent_id) return null;
  return generations.find((g) => g.id === champion.parent_id) ?? null;
}

// ---------- chart ----------

export type ChartPoint = {
  key: string;
  label: string; // "G0"
  generation: number;
  status: string;
  train: number | null;
  heldout: number | null;
  pending: boolean; // a candidate still being built by a running cycle
};

/**
 * One point per generation. While a cycle runs, its live scores fill in
 * numbers the generation row does not have yet, and a candidate that is not
 * saved yet shows up as a pending point. Nothing is ever invented: a score
 * that was never computed stays null ("not run").
 */
export function buildChartPoints(generations: Playbook[], cycle: CycleBody | null): ChartPoint[] {
  const visible = visibleGenerations(generations);
  const running = !!cycle && cycle.status === "running";
  const points: ChartPoint[] = visible.map((g) => {
    let train = g.train_score;
    let heldout = g.heldout_score;
    if (cycle && running) {
      if (g.id === cycle.champion_id) {
        train = train ?? cycle.scores.champion_train;
        heldout = heldout ?? cycle.scores.champion_heldout;
      }
      if (g.id === cycle.candidate_id) {
        train = train ?? cycle.scores.candidate_train;
        heldout = heldout ?? cycle.scores.candidate_heldout;
      }
    }
    return {
      key: g.id,
      label: `G${g.generation}`,
      generation: g.generation,
      status: g.status,
      train,
      heldout,
      pending: false,
    };
  });

  if (cycle && running) {
    const haveCandidate = !!cycle.candidate_id && visible.some((g) => g.id === cycle.candidate_id);
    if (!haveCandidate) {
      const champion = visible.find((g) => g.status === "champion");
      const nextGeneration = (champion?.generation ?? visible.length - 1) + 1;
      points.push({
        key: `pending-${cycle.id}`,
        label: `G${nextGeneration}`,
        generation: nextGeneration,
        status: "candidate",
        train: cycle.scores.candidate_train,
        heldout: cycle.scores.candidate_heldout,
        pending: true,
      });
    }
  }
  return points;
}

export const CHART_MAX = 100;

/** Height in px of a bar for `value` (0..100) in a plot `plotHeight` tall. */
export function barHeight(value: number, plotHeight: number): number {
  const clamped = Math.max(0, Math.min(CHART_MAX, value));
  return (clamped / CHART_MAX) * plotHeight;
}

/** Y coordinate (from the top) of `value` in a plot that starts at `plotTop`. */
export function valueY(value: number, plotTop: number, plotHeight: number): number {
  return plotTop + plotHeight - barHeight(value, plotHeight);
}

/** The score a candidate has to reach to count as a real gain. */
export function targetScore(championHeldout: number | null | undefined): number | null {
  if (championHeldout == null) return null;
  return Math.min(CHART_MAX, championHeldout + 3);
}

// ---------- playbook diff ----------

export type DiffKind = "same" | "added" | "removed";
export type DiffLine = { kind: DiffKind; text: string };

/** Line diff by longest common subsequence. */
export function diffLines(before: string[], after: string[]): DiffLine[] {
  const n = before.length;
  const m = after.length;
  // lcs[i][j] = length of the LCS of before[i..] and after[j..]
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] =
        before[i] === after[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      out.push({ kind: "same", text: before[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ kind: "removed", text: before[i] });
      i++;
    } else {
      out.push({ kind: "added", text: after[j] });
      j++;
    }
  }
  while (i < n) out.push({ kind: "removed", text: before[i++] });
  while (j < m) out.push({ kind: "added", text: after[j++] });
  return out;
}

export type DiffRow = {
  left: { kind: DiffKind; text: string } | null;
  right: { kind: DiffKind; text: string } | null;
  why: string | null;
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

function findWhy(
  rationale: RationaleItem[] | null | undefined,
  newText?: string,
  oldText?: string,
): string | null {
  if (!rationale || rationale.length === 0) return null;
  const wanted = [newText, oldText].filter((t): t is string => !!t).map(norm);
  for (const item of rationale) {
    if (wanted.includes(norm(item.text)) && item.why) return item.why;
  }
  return null;
}

/**
 * Turn a line diff into side-by-side rows: unchanged lines on both sides, a
 * run of removed lines is paired with the run of added lines next to it (so
 * an edit reads as "old | new"). A changed row gets the coach's `why` when a
 * rationale item has the same text.
 */
export function alignDiff(diff: DiffLine[], rationale?: RationaleItem[] | null): DiffRow[] {
  const rows: DiffRow[] = [];
  let k = 0;
  while (k < diff.length) {
    const line = diff[k];
    if (line.kind === "same") {
      rows.push({
        left: { kind: "same", text: line.text },
        right: { kind: "same", text: line.text },
        why: null,
      });
      k++;
      continue;
    }
    const removed: DiffLine[] = [];
    const added: DiffLine[] = [];
    while (k < diff.length && diff[k].kind !== "same") {
      if (diff[k].kind === "removed") removed.push(diff[k]);
      else added.push(diff[k]);
      k++;
    }
    const count = Math.max(removed.length, added.length);
    for (let r = 0; r < count; r++) {
      const left = removed[r] ? { kind: "removed" as const, text: removed[r].text } : null;
      const right = added[r] ? { kind: "added" as const, text: added[r].text } : null;
      rows.push({ left, right, why: findWhy(rationale, right?.text, left?.text) });
    }
  }
  return rows;
}

export function countChanges(rows: DiffRow[]): number {
  return rows.filter((r) => r.left?.kind === "removed" || r.right?.kind === "added").length;
}

/** Rationale items whose `why` was not shown next to any changed line. */
export function unmatchedRationale(
  groups: DiffRow[][],
  rationale: RationaleItem[] | null | undefined,
): RationaleItem[] {
  if (!rationale) return [];
  const used = new Set<string>();
  for (const group of groups) {
    for (const row of group) {
      if (row.why) used.add(norm(row.why));
    }
  }
  return rationale.filter((item) => item.why && !used.has(norm(item.why)));
}

// ---------- recorded-run label ----------

/** "9 Dec, 23:10" (24-hour, local time). Falls back to the raw text if unparseable. */
export function formatCaptured(iso: string | null | undefined): string {
  if (!iso) return "unknown time";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.getDate();
  const month = d.toLocaleString("en-GB", { month: "short" });
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${day} ${month}, ${hh}:${mm}`;
}

/** The persistent label above a replay. */
export function replayLabel(capturedAt: string, realDurationMs: number, speed: number): string {
  const base = `Recorded run · captured ${formatCaptured(capturedAt)} · the real run took ${formatElapsed(realDurationMs)}`;
  return speed > 1 ? `${base} · replayed at ${speed}×` : base;
}
