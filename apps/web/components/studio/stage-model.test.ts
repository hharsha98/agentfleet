import assert from "node:assert/strict";
import test from "node:test";

import type { ChatFrame } from "@/lib/chat-stream";

import { applyFrame, beginRun, IDLE_RUN, type RunState } from "./run-state";
import {
  buildStage,
  describeTools,
  excerptOf,
  foundSources,
  spokenDuration,
  stageCaption,
  stepChips,
  storyItems,
  summaryLine,
} from "./stage-model";

function play(frames: ChatFrame[], mode: RunState["mode"] = "live"): RunState {
  let run = beginRun("q", mode);
  frames.forEach((f, i) => {
    run = applyFrame(run, f, (i + 1) * 1000);
  });
  return run;
}

const links = {
  kind: "links" as const,
  items: [
    { title: "Charging report", url: "https://www.heise.de/a", snippet: "Europe added 40,000 points." },
    { title: "Other", url: "https://acea.auto/b" },
  ],
};

const tools = describeTools(["web_search", "fetch_url"]);
const skills = [
  { label: "A", caption: "a" },
  { label: "B", caption: "b" },
  { label: "C", caption: "c" },
];

test("tools get plain names, and two YouTube tools share one tile", () => {
  assert.deepEqual(
    describeTools(["web_search", "fetch_url", "sql_query"]).map((t) => t.label),
    ["Web search", "Page reader", "Sales database"],
  );
  const yt = describeTools(["youtube_search", "youtube_video"]);
  assert.equal(yt.length, 1);
  assert.deepEqual(yt[0].raw, ["youtube_search", "youtube_video"]);
  assert.equal(describeTools(["make_coffee"])[0].label, "Make coffee");
});

test("before a run nothing is active and the caption explains the start", () => {
  const m = buildStage({ agent: { slug: "x", name: "X" }, tools, skills, run: IDLE_RUN, idleCaption: "Press start." });
  assert.equal(m.caption, "Press start.");
  assert.ok(m.nodes.every((n) => n.state === "idle"));
  assert.ok(m.links.every((l) => l.state === "idle"));
});

test("the agent pulses while thinking, the tool while it works", () => {
  const thinking = play([]);
  let m = buildStage({ agent: { slug: "x", name: "X" }, tools, skills, run: thinking, idleCaption: "" });
  assert.equal(m.nodes[0].state, "active");
  assert.equal(m.caption, "Thinking about your request.");

  const searching = play([{ type: "tool_call", name: "web_search", arguments: { query: "ev" } }]);
  m = buildStage({ agent: { slug: "x", name: "X" }, tools, skills, run: searching, idleCaption: "" });
  assert.equal(m.nodes[0].state, "idle");
  assert.equal(m.nodes.find((n) => n.id === "tool:web")?.state, "active");
  assert.equal(m.links.find((l) => l.to === "tool:web")?.state, "active");
  assert.equal(m.nodes.find((n) => n.id === "tool:page")?.state, "idle");
  assert.match(m.caption, /^Searching the web/);
});

test("a finished tool turns done and its sources pop out beside it", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: { query: "ev" } },
    { type: "tool_result", name: "web_search", preview: "[cut", data: links },
    { type: "token", content: "Answer" },
  ]);
  const m = buildStage({ agent: { slug: "x", name: "X" }, tools, skills, run, idleCaption: "" });
  assert.equal(m.nodes.find((n) => n.id === "tool:web")?.state, "done");
  const chips = m.nodes.filter((n) => n.id.startsWith("src:"));
  assert.deepEqual(chips.map((c) => c.label), ["heise.de", "acea.auto"]);
  assert.equal(m.nodes[0].state, "active");
  assert.deepEqual(chips.map((c) => m.pages[c.id]), [["https://www.heise.de/a"], ["https://acea.auto/b"]]);
  for (const n of m.nodes) {
    assert.ok(n.x >= 0 && n.x <= 100 && n.y >= 0 && n.y <= 100, `${n.id} off stage`);
  }
});

const found = (...urls: string[]) => ({ kind: "links" as const, items: urls.map((url) => ({ title: `About ${url}`, url })) });
const page = (url: string): ChatFrame[] => [
  { type: "tool_call", name: "fetch_url", arguments: { url } },
  { type: "tool_result", name: "fetch_url", preview: "The text of the page" },
];
const three = describeTools(["web_search", "fetch_url", "search_documents"]);
const stageOf = (run: RunState, extra: Partial<Parameters<typeof buildStage>[0]> = {}) =>
  buildStage({ agent: { slug: "x", name: "X" }, tools: three, skills, run, idleCaption: "", ...extra });
const sites = (m: ReturnType<typeof buildStage>) => m.nodes.filter((n) => n.id.startsWith("src:"));

test("a page that was found and then opened is one tile with a line from both tools", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "", data: found("https://a.org/1", "https://b.org/1") },
    ...page("https://www.a.org/1/"),
  ]);
  const m = stageOf(run);
  assert.deepEqual(sites(m).map((n) => n.label), ["a.org", "b.org"]);
  assert.deepEqual(m.links.filter((l) => l.to === sites(m)[0].id).map((l) => l.from), ["tool:web", "tool:page"]);
});

test("several pages of one website share a tile and the words say how many", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "", data: found("https://a.org/1", "https://a.org/2", "https://b.org/1") },
  ]);
  const all = foundSources(run);
  assert.deepEqual(all.map((s) => [s.label, s.urls.length]), [["a.org", 2], ["b.org", 1]]);
  assert.match(all[0].caption, /^2 pages from a\.org\. The first: About/);
  assert.equal(sites(stageOf(run)).length, 2);
});

test("each tool gets its share of the places, and a tile never moves later", () => {
  const search: ChatFrame[] = [
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "", data: found(...Array.from({ length: 9 }, (_, i) => `https://s${i}.org/`)) },
  ];
  const early = sites(stageOf(play(search)));
  assert.equal(early.length, 2);
  const late = sites(stageOf(play([...search, ...page("https://new.org/"), ...page("https://s7.org/")])));
  assert.deepEqual(late.map((n) => n.label), ["s0.org", "s1.org", "new.org", "s7.org"]);
  assert.deepEqual(late.slice(0, 2).map((n) => n.x), early.map((n) => n.x));
  assert.equal(new Set(late.map((n) => n.x)).size, 4);
});

test("on a phone and with many tools the finds stand below the picture instead", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "", data: links },
  ]);
  const phone = stageOf(run, { compact: true });
  assert.equal(sites(phone).length, 0);
  assert.deepEqual(phone.below.map((s) => s.label), ["heise.de", "acea.auto"]);
  const many = stageOf(run, { tools: describeTools(["web_search", "fetch_url", "search_documents", "sql_query"]) });
  assert.equal(sites(many).length, 0);
  assert.equal(many.below.length, 2);
  assert.deepEqual(stageOf(run).below, []);
});

test("an agent without tools shows its skills and keeps them calm", () => {
  const run = play([{ type: "token", content: "Hi" }]);
  const m = buildStage({ agent: { slug: "x", name: "X" }, tools: [], skills, run, idleCaption: "" });
  assert.deepEqual(m.nodes.slice(1).map((n) => n.label), ["A", "B", "C"]);
  assert.ok(m.nodes.slice(1).every((n) => n.state === "idle"));
  assert.equal(m.nodes[0].state, "active");
});

test("after a failure the agent rests and the caption says what to do", () => {
  const run = play([{ type: "error", message: "boom" }]);
  const m = buildStage({ agent: { slug: "x", name: "X" }, tools, skills, run, idleCaption: "" });
  assert.equal(m.nodes[0].state, "idle");
  assert.match(m.caption, /try again below/);
});

test("chips fall back to the preview, then to the page address", () => {
  const run = play([
    { type: "tool_call", name: "fetch_url", arguments: { url: "https://docs.example.com/a" } },
    { type: "tool_result", name: "fetch_url", preview: "Some page text" },
  ]);
  assert.deepEqual(stepChips(run.steps[0]).map((c) => c.label), ["docs.example.com"]);
  const search = play([
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: '[{"title": "T", "url": "https://a.example.net/x", "snippet": "s"}, {"title": "U", "url": "https://b.exa' },
  ]);
  assert.equal(stepChips(search.steps[0])[0].label, "a.example.net");
});

test("table data becomes a row count chip", () => {
  const run = play([
    { type: "tool_call", name: "sql_query", arguments: {} },
    {
      type: "tool_result",
      name: "sql_query",
      preview: "",
      data: { kind: "table", columns: ["region", "revenue"], rows: [["N", 1]], row_count: 14, truncated: false },
    },
  ]);
  assert.equal(stepChips(run.steps[0])[0].label, "14 rows");
});

test("the story tells real steps in the past tense once they are done", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: { query: "ev" } },
    { type: "tool_result", name: "web_search", preview: "[]", data: links },
    { type: "tool_call", name: "fetch_url", arguments: { url: "https://www.heise.de/a" } },
    { type: "token", content: "x" },
  ]);
  const items = storyItems(run, "deep-research");
  assert.equal(items[0].text, "Searched the web for “ev”");
  assert.equal(items[0].tone, "done");
  assert.equal(items[0].at, "1.0 s");
  assert.match(items[0].detail ?? "", /^Found 2 results from/);
  assert.equal(items[1].text, "Reading heise.de/a");
  assert.equal(items[1].tone, "live");
  assert.equal(items[2].text, "Writing the answer");
});

test("saved runs show no times", () => {
  const run = play(
    [
      { type: "tool_call", name: "web_search", arguments: {} },
      { type: "tool_result", name: "web_search", preview: "x" },
    ],
    "history",
  );
  assert.equal(storyItems(run, "a")[0].at, undefined);
});

test("the summary strip counts what really happened", () => {
  const run = play([
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "" },
    { type: "tool_call", name: "web_search", arguments: {} },
    { type: "tool_result", name: "web_search", preview: "" },
    { type: "tool_call", name: "fetch_url", arguments: {} },
    { type: "tool_result", name: "fetch_url", preview: "" },
    { type: "token", content: "x" },
    { type: "done" },
  ]);
  assert.equal(summaryLine(run), "Searched the web twice, read 1 page, answered in 8.0 seconds");
  assert.equal(summaryLine(play([{ type: "token", content: "x" }, { type: "done" }])), "Answered in 2.0 seconds");
  const crm = play([
    { type: "tool_call", name: "push_to_crm", arguments: {} },
    { type: "tool_result", name: "push_to_crm", preview: "CRM is not configured (set HUBSPOT_ACCESS_TOKEN)." },
    { type: "token", content: "x" },
    { type: "done" },
  ]);
  assert.match(summaryLine(crm), /^Answered in [\d.]+ seconds\. The CRM is not connected here\.$/);
  assert.equal(summaryLine({ ...run, mode: "history" }), "Searched the web twice, read 1 page, answered");
});

test("durations are spoken, not abbreviated", () => {
  assert.equal(spokenDuration(14_600), "14.6 seconds");
  assert.equal(spokenDuration(9_640), "9.6 seconds");
  assert.equal(spokenDuration(65_000), "1 minute 5 seconds");
  assert.equal(stageCaption(beginRun("x"), "idle"), "Thinking about your request.");
});

test("the sample answer is the plain opening of a recording", () => {
  const rec = {
    prompt: "q",
    events: [
      { t_ms: 1, event: { type: "token", content: "## Summary\n\nThe **market** grew a lot in " } },
      { t_ms: 2, event: { type: "token", content: "2026, driven by [fast charging](https://a.example/x) and cheaper cars across Europe." } },
    ],
  };
  const out = excerptOf(rec, 80);
  assert.ok(out);
  assert.ok(!/[*#\[\]]/.test(out));
  assert.ok(out.endsWith("…"));
  assert.equal(excerptOf(null), null);
  assert.equal(excerptOf({ prompt: "q", events: [{ t_ms: 1, event: { type: "done" } }] }), null);
});
