import assert from "node:assert/strict";
import test from "node:test";

import {
  answerStart,
  buildMissionSummary,
  buildStudioTrace,
  formatCapturedDate,
  formatSeconds,
  type MissionRecording,
  type StudioRecording,
} from "./recording-rows";

const studio: StudioRecording = {
  agent_slug: "deep-research",
  prompt: "Compare frameworks",
  captured_at: "2026-12-09T21:13:03Z",
  real_duration_ms: 15900,
  events: [
    { t_ms: 1707, event: { type: "tool_call", name: "web_search", arguments: { query: "langgraph vs crewai" } } },
    { t_ms: 2360, event: { type: "tool_result", name: "web_search" } },
    { t_ms: 4118, event: { type: "tool_call", name: "fetch_url", arguments: { url: "https://example.com/a" } } },
    { t_ms: 4491, event: { type: "tool_result", name: "fetch_url" } },
    { t_ms: 15868, event: { type: "token", content: "Key findings:\n\n*   LangGraph is best for control.\n*   CrewAI is fast.\n*   AutoGen is in maintenance.\n*   Extra line" } },
    { t_ms: 15899, event: { type: "done", model_label: "Llama 3.3 70B", usage: { tokens_in: 4357, tokens_out: 462, cost_usd: 0 } } },
  ],
};

test("formatCapturedDate uses UTC and returns null for junk", () => {
  assert.equal(formatCapturedDate("2026-12-09T21:13:03Z"), "9 Dec 2026");
  assert.equal(formatCapturedDate("2026-12-31T23:59:59Z"), "31 Dec 2026");
  assert.equal(formatCapturedDate("nope"), null);
  assert.equal(formatCapturedDate(null), null);
});

test("formatSeconds", () => {
  assert.equal(formatSeconds(15900), "15.9 seconds");
  assert.equal(formatSeconds(653), "0.7 seconds");
  assert.equal(formatSeconds(1000), "1.0 second");
  assert.equal(formatSeconds(50845), "50.8 seconds");
  assert.equal(formatSeconds(90000), "1 minute 30 seconds");
  assert.equal(formatSeconds(120000), "2 minutes");
  assert.equal(formatSeconds(61000), "1 minute 1 second");
  assert.equal(formatSeconds(null), null);
  assert.equal(formatSeconds(-5), null);
});

test("answerStart strips list markers and caps lines", () => {
  const lines = answerStart("Intro\n\n*   One\n- Two\n1. Three\nFour");
  assert.deepEqual(lines, ["Intro", "One", "Two"]);
  assert.ok(answerStart("x".repeat(400))[0].length <= 151);
});

test("buildStudioTrace pairs tool calls with real durations", () => {
  const t = buildStudioTrace(studio);
  assert.equal(t.dateLabel, "9 Dec 2026");
  assert.equal(t.tookLabel, "15.9 seconds");
  assert.equal(t.modelLabel, "Llama 3.3 70B");
  assert.equal(t.tokensLabel, "4,357 tokens in, 462 out");
  assert.equal(t.costLabel, "$0.00");
  assert.deepEqual(t.rows[0], {
    kind: "tool",
    label: "Searched the web for “langgraph vs crewai”",
    durationLabel: "0.7 seconds",
  });
  assert.deepEqual(t.rows[1], {
    kind: "tool",
    label: "Read example.com/a",
    durationLabel: "0.4 seconds",
  });
  const answer = t.rows[2];
  assert.equal(answer.kind, "answer");
  if (answer.kind === "answer") assert.equal(answer.lines.length, 3);
});

test("buildStudioTrace tolerates a call with no result and no done event", () => {
  const t = buildStudioTrace({
    ...studio,
    events: [{ t_ms: 10, event: { type: "tool_call", name: "x" } }],
  });
  assert.deepEqual(t.rows, [{ kind: "tool", label: "Used x", durationLabel: null }]);
  assert.equal(t.tokensLabel, null);
  assert.equal(t.costLabel, null);
});

const mission: MissionRecording = {
  goal: "Compare frameworks",
  captured_at: "2026-12-09T21:24:04Z",
  real_duration_ms: 50845,
  frames: [
    { t_ms: 1792, run: { status: "planning", tasks: [] } },
    {
      t_ms: 50845,
      run: {
        status: "done",
        tasks: [
          { ordinal: 1, title: "Compare", agent_slug: "web-navigator", agent_name: "Web Navigator", status: "done", latency_ms: 18451 },
          { ordinal: 0, title: "Research", agent_slug: "deep-research", agent_name: "Deep Research", status: "done", latency_ms: 16916 },
          { ordinal: 2, title: "Write", agent_slug: "creative-writer", status: "done", latency_ms: null, started_at: "2026-12-09T21:24:49.367810+00:00", finished_at: "2026-12-09T21:24:55.227139+00:00" },
        ],
      },
    },
  ],
};

test("buildMissionSummary reads the last frame, sorted, with real timings", () => {
  const m = buildMissionSummary(mission);
  assert.equal(m.dateLabel, "9 Dec 2026");
  assert.equal(m.totalLabel, "50.8 seconds");
  assert.equal(m.statusLabel, "Done");
  assert.equal(m.statusOk, true);
  assert.deepEqual(m.steps.map((s) => s.title), ["Research", "Compare", "Write"]);
  assert.deepEqual(m.steps.map((s) => s.durationLabel), ["16.9 seconds", "18.5 seconds", "5.9 seconds"]);
  assert.equal(m.steps[2].agentName, "creative-writer");
});

test("buildMissionSummary shows no duration when the recording has none", () => {
  const m = buildMissionSummary({
    ...mission,
    frames: [
      { t_ms: 1, run: { status: "failed", tasks: [{ ordinal: 0, title: "A", agent_slug: "a", status: "failed" }] } },
    ],
  });
  assert.equal(m.steps[0].durationLabel, null);
  assert.equal(m.statusOk, false);
  assert.equal(m.statusLabel, "Failed");
});

test("tool rows speak plainly and never show a function call", () => {
  const t = buildStudioTrace(studio);
  for (const row of t.rows) {
    if (row.kind === "tool") assert.ok(!/[()_]/.test(row.label), row.label);
  }
});
