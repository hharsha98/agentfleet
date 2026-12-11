import assert from "node:assert/strict";
import { test } from "node:test";

import type { MissionRun } from "./helpers";
import {
  countsSummary,
  filterRuns,
  fleetCounts,
  goalKey,
  groupRuns,
  relativeTime,
  statusGroup,
  summarizeRun,
} from "./history-logic";

function run(id: string, goal: string, status: string, extra: Partial<MissionRun> = {}): MissionRun {
  return { id, goal, status, created_at: "2026-12-10T10:00:00Z", ...extra };
}

test("identical goals collapse into one group with a count", () => {
  const runs = [
    run("1", "[demo] Compare agent frameworks", "done", { sample: true }),
    run("2", "A different goal", "running"),
    run("3", "[demo]  compare agent frameworks ", "failed", { sample: true }),
    run("4", "[demo] Compare agent frameworks", "done", { sample: true }),
  ];
  const groups = groupRuns(runs);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].runs.length, 3);
  assert.equal(groups[0].latest.id, "1");
  assert.deepEqual(groups[0].counts, [
    ["done", 2],
    ["failed", 1],
  ]);
  assert.equal(countsSummary(groups[0].counts), "2 done, 1 failed");
  assert.equal(groups[1].runs.length, 1);
});

test("the latest run of a group is the newest by time, not by position", () => {
  const groups = groupRuns([
    run("old", "same", "done", { created_at: "2026-12-01T10:00:00Z" }),
    run("new", "same", "done", { created_at: "2026-12-09T10:00:00Z" }),
  ]);
  assert.equal(groups[0].latest.id, "new");
});

test("empty goals do not merge with each other", () => {
  assert.equal(groupRuns([run("1", "", "done"), run("2", "", "done")]).length, 2);
  assert.equal(goalKey(undefined), "");
});

test("filters by status group and by search text", () => {
  const runs = [
    run("1", "Map EV charging", "done"),
    run("2", "Design a bot", "awaiting_approval"),
    run("3", "Design a cache", "failed"),
    run("4", "Seeded", "done_with_issues", { sample: true }),
    run("5", "Running now", "planning"),
  ];
  assert.deepEqual(filterRuns(runs, "", "done").map((r) => r.id), ["1", "4"]);
  assert.deepEqual(filterRuns(runs, "", "needs-you").map((r) => r.id), ["2"]);
  assert.deepEqual(filterRuns(runs, "", "active").map((r) => r.id), ["5"]);
  assert.deepEqual(filterRuns(runs, "", "sample").map((r) => r.id), ["4"]);
  assert.deepEqual(filterRuns(runs, "  DESIGN ", "all").map((r) => r.id), ["2", "3"]);
  assert.deepEqual(filterRuns(runs, "design", "failed").map((r) => r.id), ["3"]);
  assert.deepEqual(filterRuns(runs, "awaiting", "all").map((r) => r.id), ["2"]);
  assert.equal(statusGroup("weird"), "other");
});

test("relative time reads naturally and is never negative", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(relativeTime(null, now), "");
  assert.equal(relativeTime(now + 5000, now), "just now");
  assert.equal(relativeTime(now - 10_000, now), "just now");
  assert.equal(relativeTime(now - 5 * 60_000, now), "5 min ago");
  assert.equal(relativeTime(now - 3 * 3_600_000, now), "3 h ago");
  assert.equal(relativeTime(now - 24 * 3_600_000, now), "yesterday");
  assert.equal(relativeTime(now - 5 * 86_400_000, now), "5 days ago");
  assert.equal(relativeTime(now - 75 * 86_400_000, now), "2 months ago");
});

test("headline counts leave samples out", () => {
  const counts = fleetCounts([
    run("1", "a", "done"),
    run("2", "b", "running"),
    run("3", "c", "awaiting_approval"),
    run("4", "d", "failed"),
    run("5", "[demo] e", "done", { sample: true }),
    run("6", "[demo] e", "done", { sample: true }),
  ]);
  assert.deepEqual(counts, { total: 4, active: 1, needsYou: 1, done: 1, failed: 1, samples: 2 });
});

test("summary lists distinct agents and only times finished runs", () => {
  const task = (slug: string, status: string, finished: string | null) =>
    ({
      id: slug + status,
      ordinal: 1,
      title: "t",
      description: "",
      agent_slug: slug,
      depends_on: [],
      needs_approval: false,
      status,
      result: "",
      error: null,
      superseded_by: null,
      tokens_in: 0,
      tokens_out: 0,
      latency_ms: null,
      attempts: 1,
      heal_log: [],
      finished_at: finished,
    }) as unknown as NonNullable<MissionRun["tasks"]>[number];
  const done = summarizeRun(
    run("1", "g", "done", {
      tasks: [
        task("deep-research", "done", "2026-12-10T10:01:00Z"),
        task("deep-research", "done", "2026-12-10T10:02:00Z"),
        task("creative-writer", "done", "2026-12-10T10:02:30Z"),
        task("fact-checker", "superseded", null),
      ],
    }),
  );
  assert.deepEqual(done.agents, ["deep-research", "creative-writer"]);
  assert.equal(done.durationMs, 150_000);
  assert.equal(summarizeRun(run("2", "g", "running")).durationMs, null);
});
