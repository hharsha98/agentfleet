// Browser-free unit tests for the Lab's story helpers.
// Run: npx tsx --test components/lab/lab-story.test.ts
import assert from "node:assert/strict";
import test from "node:test";

import {
  beatDelayMs,
  buildBeats,
  changeCount,
  checkRows,
  compareReplies,
  costLine,
  countOutcomes,
  currentStep,
  cyclesLeft,
  cyclesLeftLine,
  emailMarks,
  eventsUpToBeat,
  outcomeOf,
  plainDuration,
  playbookSections,
  shortTitle,
  stepOfEvent,
  verdictLine,
} from "./lab-story";
import type { CaseResult, CycleBody, LabCase, LabEvent, LabState, Playbook } from "./types";

const cases: LabCase[] = [
  { id: "t1", subject: "Charging stopped", message: "m", customer: "Lena" },
  { id: "h1", subject: "Two failed sessions", message: "m", customer: "Priya" },
];

let n = 0;
const ev = (over: Partial<LabEvent>): LabEvent => ({
  i: ++n,
  elapsed_ms: n * 100,
  phase: "baseline",
  agent: "Lab",
  kind: "output",
  message: "raw message",
  ...over,
});

test("stepOfEvent maps the backend phases to the five loop steps", () => {
  assert.equal(stepOfEvent({ phase: "baseline", kind: "output" }), "try");
  assert.equal(stepOfEvent({ phase: "baseline", kind: "score" }), "marked");
  assert.equal(stepOfEvent({ phase: "evaluate", kind: "score" }), "marked");
  assert.equal(stepOfEvent({ phase: "coach", kind: "proposal" }), "learn");
  assert.equal(stepOfEvent({ phase: "retest", kind: "output" }), "retry");
  assert.equal(stepOfEvent({ phase: "decide", kind: "decision" }), "decide");
  assert.equal(stepOfEvent({ phase: "something-new", kind: "output" }), "try");
});

test("buildBeats folds many drafts into one beat and keeps every event reachable", () => {
  n = 0;
  const events = [
    ev({ kind: "start", agent: "Lab" }),
    ev({ kind: "output", agent: "Triage", case_id: "t1" }),
    ev({ kind: "output", agent: "Writer", case_id: "t1" }),
    ev({ kind: "score", case_id: "t1", detail: { score: 36, total: 5, passed: 1 } }),
    ev({ kind: "output", agent: "Writer", case_id: "h1" }),
    ev({ kind: "score", case_id: "h1", detail: { score: 68, total: 5, passed: 3 } }),
  ];
  const beats = buildBeats(events, cases);
  assert.deepEqual(
    beats.map((b) => b.step),
    ["try", "try", "marked", "marked"],
  );
  assert.match(beats[2].text, /Lena's email gets 36 out of 100 \(1 of 5 checks passed\)/);
  // the later draft was folded into the score beat before it
  assert.equal(beats[2].upTo, 5);
  assert.equal(eventsUpToBeat(beats, 0), -1);
  assert.equal(eventsUpToBeat(beats, 99), beats[3].upTo);
});

test("retest scores say what the mark was before", () => {
  n = 0;
  const events = [
    ev({ kind: "score", case_id: "t1", detail: { score: 36, total: 5, passed: 1 } }),
    ev({ phase: "retest", kind: "score", case_id: "t1", detail: { score: 84, total: 5, passed: 4 } }),
  ];
  const beats = buildBeats(events, cases);
  assert.match(beats[1].text, /now gets 84 out of 100, it was 36/);
  assert.equal(beats[1].tone, "done");
});

test("coach, decision and unknown events become plain sentences", () => {
  n = 0;
  const beats = buildBeats(
    [
      ev({ phase: "coach", kind: "proposal", detail: { rules: 8, checklist: 6, guard_removed: 2 } }),
      ev({ phase: "decide", kind: "decision", detail: { verdict: "overfit_warning" } }),
      ev({ phase: "baseline", kind: "weird" as string, message: "Odd thing happened" }),
    ],
    cases,
  );
  assert.match(beats[0].text, /8 rules and 6 checklist items/);
  assert.match(beats[0].text, /removed 2/);
  assert.equal(beats[1].tone, "warn");
  assert.equal(beats[2].text, "Odd thing happened");
});

test("currentStep waits at the first step and follows the latest beat", () => {
  n = 0;
  const beats = buildBeats([ev({ kind: "start" }), ev({ phase: "coach", kind: "proposal", detail: {} })], cases);
  assert.equal(currentStep(beats, 0), "try");
  assert.equal(currentStep(beats, 2), "learn");
  assert.equal(currentStep([], 3), "try");
});

test("beatDelayMs spreads about 25 seconds over the beats and scales with speed", () => {
  assert.equal(Math.round(beatDelayMs(25, 1)), 1000);
  assert.equal(Math.round(beatDelayMs(25, 2)), 500);
  assert.ok(beatDelayMs(1000, 2) >= 250);
});

const emptyCases: LabState["cases"] = { train: [cases[0]], heldout: [cases[1]] };

test("emailMarks reads score events while a cycle runs, results once it is done", () => {
  n = 0;
  const events = [
    ev({ kind: "score", case_id: "t1", detail: { score: 36 } }),
    ev({ phase: "retest", kind: "score", case_id: "t1", detail: { score: 84 } }),
  ];
  const running = { events, case_results: null } as unknown as CycleBody;
  const marks = emailMarks(running, emptyCases);
  assert.deepEqual(marks[0], { caseId: "t1", split: "train", before: 36, after: 84 });
  assert.deepEqual(marks[1], { caseId: "h1", split: "heldout", before: null, after: null });
  assert.equal(outcomeOf(marks[0]), "better");
  assert.equal(outcomeOf(marks[1]), "pending");

  const result = (score: number): CaseResult => ({
    case_id: "x",
    split: "train",
    reply: "",
    checks: [],
    judge: null,
    score,
  });
  const done = {
    events: [],
    case_results: { champion: { h1: result(60) }, candidate: { h1: result(60) } },
  } as unknown as CycleBody;
  const finished = emailMarks(done, emptyCases);
  assert.equal(outcomeOf(finished[1]), "same");
  assert.deepEqual(countOutcomes(finished), { better: 0, same: 1, worse: 0, measured: 1 });
  assert.equal(emailMarks(null, emptyCases).every((m) => m.before === null), true);
});

test("compareReplies marks only the words that differ", () => {
  const { before, after } = compareReplies("Hi Lena please send the id", "Hi Lena kindly send the id today");
  assert.deepEqual(
    before.map((s) => [s.text, s.changed]),
    [
      ["Hi Lena", false],
      ["please", true],
      ["send the id", false],
    ],
  );
  assert.deepEqual(
    after.map((s) => [s.text, s.changed]),
    [
      ["Hi Lena", false],
      ["kindly", true],
      ["send the id", false],
      ["today", true],
    ],
  );
});

test("checkRows lines the old and new answers up by question", () => {
  const rubric = [
    { id: "a", label: "Asks for the charger ID" },
    { id: "b", label: "Stays under 120 words" },
  ];
  const old = { checks: [{ id: "a", label: "x", passed: false }] } as unknown as CaseResult;
  const neu = {
    checks: [
      { id: "a", label: "x", passed: true },
      { id: "b", label: "y", passed: true },
    ],
  } as unknown as CaseResult;
  const rows = checkRows(rubric, old, neu);
  assert.deepEqual(
    rows.map((r) => [r.label, r.before, r.after]),
    [
      ["Asks for the charger ID", false, true],
      ["Stays under 120 words", null, true],
    ],
  );
});

const pb = (over: Partial<Playbook>): Playbook => ({
  id: "p",
  generation: 1,
  parent_id: null,
  rules: [],
  checklist: [],
  status: "candidate",
  train_score: null,
  heldout_score: null,
  ...over,
});

test("playbookSections says added, removed, changed and kept in rows", () => {
  const before = pb({ id: "p0", generation: 0, rules: ["Be friendly.", "Keep it short."] });
  const after = pb({
    rules: ["Be friendly.", "Keep replies under 120 words.", "Ask for the charger ID."],
    rationale: [{ change: "added", text: "Ask for the charger ID.", why: "Faults need it." }],
  });
  const sections = playbookSections(before, after);
  const rules = sections[0].rows;
  assert.deepEqual(
    rules.map((r) => r.kind),
    ["kept", "changed", "added"],
  );
  assert.equal(rules[2].why, "Faults need it.");
  assert.equal(changeCount(sections), 2);
  assert.deepEqual(playbookSections(null, null), []);
  // no parent: everything is new
  assert.equal(playbookSections(null, after)[0].rows.every((r) => r.kind === "added"), true);
});

test("plain words for durations, costs and cycles left", () => {
  assert.equal(plainDuration(48_309), "48 seconds");
  assert.equal(plainDuration(61_000), "1 minute 1 second");
  assert.equal(plainDuration(120_000), "2 minutes");
  assert.equal(plainDuration(null), "an unknown time");
  const limits = { max_calls: 80, max_tokens: 1, max_seconds: 240, cycles_per_day: 20, cycles_today: 3 };
  assert.equal(cyclesLeft(limits), 17);
  assert.equal(cyclesLeftLine(limits), "17 of 20 cycles left today.");
  assert.match(cyclesLeftLine({ ...limits, cycles_today: 20 }) ?? "", /No cycles are left today/);
  assert.equal(cyclesLeft({ ...limits, cycles_today: 25 }), 0);
  assert.match(costLine(limits), /up to 80 of today's shared AI calls/);
  assert.match(costLine(limits), /4 minutes/);
});

test("verdictLine and shortTitle", () => {
  assert.match(verdictLine("recommended"), /recommends it/);
  assert.match(verdictLine("failed"), /Nothing was changed/);
  assert.match(verdictLine(null), /not reached/);
  const long = "Answer customer emails correctly and politely whatever the topic is about, every single day of the week";
  const cut = shortTitle(long);
  assert.ok(cut.length <= 63);
  assert.ok(cut.endsWith("..."));
  assert.equal(shortTitle("Short one"), "Short one");
});
