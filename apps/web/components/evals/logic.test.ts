import assert from "node:assert/strict";
import test from "node:test";

import {
  applyEvent,
  clip,
  countFailed,
  countFinished,
  countPassed,
  createEventParser,
  evalErrorMessage,
  filterAgents,
  finishFromDetail,
  formatDuration,
  gradeOf,
  initialMatrix,
  lastRealRun,
  normalizeStreamEvent,
  parseCase,
  parseRunDetail,
  parseRunSummary,
  passRate,
  percentLabel,
  realRunCount,
  realRunsOldestFirst,
  type RunSummary,
} from "./logic";

function run(over: Partial<RunSummary>): RunSummary {
  return { id: "r", total: 4, passed: 3, created_at: "2026-12-01T10:00:00Z", sample: false, ...over };
}

test("passRate, percentLabel and gradeOf tell zero apart from not run", () => {
  assert.equal(passRate(3, 4), 0.75);
  assert.equal(passRate(0, 4), 0);
  assert.equal(passRate(0, 0), null);
  assert.equal(percentLabel(0), "0%");
  assert.equal(percentLabel(null), "n/a");
  assert.equal(gradeOf(4, 4), "perfect");
  assert.equal(gradeOf(0, 4), "none");
  assert.equal(gradeOf(2, 4), "partial");
  assert.equal(gradeOf(0, 0), "empty");
});

test("lastRealRun ignores the sample run and empty runs", () => {
  const runs = [
    run({ id: "sample", sample: true, created_at: "2026-12-10T10:00:00Z" }),
    run({ id: "empty", total: 0, passed: 0, created_at: "2026-12-09T10:00:00Z" }),
    run({ id: "old", created_at: "2026-12-02T10:00:00Z" }),
    run({ id: "new", created_at: "2026-12-05T10:00:00Z" }),
  ];
  assert.equal(lastRealRun(runs)?.id, "new");
  assert.equal(lastRealRun([run({ sample: true })]), null);
  assert.equal(lastRealRun([]), null);
});

test("realRunsOldestFirst and realRunCount skip the sample", () => {
  const runs = [
    run({ id: "b", created_at: "2026-12-05T10:00:00Z" }),
    run({ id: "s", sample: true }),
    run({ id: "a", created_at: "2026-12-02T10:00:00Z" }),
  ];
  assert.deepEqual(
    realRunsOldestFirst(runs).map((r) => r.id),
    ["a", "b"],
  );
  assert.equal(realRunCount(runs, 3), 2);
  assert.equal(realRunCount(runs, null), 2);
  assert.equal(realRunCount([], 0), 0);
});

test("parsers tolerate missing fields", () => {
  assert.equal(parseCase({}), null);
  assert.deepEqual(parseCase({ id: "c1", input: "hi", expected_contains: ["a", 1] }), {
    id: "c1",
    input: "hi",
    expected_contains: ["a"],
    forbidden_contains: [],
    judge_rubric: "",
  });
  assert.equal(parseRunSummary({ id: "x", total: 4, passed: 2, sample: true })?.sample, true);
  const detail = parseRunDetail({
    id: "r1",
    total: 1,
    passed: 0,
    results: [
      {
        case_id: "c",
        input: "q",
        passed: false,
        checks: { contains: true, forbidden: false, judge: null },
        reply_preview: "hello",
      },
    ],
  });
  assert.equal(detail?.results[0].forbidden, false);
  assert.equal(detail?.results[0].judge, null);
  assert.equal(detail?.results[0].replyPreview, "hello");
});

test("normalizeStreamEvent reads each event type and drops unknown ones", () => {
  assert.deepEqual(normalizeStreamEvent({ type: "run_started", total: 3 }), { type: "run_started", total: 3 });
  assert.deepEqual(normalizeStreamEvent({ type: "case_started", case_id: "c1", index: 0 }), {
    type: "case_started",
    caseId: "c1",
    index: 0,
  });
  const finished = normalizeStreamEvent({
    type: "case_finished",
    case_id: "c1",
    index: 0,
    passed: true,
    duration_ms: 1200,
    checks: [
      { kind: "must_include", text: "refund", passed: true },
      { kind: "bogus", text: "x", passed: true },
    ],
    output_excerpt: "ok",
  });
  assert.equal(finished?.type, "case_finished");
  if (finished?.type === "case_finished") {
    assert.equal(finished.checks.length, 1);
    assert.equal(finished.durationMs, 1200);
  }
  assert.equal(normalizeStreamEvent({ type: "mystery" }), null);
  assert.equal(normalizeStreamEvent(null), null);
  assert.equal(normalizeStreamEvent({ type: "error" })?.type, "error");
});

test("event parser handles chunks cut anywhere, CRLF, junk and a final unterminated event", () => {
  const p = createEventParser();
  const a = { type: "run_started", total: 1 };
  const b = { type: "case_started", case_id: "c1", index: 0 };
  const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
  const text = frame(a) + "data: {not json}\n\n" + frame(b);
  const types: string[] = [];
  for (let i = 0; i < text.length; i += 7) {
    for (const e of p.push(text.slice(i, i + 7))) types.push(e.type);
  }
  assert.deepEqual(types, ["run_started", "case_started"]);

  const p2 = createEventParser();
  assert.equal(p2.push(`data: ${JSON.stringify(a)}\r\n\r\n`).length, 1);
  assert.equal(p2.push(`data: ${JSON.stringify(b)}`).length, 0);
  assert.equal(p2.flush().length, 1);
  assert.equal(p2.flush().length, 0);
});

test("applyEvent walks a case from queued to running to passed and counts", () => {
  const cases = [
    { id: "c1", input: "one" },
    { id: "c2", input: "two" },
  ];
  let m = initialMatrix(cases, 1000);
  assert.equal(m.phase, "connecting");
  assert.deepEqual(
    m.rows.map((r) => r.status),
    ["queued", "queued"],
  );

  m = applyEvent(m, { type: "run_started", total: 2 }, 1100);
  assert.equal(m.phase, "running");
  m = applyEvent(m, { type: "case_started", caseId: "c1", index: 0 }, 1200);
  assert.equal(m.rows[0].status, "running");
  assert.equal(m.rows[0].startedAt, 1200);

  m = applyEvent(
    m,
    {
      type: "case_finished",
      caseId: "c1",
      index: 0,
      passed: true,
      durationMs: 900,
      checks: [{ kind: "must_include", text: "x", passed: true }],
      outputExcerpt: "answer",
    },
    2100,
  );
  assert.equal(m.rows[0].status, "passed");
  assert.equal(m.rows[0].excerpt, "answer");

  m = applyEvent(m, { type: "case_started", caseId: "c2", index: 1 }, 2200);
  m = applyEvent(
    m,
    { type: "case_finished", caseId: "c2", index: 1, passed: false, durationMs: 500, checks: [], outputExcerpt: "" },
    2700,
  );
  assert.equal(countFinished(m.rows), 2);
  assert.equal(countPassed(m.rows), 1);
  assert.equal(countFailed(m.rows), 1);

  m = applyEvent(m, { type: "run_finished", runId: "run-9", passed: 1, total: 2 }, 2800);
  assert.equal(m.phase, "finished");
  assert.equal(m.runId, "run-9");
  assert.equal(m.endedAt, 2800);
});

test("applyEvent adds a row for a case this page did not know about and ends on error", () => {
  let m = initialMatrix([{ id: "c1", input: "one" }], 0);
  m = applyEvent(m, { type: "case_started", caseId: "new", index: 5 }, 10);
  assert.equal(m.rows.length, 2);
  assert.equal(m.rows[1].status, "running");
  assert.equal(m.total, 2);
  m = applyEvent(m, { type: "error", message: "boom" }, 20);
  assert.equal(m.phase, "error");
  assert.equal(m.message, "boom");
});

test("finishFromDetail swaps in the stored results", () => {
  const m = initialMatrix([{ id: "c1", input: "one" }], 0, "waiting");
  assert.equal(m.phase, "waiting");
  const detail = parseRunDetail({
    id: "r1",
    total: 1,
    passed: 1,
    results: [
      {
        case_id: "c1",
        input: "one",
        passed: true,
        checks: { contains: true, forbidden: true, judge: null },
        reply_preview: "yes",
      },
    ],
  });
  assert.ok(detail);
  const done = finishFromDetail(m, detail, 99);
  assert.equal(done.phase, "finished");
  assert.equal(done.rows[0].status, "passed");
  assert.equal(done.runId, "r1");
});

test("formatDuration, clip, filterAgents and evalErrorMessage", () => {
  assert.equal(formatDuration(420), "420 ms");
  assert.equal(formatDuration(3200), "3.2 s");
  assert.equal(formatDuration(65_000), "1 min 05 s");
  assert.equal(clip("short", 10), "short");
  assert.equal(clip("one two three four five six", 15), "one two three...");
  const agents = [
    { id: "1", slug: "deep-research", name: "Deep Research", description: "" },
    { id: "2", slug: "fact-checker", name: "Fact Checker", description: "" },
  ];
  assert.deepEqual(
    filterAgents(agents, "fact").map((a) => a.id),
    ["2"],
  );
  assert.equal(filterAgents(agents, "  ").length, 2);
  assert.match(evalErrorMessage(429), /busy/);
  assert.match(evalErrorMessage(null), /could not reach/);
  // The per-visitor limit gets its own message, with the wait when known.
  assert.match(evalErrorMessage(429, "Rate limit exceeded: 10 per 1 hour", "720"), /about 12 minutes/);
  assert.match(evalErrorMessage(429, "Rate limit exceeded: 10 per 1 hour"), /Try again a little later/);
});
