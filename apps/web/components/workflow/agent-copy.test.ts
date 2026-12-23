import assert from "node:assert/strict";
import { test } from "node:test";

import { AGENT_VISUALS } from "@/components/agent-visual";

import { agentName, agentPromise, filterPicker, firstSentence, orderForPicker, suggestionsFor, usuallyNext, type PickerAgent } from "./agent-copy";

const agents: PickerAgent[] = [
  { id: "1", slug: "deep-research", name: "Deep Research", description: "Researches.", is_builtin: true },
  { id: "2", slug: "fact-checker", name: "Fact Checker", description: "Checks.", is_builtin: true },
  { id: "3", slug: "my-bot", name: "My Bot", description: "Helps with tax questions. Very patient.", is_builtin: false },
];

test("every built-in agent has a promise and three suggestions", () => {
  for (const slug of Object.keys(AGENT_VISUALS)) {
    const promise = agentPromise({ slug, description: "" });
    assert.ok(promise.length > 10 && promise !== "One of your own agents.", slug);
    assert.equal(suggestionsFor(slug).length, 3, slug);
  }
});

test("a custom agent promises the first sentence of its description", () => {
  assert.equal(agentPromise(agents[2]), "Helps with tax questions.");
  assert.equal(agentPromise({ slug: "x", description: "" }), "One of your own agents.");
});

test("long descriptions are cut at a word", () => {
  const out = firstSentence("word ".repeat(40), 40);
  assert.ok(out.endsWith("…"));
  assert.ok(out.length <= 41);
  assert.equal(firstSentence("   "), "");
});

test("unknown agents get generic suggestions", () => {
  assert.equal(suggestionsFor("my-bot").length, 3);
});

test("names come from the list first, then from the slug", () => {
  assert.equal(agentName("my-bot", agents), "My Bot");
  assert.equal(agentName("sql-analytics", agents), "SQL Analytics");
});

test("the picker filters by words in any order, and by group", () => {
  assert.deepEqual(filterPicker(agents, "", "all").length, 3);
  assert.deepEqual(
    filterPicker(agents, "live web", "all").map((a) => a.slug),
    ["deep-research"],
  );
  assert.deepEqual(
    filterPicker(agents, "", "yours").map((a) => a.slug),
    ["my-bot"],
  );
  assert.deepEqual(
    filterPicker(agents, "", "ready").map((a) => a.slug),
    ["deep-research", "fact-checker"],
  );
  assert.equal(filterPicker(agents, "zzz", "all").length, 0);
});

test("the picker puts the most useful agents first and the usual next one on top", () => {
  const list = ["clinical-research", "code-reviewer", "creative-writer", "deep-research", "fact-checker", "zeta"].map((slug) => ({ slug }));
  assert.deepEqual(orderForPicker(list).slice(0, 3).map((a) => a.slug), ["deep-research", "creative-writer", "fact-checker"]);
  assert.equal(orderForPicker(list, "deep-research")[0].slug, "fact-checker");
  assert.equal(usuallyNext("fact-checker"), "creative-writer");
  assert.equal(usuallyNext("nobody"), null);
});
