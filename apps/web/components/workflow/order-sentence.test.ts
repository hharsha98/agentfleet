import assert from "node:assert/strict";
import { test } from "node:test";

import { agentDisplayName } from "./format";
import { EMPTY_GRAPH, addStep, connect, type WorkflowGraph } from "./graph-model";
import { orderSentence } from "./order-sentence";

function build(): WorkflowGraph {
  let g = EMPTY_GRAPH;
  g = addStep(g, { agent_slug: "deep-research", title: "r" }, { id: "a" }).graph;
  g = addStep(g, { agent_slug: "market-intelligence", title: "m" }, { id: "b" }).graph;
  g = addStep(g, { agent_slug: "fact-checker", title: "f" }, { id: "c" }).graph;
  g = addStep(g, { agent_slug: "creative-writer", title: "w" }, { id: "d" }).graph;
  g = connect(g, "a", "c", "ac");
  g = connect(g, "b", "c", "bc");
  g = connect(g, "c", "d", "cd");
  return g;
}

test("the example from the design reads as one plain sentence", () => {
  assert.equal(
    orderSentence(build(), agentDisplayName),
    "First Deep Research and Market Intelligence work at the same time, then Fact Checker, then Creative Writer.",
  );
});

test("an empty workflow invites the first step", () => {
  assert.match(orderSentence(EMPTY_GRAPH, agentDisplayName), /^Add a step/);
});

test("one step says it runs alone", () => {
  const g = addStep(EMPTY_GRAPH, { agent_slug: "outreach", title: "o" }, { id: "a" }).graph;
  assert.equal(orderSentence(g, agentDisplayName), "Only Outreach runs, all on its own.");
});

test("a straight line of two", () => {
  let g = addStep(EMPTY_GRAPH, { agent_slug: "deep-research", title: "r" }, { id: "a" }).graph;
  g = addStep(g, { agent_slug: "creative-writer", title: "w" }, { id: "b", afterId: "a" }).graph;
  assert.equal(orderSentence(g, agentDisplayName), "First Deep Research, then Creative Writer.");
});

test("three at the same time in a later round, and the Oxford-free join", () => {
  let g = addStep(EMPTY_GRAPH, { agent_slug: "deep-research", title: "r" }, { id: "a" }).graph;
  for (const [id, slug] of [
    ["b", "sql-analytics"],
    ["c", "data-analyst"],
    ["d", "fact-checker"],
  ]) {
    g = addStep(g, { agent_slug: slug, title: id }, { id, afterId: "a" }).graph;
  }
  assert.equal(
    orderSentence(g, agentDisplayName),
    "First Deep Research, then SQL Analytics, Data Analyst and Fact Checker at the same time.",
  );
});

test("two steps of the same agent are told apart by their number", () => {
  let g = addStep(EMPTY_GRAPH, { agent_slug: "deep-research", title: "r" }, { id: "a" }).graph;
  g = addStep(g, { agent_slug: "deep-research", title: "r2" }, { id: "b", afterId: "a" }).graph;
  assert.equal(
    orderSentence(g, agentDisplayName),
    "First Deep Research (step 1), then Deep Research (step 2).",
  );
});

test("a loop is named as one and no order is invented", () => {
  let g = addStep(EMPTY_GRAPH, { agent_slug: "deep-research", title: "r" }, { id: "a" }).graph;
  g = addStep(g, { agent_slug: "creative-writer", title: "w" }, { id: "b", afterId: "a" }).graph;
  g = connect(g, "b", "a", "ba");
  assert.match(orderSentence(g, agentDisplayName), /in a loop/);
});
