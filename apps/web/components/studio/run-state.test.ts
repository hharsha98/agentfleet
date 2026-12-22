import assert from "node:assert/strict";
import test from "node:test";

import type { ChatFrame } from "@/lib/chat-stream";

import {
  applyFrame,
  beginRun,
  EMPTY_THREAD,
  runsFromConversation,
  threadReducer,
  type RunState,
  type Thread,
} from "./run-state";

function play(frames: ChatFrame[]): RunState {
  let run = beginRun("question");
  frames.forEach((f, i) => {
    run = applyFrame(run, f, (i + 1) * 100);
  });
  return run;
}

const table = {
  kind: "table" as const,
  columns: ["region", "revenue"],
  rows: [["North", 10]],
  row_count: 1,
  truncated: false,
};

test("a tool result keeps its complete data on the step", () => {
  const run = play([
    { type: "tool_call", name: "sql_query", arguments: { sql: "select 1" } },
    { type: "tool_result", name: "sql_query", preview: "{...cut", data: table },
  ]);
  assert.equal(run.steps.length, 1);
  assert.equal(run.steps[0].status, "done");
  assert.equal(run.steps[0].data?.kind, "table");
});

test("reset_answer drops the announcing text and its writing step", () => {
  const run = play([
    { type: "token", content: "Let's run this query." },
    { type: "reset_answer" },
    { type: "tool_call", name: "sql_query", arguments: {} },
    { type: "tool_result", name: "sql_query", preview: "x", data: table },
    { type: "token", content: "North leads." },
    { type: "done" },
  ]);
  assert.equal(run.answer, "North leads.");
  assert.equal(run.steps.filter((s) => s.kind === "write").length, 1);
  assert.equal(run.steps.map((s) => s.kind).join(","), "tool,write");
});

test("frames after the run ended change nothing", () => {
  const done = play([{ type: "done" }]);
  assert.equal(applyFrame(done, { type: "token", content: "late" }, 999), done);
});

const saved = [
  { role: "user", content: "First question" },
  {
    role: "assistant",
    content: "",
    tool_calls: [
      {
        name: "web_search",
        arguments: { query: "ev market" },
        result_preview: '[{"title":"A","url":"https://a.example/x"}]',
        data: { kind: "links", items: [{ title: "A", url: "https://a.example/x" }] },
      },
    ],
  },
  { role: "assistant", content: "First answer", latency_ms: 4200 },
  { role: "user", content: "Second question" },
  { role: "assistant", content: "Second answer", latency_ms: 1500 },
];

test("a saved conversation becomes one run per question, in order", () => {
  const runs = runsFromConversation(saved);
  assert.equal(runs.length, 2);
  assert.equal(runs[0].prompt, "First question");
  assert.equal(runs[0].answer, "First answer");
  assert.equal(runs[0].finishedMs, 4200);
  assert.equal(runs[1].prompt, "Second question");
  assert.equal(runs[1].answer, "Second answer");
  assert.ok(runs.every((r) => r.mode === "history" && r.status === "done"));
});

test("saved tool results are read from the call itself, with their data", () => {
  const [first] = runsFromConversation(saved);
  const tool = first.steps.find((s) => s.kind === "tool");
  assert.ok(tool);
  assert.match(tool.preview ?? "", /a\.example/);
  assert.equal(tool.data?.kind, "links");
  assert.deepEqual(tool.args, { query: "ev market" });
});

test("older rows with separate tool messages still fill the step", () => {
  const [run] = runsFromConversation([
    { role: "user", content: "q" },
    { role: "assistant", content: "", tool_calls: [{ name: "fetch_url", arguments: { url: "https://b.example" } }] },
    { role: "tool", content: "Page text" },
    { role: "assistant", content: "done" },
  ]);
  assert.equal(run.steps[0].preview, "Page text");
});

test("a conversation without a question gives no runs", () => {
  assert.deepEqual(runsFromConversation([]), []);
});

function finished(prompt: string, answer: string): RunState {
  return { ...beginRun(prompt), status: "done", answer, finishedMs: 1000 };
}

test("a follow-up keeps the earlier answer above, a new request clears the thread", () => {
  let thread: Thread = { run: finished("one", "answer one"), before: [], after: [] };
  thread = threadReducer(thread, { type: "begin", prompt: "two", mode: "live", keep: true });
  assert.equal(thread.before.length, 1);
  assert.equal(thread.before[0].prompt, "one");
  assert.equal(thread.run.prompt, "two");
  thread = threadReducer(thread, { type: "begin", prompt: "fresh", mode: "live" });
  assert.equal(thread.before.length, 0);
});

test("a failed turn is not kept when the next one starts", () => {
  const failed: RunState = { ...beginRun("bad"), status: "error", error: "no" };
  const thread = threadReducer({ run: failed, before: [], after: [] }, { type: "begin", prompt: "again", mode: "live", keep: true });
  assert.equal(thread.before.length, 0);
});

test("a saved conversation opens on its first question with the rest after it", () => {
  const thread = threadReducer(EMPTY_THREAD, { type: "load", runs: runsFromConversation(saved) });
  assert.equal(thread.run.prompt, "First question");
  assert.deepEqual(thread.before, []);
  assert.equal(thread.after.length, 1);
  assert.equal(thread.after[0].prompt, "Second question");
});

test("step ids stay unique after reset_answer removed a step in the middle", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "x" },
    { type: "token", content: "Let me check." },
    { type: "reset_answer" },
    { type: "tool_call", name: "fetch_url", arguments: {} },
    { type: "token", content: "Done." },
  ]);
  const ids = run.steps.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, [1, 2, 3]);
});
