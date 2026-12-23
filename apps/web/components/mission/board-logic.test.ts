import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildStory,
  feedLines,
  plainSpan,
  clampAtWord,
  laneOf,
  needsYou,
  plainDuration,
  plainLine,
  shortGoalTitle,
  stepLevels,
  stepPromise,
  stepNo,
  stepCardTitle,
  statusSentence,
  tasksByLane,
  waitsFor,
} from "./board-logic";
import type { MissionRun, MissionTask } from "./helpers";

function task(over: Partial<MissionTask> & { ordinal: number }): MissionTask {
  return {
    id: `t${over.ordinal}`,
    title: `Step title ${over.ordinal}`,
    description: "",
    agent_slug: "deep-research",
    depends_on: [],
    needs_approval: false,
    status: "todo",
    result: "",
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

function run(over: Partial<MissionRun> = {}): MissionRun {
  return { id: "r1", goal: "Goal", status: "running", created_at: "2026-12-09T21:24:04Z", ...over };
}

test("people count from 1", () => {
  assert.equal(stepNo(0), 1);
  const t = task({ ordinal: 2, depends_on: [0, 1] });
  assert.equal(waitsFor(t, [task({ ordinal: 0 }), task({ ordinal: 1 })]), "Waits for steps 1 and 2");
  assert.equal(waitsFor(task({ ordinal: 1, depends_on: [0] }), [task({ ordinal: 0 })]), "Waits for step 1");
  assert.equal(waitsFor(task({ ordinal: 1, depends_on: [0] }), [task({ ordinal: 0, status: "done" })]), "");
});

test("live lines that are data become sentences (real tool outputs)", () => {
  // search_documents: a JSON list of hits
  assert.equal(
    plainLine('[{"document":"handbook.pdf","text":"Refunds take 14 days","score":0.82},{"document":"faq.md","text":"x","score":0.5}]', "search_documents"),
    "Found 2 results",
  );
  // sql_query: rows
  assert.doesNotMatch(plainLine('{"columns":["city","n"],"rows":[["Berlin",3]]}', "sql_query"), /[{}\[\]]/);
  // youtube: list of videos
  assert.equal(plainLine('[{"title":"LangGraph in 20 minutes","videoId":"abc"},{"title":"Agents","videoId":"d"}]', "youtube_search"), "Found 2 videos");
  // cut off in the middle (the live buffer clips long lines)
  assert.equal(
    plainLine('[{"title": "Top 13 Open-Source Agentic AI Frameworks", "url": "https://aimul', "web_search"),
    'Found "Top 13 Open-Source Agentic AI Frameworks"',
  );
  assert.equal(plainLine('{"unfinished": tru', null), "Got results back");
  assert.equal(plainLine("[]", "search_documents"), "Found no results");
  // a plain-text answer that starts with a bracket
  assert.doesNotMatch(plainLine("[1] LangChain is a framework for", null), /^\[/);
});

test("tool names and units become words", () => {
  assert.equal(plainLine("Running sql_query on sales", "sql_query"), "Running the database on sales");
  assert.equal(plainLine("Done in 17 s"), "Done in 17 seconds");
  assert.equal(plainLine("Searching the web for agents \u2014 page 2"), "Searching the web for agents, page 2");
  assert.equal(plainLine("   "), "");
});

test("durations in words", () => {
  assert.equal(plainDuration(14_600), "15 seconds");
  assert.equal(plainDuration(6_200), "6.2 seconds");
  assert.equal(plainDuration(102_000), "1 minute 42 seconds");
  assert.equal(plainDuration(120_000), "2 minutes");
  assert.equal(plainDuration(null), "");
});

test("short titles", () => {
  assert.equal(shortGoalTitle("Compare A and B for small teams. End with a table."), "Compare A and B for small teams");
  assert.ok(shortGoalTitle("x ".repeat(100)).length <= 63);
  assert.equal(shortGoalTitle(""), "Untitled mission");
  assert.equal(clampAtWord("one two three four", 9), "one two...");
});

test("three lanes", () => {
  assert.equal(laneOf("todo"), "next");
  assert.equal(laneOf("review"), "next");
  assert.equal(laneOf("in_progress"), "working");
  for (const s of ["done", "failed", "skipped", "superseded"] as const) assert.equal(laneOf(s), "done");
  const lanes = tasksByLane([task({ ordinal: 1, status: "failed" }), task({ ordinal: 0, status: "done" }), task({ ordinal: 2 })]);
  assert.deepEqual(lanes.done.map((t) => t.ordinal), [0, 1]);
  assert.deepEqual(lanes.next.map((t) => t.ordinal), [2]);
});

test("status sentence", () => {
  const tasks = [task({ ordinal: 0, status: "done" }), task({ ordinal: 1, status: "in_progress" }), task({ ordinal: 2, status: "in_progress" }), task({ ordinal: 3 }), task({ ordinal: 4 })];
  const now = Date.parse("2026-12-09T21:25:00Z");
  assert.equal(statusSentence(run(), tasks, now), "2 agents are working. 1 of 5 steps done.");
  assert.equal(statusSentence(run({ status: "awaiting_approval" }), tasks, now), "Waiting for your OK. 1 of 5 steps done.");
  assert.equal(statusSentence(run({ status: "planning" }), [], now), "The planner is working out the steps.");
  assert.equal(statusSentence(run(), [task({ ordinal: 0, status: "done" }), task({ ordinal: 1, status: "failed" })], now), "A step could not finish. 1 of 2 steps done.");
  const finished = [task({ ordinal: 0, status: "done", finished_at: "2026-12-09T21:25:46Z" })];
  assert.equal(statusSentence(run({ status: "done" }), finished, now), "Finished in 1 minute 42 seconds.");
});

test("what needs you", () => {
  const got = needsYou([task({ ordinal: 0, status: "done" }), task({ ordinal: 1, status: "review" }), task({ ordinal: 2, status: "failed" })]);
  assert.deepEqual(got.map((g) => [g.kind, g.task.ordinal]), [["approve", 1], ["retry", 2]]);
});

test("map layers follow dependencies", () => {
  const levels = stepLevels([task({ ordinal: 0 }), task({ ordinal: 1 }), task({ ordinal: 2, depends_on: [0, 1] }), task({ ordinal: 3, depends_on: [2] })]);
  assert.deepEqual(levels, [["t0", "t1"], ["t2"], ["t3"]]);
  // a loop must not hang
  assert.ok(stepLevels([task({ ordinal: 0, depends_on: [1] }), task({ ordinal: 1, depends_on: [0] })]).length >= 1);
});

test("story is oldest first, in plain sentences, with 1-based steps", () => {
  const tasks = [
    task({ ordinal: 0, status: "done", started_at: "2026-12-09T21:24:09Z", finished_at: "2026-12-09T21:24:26Z", attempts: 2 }),
    task({ ordinal: 1, status: "in_progress", started_at: "2026-12-09T21:24:26Z", live: [{ t: "2026-12-09T21:24:30Z", kind: "tool", tool: "web_search", message: '[{"title": "Top 13 Open-Source' }] }),
  ];
  const story = buildStory(
    run({ live: [{ t: "2026-12-09T21:24:08Z", kind: "phase", tool: null, message: "Planned 2 tasks for 2 agents" }] }),
    tasks,
    Date.parse("2026-12-09T21:24:31Z"),
  );
  const texts = story.map((s) => s.text);
  assert.equal(texts[0], "The mission started.");
  assert.ok(texts.includes("The planner split the goal into 2 steps for 2 agents."));
  assert.ok(texts.some((t) => t.startsWith("Deep Research finished step 1 in 17 seconds")));
  assert.ok(texts.some((t) => t.startsWith("Deep Research started step 2")));
  assert.ok(story.at(-1)?.tone === "live");
  assert.ok(story.every((s) => !/[{}\[\]]/.test(s.text)));
  assert.equal(story.find((s) => s.id === "f-t0")?.detail, "The first try failed, the agent fixed it by itself.");
});

test("a run that says running but is silent is called out", () => {
  const old = run({ created_at: "2026-12-09T21:24:04Z" });
  const now = Date.parse("2026-12-21T21:24:04Z");
  assert.equal(statusSentence(old, [], now), "No sign of life for 12 days. It was probably interrupted.");
  assert.equal(plainSpan(20 * 60_000), "20 minutes");
  assert.equal(plainSpan(5 * 3600_000), "5 hours");
  assert.notEqual(statusSentence(run({ status: "done" }), [], now), "No sign of life for 12 days. It was probably interrupted.");
});

test("feed lines: newest first, at most five, plain", () => {
  const live = [1, 2, 3, 4, 5, 6].map((n) => ({ t: `2026-12-09T21:24:0${n}Z`, kind: "tool", tool: "search_documents", message: n === 6 ? "Done in 17 s" : "[{\"a\":1},{\"a\":2}]" }));
  const lines = feedLines(run(), [task({ ordinal: 0, agent_name: "Web Navigator", live })]);
  assert.equal(lines.length, 5);
  assert.equal(lines[0].text, "Web Navigator finished in 17 seconds");
  assert.equal(lines[1].text, "Web Navigator found 2 results");
});

test("one second is singular everywhere", () => {
  assert.equal(plainDuration(1000), "1 second");
  assert.equal(plainDuration(1040), "1 second");
  assert.equal(plainDuration(1400), "1.4 seconds");
  assert.equal(plainDuration(1_000_0), "10 seconds");
  assert.equal(plainLine("Done in 1 s", null), "Done in 1 second");
  assert.equal(plainLine("Done in 1.0 s", null), "Done in 1 second");
  assert.equal(plainLine("Done in 2 s", null), "Done in 2 seconds");
});

test("a waiting step says in one thought what it will do", () => {
  assert.equal(
    stepPromise("Turn the positioning brief above into a five-bullet Slack digest: one short line per bullet. Then actually call the send_slack tool with it."),
    "turn the positioning brief above into a five-bullet Slack digest",
  );
  assert.equal(stepPromise("Post the note with send_slack."), "post the note with Slack");
  assert.equal(stepPromise(""), "do this step");
  assert.ok(stepPromise(`Write ${"a very long text ".repeat(30)}`).length <= 143);
});

test("stepCardTitle: a title that only repeats the agent name shows the first sentence of the instruction", () => {
  const t = task({ ordinal: 1, title: "Deep Research", agent_name: "Deep Research", description: "Find the three biggest hotel complaints. Then rank them." });
  assert.equal(stepCardTitle(t), "Find the three biggest hotel complaints");
  const slugOnly = task({ ordinal: 2, title: "deep-research", description: "Write a short email." });
  assert.equal(stepCardTitle(slugOnly), "Write a short email");
});

test("stepCardTitle: a real title, or no instruction, stays as it is", () => {
  assert.equal(stepCardTitle(task({ ordinal: 1, title: "Collect the complaints", description: "Do things." })), "Collect the complaints");
  assert.equal(stepCardTitle(task({ ordinal: 2, title: "Deep Research", agent_name: "Deep Research", description: "  " })), "Deep Research");
});

test("stepCardTitle: a long instruction is cut with an ellipsis", () => {
  const t = task({ ordinal: 1, title: "Deep Research", agent_name: "Deep Research", description: "Read every single review that was ever written about the hotel in the last two years and keep the notes" });
  const out = stepCardTitle(t);
  assert.ok(out.endsWith("..."));
  assert.ok(out.length <= 83);
});
