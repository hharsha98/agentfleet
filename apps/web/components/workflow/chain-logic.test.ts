import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanupSentence, chainRounds, draftsLine, matchesQuery, previewCaptions, splitDrafts } from "./chain-logic";
import type { WorkflowGraph } from "./graph-model";

const step = (id: string, slug: string, y = 0) => ({
  id,
  agent_slug: slug,
  title: id,
  instruction: "",
  needs_approval: false,
  position: { x: 0, y },
});
const nameOf = (s: string) => s.toUpperCase();

const g: WorkflowGraph = {
  schema_version: 1,
  nodes: [step("a", "deep-research"), step("b", "market", 100), step("c", "writer")],
  edges: [
    { id: "e1", source: "a", target: "c" },
    { id: "e2", source: "b", target: "c" },
  ],
};

test("rounds put parallel steps together and number every step", () => {
  const rounds = chainRounds(g, { a: "collects facts", c: "writes it up" });
  assert.equal(rounds.length, 2);
  assert.deepEqual(rounds[0].map((s) => s.id), ["a", "b"]);
  assert.deepEqual(rounds.flat().map((s) => s.number), [1, 2, 3]);
  assert.equal(rounds[1][0].job, "writes it up");
});

test("captions name one step, or two that run together", () => {
  const caps = previewCaptions(chainRounds(g, { a: "collects facts", b: "scans the market", c: "writes it up" }), nameOf);
  assert.deepEqual(caps, [
    "1 and 2. At the same time: DEEP-RESEARCH collects facts, and MARKET scans the market",
    "3. WRITER writes it up",
  ]);
});

test("a loop still gives one round per step instead of nothing", () => {
  const loop: WorkflowGraph = {
    schema_version: 1,
    nodes: [step("a", "x"), step("b", "y")],
    edges: [
      { id: "1", source: "a", target: "b" },
      { id: "2", source: "b", target: "a" },
    ],
  };
  assert.equal(chainRounds(loop).length, 2);
});

test("empty drafts are split from real workflows", () => {
  const { real, empty } = splitDrafts([
    { id: "1", name: "A", node_count: 0 },
    { id: "2", name: "B", node_count: 3 },
  ]);
  assert.deepEqual(real.map((w) => w.id), ["2"]);
  assert.deepEqual(empty.map((w) => w.id), ["1"]);
});

test("search needs every word, ignoring case, in name or description", () => {
  assert.ok(matchesQuery({ name: "Verified explainer", description: "check a claim" }, "claim EXPLAINER"));
  assert.ok(!matchesQuery({ name: "Verified explainer" }, "sales"));
  assert.ok(matchesQuery({ name: "x" }, "   "));
});

test("the plain sentences", () => {
  assert.equal(draftsLine(1), "1 empty draft");
  assert.equal(draftsLine(14), "14 empty drafts");
  assert.equal(cleanupSentence({ deleted: 3, kept: 0 }), "Deleted 3 empty drafts.");
  assert.match(cleanupSentence({ deleted: 1, kept: 2 }), /2 could not be deleted, because they belong to the demo\.$/);
  assert.equal(cleanupSentence({ deleted: 0, kept: 0 }), "There was nothing to delete.");
});
