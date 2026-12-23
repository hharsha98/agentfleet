import assert from "node:assert/strict";
import test from "node:test";

import {
  agentLine,
  chatTitle,
  filterChats,
  groupByDay,
  clampPrompt,
  MAX_PROMPT_CHARS,
  textLink,
  composerState,
  filterAgents,
  groupAgents,
  pickInitialAgent,
  queryValue,
  shouldSubmitOnEnter,
} from "./logic";

const agents = [
  { id: "1", slug: "orchestrator", name: "Orchestrator", description: "x" },
  { id: "2", slug: "deep-research", name: "Deep Research", description: "x" },
  { id: "3", slug: "creative-writer", name: "Creative Writer", description: "x" },
  { id: "4", slug: "my-bot", name: "My Bot", description: "Answers questions about my shop." },
  { id: "5", slug: "fact-checker", name: "Fact Checker", description: "x" },
];

test("agents are grouped in a fixed order with custom agents last", () => {
  const groups = groupAgents(agents);
  assert.deepEqual(
    groups.map((g) => g.group),
    ["Research", "Writing", "Operations", "Made in the builder"],
  );
  assert.deepEqual(
    groups[0].agents.map((a) => a.slug),
    ["deep-research", "fact-checker"],
  );
  assert.deepEqual(groups[3].agents.map((a) => a.slug), ["my-bot"]);
});

test("empty groups are left out and an empty list gives no groups", () => {
  assert.deepEqual(groupAgents([]), []);
  assert.equal(groupAgents([agents[0]]).length, 1);
});

test("search matches name, description and group, every word must match", () => {
  assert.deepEqual(filterAgents(agents, "writer").map((a) => a.slug), ["creative-writer"]);
  assert.deepEqual(filterAgents(agents, "research").map((a) => a.slug), ["deep-research", "fact-checker"]);
  assert.deepEqual(filterAgents(agents, "shop").map((a) => a.slug), ["my-bot"]);
  assert.deepEqual(filterAgents(agents, "deep web").map((a) => a.slug), ["deep-research"]);
  assert.equal(filterAgents(agents, "zzzz").length, 0);
  assert.equal(filterAgents(agents, "   ").length, agents.length);
});

test("built-in agents show their curated line, custom ones their own description", () => {
  assert.match(agentLine({ slug: "deep-research" }), /live web/);
  assert.equal(agentLine({ slug: "my-bot", description: "Answers questions about my shop." }), "Answers questions about my shop.");
  assert.ok(agentLine({ slug: "my-bot", description: "" }).length > 0);
});

test("the link picks its agent, and no link opens Deep Research, else the first", () => {
  assert.equal(pickInitialAgent(agents, "creative-writer")?.id, "3");
  assert.equal(pickInitialAgent(agents, "nope")?.id, "1");
  assert.equal(pickInitialAgent(agents, null)?.id, "2");
  assert.equal(pickInitialAgent(agents.filter((a) => a.slug !== "deep-research"), null)?.id, "1");
  assert.equal(pickInitialAgent([], "x"), null);
});

test("the prompt in the link is read safely and clamped", () => {
  assert.equal(queryValue("hello"), "hello");
  assert.equal(queryValue(["a", "b"]), "a");
  assert.equal(queryValue(undefined), "");
  assert.equal(clampPrompt("x".repeat(5000)).length, 2000);
});

test("the composer says why Send is off", () => {
  assert.equal(composerState({ hasAgent: true, streaming: false, text: "hi" }).canSend, true);
  assert.match(composerState({ hasAgent: false, streaming: false, text: "hi" }).reason ?? "", /agent/);
  assert.match(composerState({ hasAgent: true, streaming: true, text: "hi" }).reason ?? "", /answering/);
  assert.match(composerState({ hasAgent: true, streaming: false, text: "  " }).reason ?? "", /Type/);
});

test("Enter sends, Shift+Enter does not, IME confirmation does not", () => {
  assert.equal(shouldSubmitOnEnter({ key: "Enter", shiftKey: false }), true);
  assert.equal(shouldSubmitOnEnter({ key: "Enter", shiftKey: true }), false);
  assert.equal(shouldSubmitOnEnter({ key: "Enter", shiftKey: false, isComposing: true }), false);
  assert.equal(shouldSubmitOnEnter({ key: "a", shiftKey: false }), false);
});

test("chat titles are short and plain", () => {
  assert.equal(chatTitle({ preview: "[demo] Hello there" }), "Hello there");
  assert.equal(chatTitle({}), "Untitled chat");
  assert.ok(chatTitle({ preview: "word ".repeat(40) }).length <= 52);
});

test("chats group into today, yesterday and earlier", () => {
  const now = new Date(2026, 11, 22, 15, 0, 0).getTime();
  const iso = (d: Date) => d.toISOString();
  const groups = groupByDay(
    [
      { created_at: iso(new Date(2026, 11, 22, 9, 0)) },
      { created_at: iso(new Date(2026, 11, 21, 20, 0)) },
      { created_at: iso(new Date(2026, 11, 1, 20, 0)) },
    ],
    now,
  );
  assert.deepEqual(groups.map((g) => g.label), ["Today", "Yesterday", "Earlier"]);
  assert.deepEqual(groupByDay([], now), []);
});

test("search in the chat list", () => {
  const list = [{ preview: "Check the moon claim" }, { preview: "Plan a launch" }];
  assert.equal(filterChats(list, "launch").length, 1);
  assert.equal(filterChats(list, "  ").length, 2);
});

test("a link with typed text survives half an emoji at the cut", () => {
  const typed = `${"a".repeat(1999)}😀tail`;
  const href = textLink("/documents", "ask", typed, 2000);
  assert.ok(href.startsWith("/documents?ask=aaa"));
  assert.doesNotThrow(() => decodeURIComponent(href.split("=")[1]));
  assert.equal(textLink("/chat", "prompt", "hello world", 50), "/chat?prompt=hello%20world");
  assert.equal(clampPrompt(`${"a".repeat(MAX_PROMPT_CHARS - 1)}😀`).endsWith("😀"), false);
});
