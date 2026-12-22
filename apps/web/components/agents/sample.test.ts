import assert from "node:assert/strict";
import { test } from "node:test";

import { parseSample, tidyExcerpt } from "./sample";

test("tidyExcerpt removes markdown marks and cuts at a word", () => {
  const t = tidyExcerpt("Here are the findings:\n\n*   **LangGraph** is best for control.\n*   CrewAI is quick.", 40);
  assert.ok(!t.includes("*"));
  assert.ok(t.length <= 45);
  assert.ok(t.endsWith("..."));
});

test("parseSample joins the saved answer and keeps its date", () => {
  const s = parseSample({
    prompt: "Compare things",
    captured_at: "2026-12-09T21:13:03Z",
    real_duration_ms: 15900,
    events: [
      { t_ms: 1, event: { type: "tool_call", name: "web_search" } },
      { t_ms: 2, event: { type: "token", content: "It is " } },
      { t_ms: 3, event: { type: "token", content: "fine." } },
    ],
  });
  assert.equal(s?.text, "It is fine.");
  assert.equal(s?.capturedAt, "2026-12-09T21:13:03Z");
});

test("parseSample gives null for anything unusable", () => {
  assert.equal(parseSample(null), null);
  assert.equal(parseSample({ prompt: "x", events: [] }), null);
  assert.equal(parseSample({ events: [] }), null);
});
