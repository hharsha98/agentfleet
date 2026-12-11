// Browser-free unit tests for the Lab's pure helpers.
// Run: npx tsx --test components/lab/lab-logic.test.ts
import assert from "node:assert/strict";
import test from "node:test";

import {
  alignDiff,
  barHeight,
  buildChartPoints,
  diffLines,
  formatDelta,
  formatElapsed,
  formatScore,
  mergeEvents,
  percentUsed,
  phaseStep,
  replayLabel,
  replayTotalMs,
  revealedEvents,
  rollbackTarget,
  scoreDelta,
  targetScore,
  valueY,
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

test("formatDelta and formatScore", () => {
  assert.equal(formatDelta(18.5), "+18.5");
  assert.equal(formatDelta(-4), "-4.0");
  assert.equal(formatDelta(0), "0.0");
  assert.equal(formatScore(null), "not run");
  assert.equal(formatScore(0), "0.0");
});

test("scoreDelta is null when a side was never computed", () => {
  assert.equal(scoreDelta(60, null), null);
  assert.equal(scoreDelta(null, 40), null);
  assert.equal(scoreDelta(58.5, 40), 18.5);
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

test("barHeight clamps and valueY flips the axis", () => {
  assert.equal(barHeight(50, 100), 50);
  assert.equal(barHeight(150, 100), 100);
  assert.equal(barHeight(-5, 100), 0);
  assert.equal(valueY(100, 10, 100), 10);
  assert.equal(valueY(0, 10, 100), 110);
});

test("targetScore is champion held-out plus 3, or null", () => {
  assert.equal(targetScore(48), 51);
  assert.equal(targetScore(null), null);
  assert.equal(targetScore(99), 100);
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

test("percentUsed handles zero limits", () => {
  assert.equal(percentUsed(30, 60), 50);
  assert.equal(percentUsed(5, 0), 0);
  assert.equal(percentUsed(90, 60), 100);
});

test("phaseStep maps backend phases to the four steps", () => {
  assert.equal(phaseStep("team"), 0);
  assert.equal(phaseStep("evaluate"), 1);
  assert.equal(phaseStep("retest"), 1);
  assert.equal(phaseStep("coach"), 2);
  assert.equal(phaseStep("decide"), 3);
  assert.equal(phaseStep(undefined), -1);
});

test("replay reveals events by scaled elapsed time", () => {
  const events = [ev(1, 0), ev(2, 3000), ev(3, 9000)];
  assert.equal(revealedEvents(events, 1000, 3).length, 2); // 3000/3 = 1000
  assert.equal(revealedEvents(events, 999, 3).length, 1);
  assert.equal(revealedEvents(events, 3000, 3).length, 3);
  assert.equal(revealedEvents(events, 5000, 1).length, 2);
  assert.equal(replayTotalMs(events, 12_000, 3), 4000);
  assert.equal(replayTotalMs(events, 0, 1), 9000);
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

test("replayLabel names the capture time, the real duration and the speed", () => {
  const label = replayLabel("2026-12-09T23:10:00", 96_000, 3);
  assert.match(label, /^Recorded run, captured 9 Dec, 23:10\. The real run took 1 min 36 s\. Replayed at 3×\.$/);
  assert.doesNotMatch(replayLabel("2026-12-09T23:10:00", 96_000, 1), /replayed/);
});
