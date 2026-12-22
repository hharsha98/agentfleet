import assert from "node:assert/strict";
import test from "node:test";


import { isSlackPreview, stepDuration, stepIcon, stepLabel, stepSummary, type ViewStep } from "./step-view";

function step(over: Partial<ViewStep>): ViewStep {
  return { kind: "tool", label: "Searching the web", status: "done", startedAt: 1000, endedAt: 3500, ...over };
}

test("a slack tool that is not configured reads as a preview", () => {
  const s = step({ tool: "send_slack", label: "Posting a digest to Slack", preview: "Slack is not configured. Message: hi" });
  assert.equal(isSlackPreview(s), true);
  assert.equal(stepLabel(s), "Slack preview (not sent on this demo)");
  assert.match(stepSummary(s) ?? "", /Nothing was posted/);
});

test("a slack step that is still running keeps its normal label", () => {
  const s = step({ tool: "send_slack", status: "running", endedAt: undefined, label: "Posting a digest to Slack" });
  assert.equal(isSlackPreview(s), false);
  assert.equal(stepLabel(s), "Posting a digest to Slack");
});

test("a slack step that really posted keeps its label", () => {
  const s = step({ tool: "send_slack", label: "Posting a digest to Slack", preview: "Posted to #general" });
  assert.equal(stepLabel(s), "Posting a digest to Slack");
});

test("icons follow the tool", () => {
  assert.equal(stepIcon(step({ tool: "web_search" })), "search");
  assert.equal(stepIcon(step({ tool: "youtube_search" })), "play");
  assert.equal(stepIcon(step({ tool: "fetch_url" })), "globe");
  assert.equal(stepIcon(step({ tool: "sql_query" })), "database");
  assert.equal(stepIcon(step({ tool: "mystery" })), "plug");
  assert.equal(stepIcon(step({ kind: "notice" })), "activity");
});

test("durations are real: finished steps use their own times, running steps use the clock", () => {
  assert.equal(stepDuration(step({})), "2.5 s");
  const running = step({ status: "running", endedAt: undefined, startedAt: 1000 });
  assert.equal(stepDuration(running, 4000), "3.0 s");
  assert.equal(stepDuration(running), null);
  // saved runs carry no timing
  assert.equal(stepDuration(step({ startedAt: 0, endedAt: 0 })), null);
  assert.equal(stepDuration(step({ kind: "notice" })), null);
});
