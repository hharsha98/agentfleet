// Browser-free unit tests for the Lab's pure helpers.
// Run: npx tsx --test components/lab/lab-logic.test.ts
import assert from "node:assert/strict";
import test from "node:test";

import {
  alignDiff,
  buildChartPoints,
  diffLines,
  formatDelta,
  formatElapsed,
  mergeEvents,
  pollDelayMs,
  rollbackTarget,
  scoreDelta,
  visibleGenerations,
} from "./lab-logic";
import type { CycleBody, LabEvent, Playbook } from "./types";

const ev = (i: number, elapsed_ms: number): LabEvent => ({
  i,
  elapsed_ms,
  phase: "team",
  agent: "Writer",
  kind: "output",
  message: `event ${i}`,
});

const pb = (over: Partial<Playbook>): Playbook => ({
  id: "x",
  generation: 0,
  parent_id: null,
  rules: [],
  checklist: [],
  status: "champion",
  train_score: null,
  heldout_score: null,
  ...over,
});

const cycle = (over: Partial<CycleBody>): CycleBody => ({
  id: "c1",
  status: "running",
  phase: "team",
  elapsed_ms: 0,
  events: [],
  next_after: 0,
  candidate_id: null,
  champion_id: "g0",
  scores: {
    champion_train: null,
    champion_heldout: null,
    candidate_train: null,
    candidate_heldout: null,
  },
  verdict: null,
  ...over,
});

test("formatElapsed", () => {
  assert.equal(formatElapsed(400), "0.4 s");
  assert.equal(formatElapsed(12_400), "12.4 s");
  assert.equal(formatElapsed(96_000), "1 min 36 s");
  assert.equal(formatElapsed(null), "–");
});

test("scoreDelta is null when a side was never computed", () => {
  assert.equal(scoreDelta(60, null), null);
  assert.equal(scoreDelta(null, 40), null);
  assert.equal(scoreDelta(58.5, 40), 18.5);
});

test("formatDelta", () => {
  assert.equal(formatDelta(18.5), "+18.5");
  assert.equal(formatDelta(-4), "-4");
  assert.equal(formatDelta(33.04), "+33");
  assert.equal(formatDelta(0), "0");
  assert.equal(formatDelta(-0.01), "0");
});

test("mergeEvents de-duplicates and sorts by i", () => {
  const merged = mergeEvents([ev(1, 10), ev(2, 20)], [ev(2, 20), ev(4, 40), ev(3, 30)]);
  assert.deepEqual(
    merged.map((e) => e.i),
    [1, 2, 3, 4],
  );
});

test("diffLines marks added, removed and unchanged lines", () => {
  const diff = diffLines(["a", "b", "c"], ["a", "c", "d"]);
  assert.deepEqual(diff, [
    { kind: "same", text: "a" },
    { kind: "removed", text: "b" },
    { kind: "same", text: "c" },
    { kind: "added", text: "d" },
  ]);
});

test("alignDiff pairs an edit side by side and attaches the coach's why", () => {
  const diff = diffLines(["keep", "old rule"], ["keep", "new rule"]);
  const rows = alignDiff(diff, [
    { change: "edited", text: "New rule", why: "Customers need a clear next step" },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].left?.kind, "removed");
  assert.equal(rows[1].right?.kind, "added");
  assert.equal(rows[1].why, "Customers need a clear next step");
  assert.equal(rows[0].why, null);
});

test("rollbackTarget is the champion's parent, not generation - 1", () => {
  const g0 = pb({ id: "g0", generation: 0, status: "retired" });
  const g1 = pb({ id: "g1", generation: 1, parent_id: "g0", status: "rejected" });
  const g2 = pb({ id: "g2", generation: 2, parent_id: "g0", status: "champion" });
  assert.equal(rollbackTarget(g2, [g0, g1, g2])?.id, "g0");
  assert.equal(rollbackTarget(pb({ id: "g0" }), [pb({ id: "g0" })]), null);
  // the parent was reset away: nothing to roll back to
  assert.equal(rollbackTarget(g2, [g1, g2]), null);
  assert.equal(rollbackTarget(null, [g0]), null);
});

test("visibleGenerations hides archived and sorts", () => {
  const list = visibleGenerations([
    pb({ id: "b", generation: 1, status: "rejected" }),
    pb({ id: "z", generation: 0, status: "archived" }),
    pb({ id: "a", generation: 0, status: "champion" }),
  ]);
  assert.deepEqual(
    list.map((g) => g.id),
    ["a", "b"],
  );
});

test("buildChartPoints keeps never-computed scores as null and adds a pending candidate", () => {
  const g0 = pb({ id: "g0", generation: 0, status: "champion" });
  const running = cycle({
    scores: {
      champion_train: 52,
      champion_heldout: 48,
      candidate_train: null,
      candidate_heldout: null,
    },
  });
  const points = buildChartPoints([g0], running);
  assert.equal(points.length, 2);
  assert.equal(points[0].train, 52);
  assert.equal(points[0].heldout, 48);
  assert.equal(points[1].pending, true);
  assert.equal(points[1].label, "G1");
  assert.equal(points[1].heldout, null);
});

test("buildChartPoints without a running cycle uses stored scores only", () => {
  const g0 = pb({ id: "g0", train_score: 50, heldout_score: null });
  const points = buildChartPoints([g0], null);
  assert.equal(points.length, 1);
  assert.equal(points[0].train, 50);
  assert.equal(points[0].heldout, null);
});

test("pollDelayMs: every second at first, every 15 seconds after about 10 minutes", () => {
  assert.equal(pollDelayMs(0), 1000);
  assert.equal(pollDelayMs(9 * 60_000), 1000);
  assert.equal(pollDelayMs(10 * 60_000), 15_000);
  assert.equal(pollDelayMs(45 * 60_000), 15_000);
});
