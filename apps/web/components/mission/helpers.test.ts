import assert from "node:assert/strict";
import test from "node:test";

import {
  buildReportMarkdown,
  deliverableMarkdown,
  finalDeliverables,
  formatDuration,
  frameIndexAt,
  isReplayFinished,
  launchErrorMessage,
  mergeActivity,
  parseRecordedMission,
  parseTime,
  plainTaskFailure,
  pollDelayFor,
  recordedLabel,
  reportFileName,
  runElapsedMs,
  taskElapsedMs,
  taskProgress,
  type MissionRun,
  type MissionTask,
} from "./helpers";

function task(over: Partial<MissionTask>): MissionTask {
  return {
    id: "t",
    ordinal: 1,
    title: "T",
    description: "",
    agent_slug: "deep-research",
    depends_on: [],
    needs_approval: false,
    status: "done",
    result: "r",
    error: null,
    superseded_by: null,
    tokens_in: 0,
    tokens_out: 0,
    latency_ms: null,
    attempts: 1,
    heal_log: [],
    ...over,
  };
}

const name = (s: string) => s.toUpperCase();

test("formatDuration", () => {
  assert.equal(formatDuration(0), "0 s");
  assert.equal(formatDuration(48_400), "48 s");
  assert.equal(formatDuration(108_000), "1 min 48 s");
  assert.equal(formatDuration(120_000), "2 min");
  assert.equal(formatDuration(3_780_000), "1 h 3 min");
  assert.equal(formatDuration(null), "—");
});

test("parseTime treats naive timestamps as UTC", () => {
  assert.equal(parseTime("2026-12-09T23:10:00"), Date.parse("2026-12-09T23:10:00Z"));
  assert.equal(parseTime("2026-12-09T23:10:00+01:00"), Date.parse("2026-12-09T22:10:00Z"));
  assert.equal(parseTime(null), null);
  assert.equal(parseTime("nope"), null);
});

test("pollDelayFor stops on terminal states and slows for approval", () => {
  assert.equal(pollDelayFor("done"), null);
  assert.equal(pollDelayFor("done_with_issues"), null);
  assert.equal(pollDelayFor("failed"), null);
  assert.equal(pollDelayFor("awaiting_approval"), 5000);
  assert.equal(pollDelayFor("running"), 2000);
});

test("runElapsedMs: live uses now, finished uses last finished_at", () => {
  const start = "2026-12-09T10:00:00Z";
  const run: MissionRun = {
    id: "r",
    goal: "g",
    status: "running",
    created_at: start,
    tasks: [task({ finished_at: "2026-12-09T10:01:48Z" })],
  };
  assert.equal(runElapsedMs(run, Date.parse("2026-12-09T10:00:10Z")), 10_000);
  assert.equal(runElapsedMs({ ...run, status: "done" }, Date.now()), 108_000);
  assert.equal(runElapsedMs({ ...run, status: "failed", tasks: [] }, Date.now()), null);
});

test("taskElapsedMs", () => {
  const now = Date.parse("2026-12-09T10:00:30Z");
  assert.equal(
    taskElapsedMs(task({ status: "in_progress", started_at: "2026-12-09T10:00:00Z" }), now),
    30_000,
  );
  assert.equal(
    taskElapsedMs(
      task({ started_at: "2026-12-09T10:00:00Z", finished_at: "2026-12-09T10:00:12Z" }),
      now,
    ),
    12_000,
  );
  assert.equal(taskElapsedMs(task({ status: "todo" }), now), null);
});

test("taskProgress ignores superseded tasks", () => {
  const p = taskProgress([
    task({ ordinal: 1 }),
    task({ ordinal: 2, status: "in_progress" }),
    task({ ordinal: 3, status: "superseded" }),
  ]);
  assert.deepEqual(p, { done: 1, total: 2 });
});

test("finalDeliverables picks tasks nothing depends on", () => {
  const tasks = [
    task({ ordinal: 1, result: "research" }),
    task({ ordinal: 2, depends_on: [1], result: "draft" }),
    task({ ordinal: 3, depends_on: [2], result: "final" }),
  ];
  assert.deepEqual(
    finalDeliverables(tasks).map((t) => t.ordinal),
    [3],
  );
  // last step failed -> fall back to the last finished task
  const broken = [
    task({ ordinal: 1, result: "a" }),
    task({ ordinal: 2, depends_on: [1], result: "b" }),
    task({ ordinal: 3, depends_on: [2], status: "failed", result: "" }),
  ];
  assert.deepEqual(
    finalDeliverables(broken).map((t) => t.ordinal),
    [2],
  );
  assert.deepEqual(finalDeliverables([]), []);
});

test("a final fact check follows the work it checked", () => {
  const tasks = [
    task({ ordinal: 1, result: "research" }),
    task({ ordinal: 2, depends_on: [1], agent_slug: "creative-writer", result: "The recommendation" }),
    task({ ordinal: 3, depends_on: [2], agent_slug: "fact-checker", result: "Claims verified" }),
  ];
  const md = deliverableMarkdown(tasks);
  assert.ok(md.startsWith("The recommendation"));
  assert.ok(md.includes("### Fact check\n\nClaims verified"));
  // a normal last step is still the deliverable on its own
  const plain = [task({ ordinal: 1, result: "a" }), task({ ordinal: 2, depends_on: [1], result: "final" })];
  assert.equal(deliverableMarkdown(plain), "final");
  // a fact check with nothing finished to check is shown as it is
  const lone = [task({ ordinal: 1, agent_slug: "fact-checker", result: "only check" })];
  assert.equal(deliverableMarkdown(lone), "only check");
  // a closing Code Reviewer step is a review too, under its own heading
  const reviewed = [
    task({ ordinal: 1, agent_slug: "creative-writer", result: "The recommendation" }),
    task({ ordinal: 2, depends_on: [1], agent_slug: "code-reviewer", result: "Looks clear" }),
  ];
  const rmd = deliverableMarkdown(reviewed);
  assert.ok(rmd.startsWith("The recommendation"));
  assert.ok(rmd.includes("### Review\n\nLooks clear"));
  // and so is a closing summary of the work
  const summed = [
    task({ ordinal: 1, agent_slug: "creative-writer", result: "The recommendation" }),
    task({ ordinal: 2, depends_on: [1], agent_slug: "meeting-summarizer", result: "Summary: use X" }),
  ];
  assert.ok(deliverableMarkdown(summed).startsWith("The recommendation"));
  assert.ok(deliverableMarkdown(summed).includes("### Summary\n\nSummary: use X"));
});

test("mergeActivity is newest first and tags the agent", () => {
  const run: MissionRun = {
    id: "r",
    goal: "g",
    status: "running",
    created_at: "2026-12-09T10:00:00Z",
    live: [{ t: "2026-12-09T10:00:01Z", kind: "phase", message: "Planning the mission…" }],
    tasks: [
      task({
        live: [
          { t: "2026-12-09T10:00:05Z", kind: "tool_call", message: "Searching" },
          { t: "2026-12-09T10:00:03Z", kind: "phase", message: "Starting" },
        ],
      }),
    ],
  };
  const feed = mergeActivity(run, name);
  assert.deepEqual(
    feed.map((f) => f.message),
    ["Searching", "Starting", "Planning the mission…"],
  );
  assert.equal(feed[0].agentName, "DEEP-RESEARCH");
  assert.equal(feed[2].agentName, "Orchestrator");
});

test("buildReportMarkdown has goal, date, deliverable and each task", () => {
  const md = buildReportMarkdown(
    {
      id: "r",
      goal: "Compare things",
      status: "done",
      created_at: "2026-12-09T23:10:00Z",
      tasks: [task({ ordinal: 1, title: "Research", result: "Found it" })],
    },
    name,
    0,
  );
  assert.match(md, /\*\*Goal:\*\* Compare things/);
  assert.match(md, /9 Dec, 23:10 UTC/);
  assert.match(md, /## Final deliverable\n\nFound it/);
  assert.match(md, /### 1\. Research \(DEEP-RESEARCH, done\)/);
});

test("reportFileName and launchErrorMessage", () => {
  assert.equal(reportFileName("Compare the Top 3!"), "mission-compare-the-top-3.md");
  assert.equal(reportFileName("???"), "mission-report.md");
  assert.match(launchErrorMessage(429), /busy right now/);
  assert.match(launchErrorMessage(503), /busy right now/);
  assert.match(launchErrorMessage(null), /Couldn't reach/);
  assert.match(launchErrorMessage(500), /error 500/);
});

test("recording frames are scheduled by elapsed time", () => {
  const frames = [{ t_ms: 0 }, { t_ms: 2000 }, { t_ms: 5000 }];
  assert.equal(frameIndexAt(frames, 0), 0);
  assert.equal(frameIndexAt(frames, 1999), 0);
  assert.equal(frameIndexAt(frames, 2000), 1);
  assert.equal(frameIndexAt(frames, 99_999), 2);
  assert.equal(isReplayFinished(frames, 4999), false);
  assert.equal(isReplayFinished(frames, 5000), true);
  assert.equal(isReplayFinished([], 0), true);
});

test("recordedLabel always says it is recorded", () => {
  assert.equal(
    recordedLabel({
      captured_at: "2026-12-09T23:10:00Z",
      real_duration_ms: 108_000,
      speed: 3,
      timeZone: "UTC",
    }),
    "Recorded run, captured 9 Dec, 23:10 UTC. The real run took 1 min 48 s. Replayed at 3×.",
  );
  // Viewer's local time with the zone abbreviation; a zone-less timestamp counts as UTC.
  assert.equal(
    recordedLabel({
      captured_at: "2026-12-09T23:10:00",
      real_duration_ms: null,
      speed: 1,
      timeZone: "America/New_York",
    }),
    "Recorded run, captured 9 Dec, 18:10 EST.",
  );
  assert.equal(
    recordedLabel({ captured_at: null, real_duration_ms: 38_000, speed: 1 }),
    "Recorded run. The real run took 38 s.",
  );
});

test("parseRecordedMission rejects empty or malformed recordings", () => {
  assert.equal(parseRecordedMission(null), null);
  assert.equal(parseRecordedMission({ frames: [] }), null);
  assert.equal(parseRecordedMission({ frames: [{ t_ms: "x", run: {} }] }), null);
  const ok = parseRecordedMission({
    goal: "g",
    frames: [
      { t_ms: 5, run: { id: "b", goal: "g", status: "done", created_at: "" } },
      { t_ms: 0, run: { id: "a", goal: "g", status: "planning", created_at: "" } },
    ],
  });
  assert.equal(ok?.frames[0].t_ms, 0);
});

test("plainTaskFailure explains common failures in plain words", () => {
  assert.equal(plainTaskFailure(null), "The agent stopped without saying why.");
  assert.match(plainTaskFailure("HTTP 429 Too Many Requests"), /busy/);
  assert.match(plainTaskFailure("Request timed out after 60s"), /too long/);
  assert.match(plainTaskFailure("connection reset by peer"), /could not reach/);
  assert.equal(plainTaskFailure("Model returned no text"), "Model returned no text");
  assert.ok(plainTaskFailure("x".repeat(400)).length <= 220);
});
