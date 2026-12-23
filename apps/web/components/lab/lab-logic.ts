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

/** "+18.5" / "-4" / "0". Always signed except zero, a decimal only when there is one. */
export function formatDelta(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded || 0}`;
}

/** Difference of two scores, or null when either was never computed. */
export function scoreDelta(
  after: number | null | undefined,
  before: number | null | undefined,
): number | null {
  if (after == null || before == null) return null;
  return after - before;
}

// ---------- phases ----------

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

// ---------- recorded-run label ----------


/** How long to wait before asking a running cycle again: slow down after about 10 minutes. */
export function pollDelayMs(watchedMs: number): number {
  return watchedMs >= 10 * 60_000 ? 15_000 : 1000;
}
