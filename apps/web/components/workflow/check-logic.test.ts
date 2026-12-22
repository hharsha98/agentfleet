import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyCheck, ringReasons, summarizeCheck } from "./check-logic";
import { EMPTY_GRAPH, addStep, connect } from "./graph-model";

const graph = (() => {
  let g = addStep(EMPTY_GRAPH, { agent_slug: "deep-research", title: "r" }, { id: "a" }).graph;
  g = addStep(g, { agent_slug: "creative-writer", title: "w" }, { id: "b", afterId: "a" }).graph;
  return connect(g, "b", "a", "ba");
})();

test("a clean check says how many steps and rounds, and counts tips", () => {
  const ok = {
    ok: true,
    errors: [],
    warnings: [{ code: "empty_instruction", message: "m", node_ids: ["b"] }],
    tasks: [{}, {}],
    estimated_waves: 2,
  };
  const res = summarizeCheck(ok, graph);
  assert.equal(res.ok, true);
  assert.equal(res.headline, "All good. 2 steps in 2 rounds. 1 tip below.");
  assert.equal(res.items[0].tone, "tip");
  assert.equal(res.items[0].where, "Step 2");
  assert.deepEqual(ringReasons(res), {});
});

test("a problem is listed first, names its steps by number and rings them", () => {
  const bad = {
    ok: false,
    errors: [{ code: "cycle", message: "m", node_ids: ["b", "a", "gone"] }],
    warnings: [{ code: "orphan_node", message: "m", node_ids: ["a"] }],
    tasks: [],
    estimated_waves: 0,
  };
  const res = summarizeCheck(bad, graph);
  assert.equal(res.ok, false);
  assert.equal(res.headline, "1 thing to fix before this can run.");
  assert.equal(res.items[0].tone, "problem");
  assert.equal(res.items[0].where, "Step 1, Step 2");
  assert.deepEqual(res.items[0].nodeIds, ["b", "a"]);
  assert.deepEqual(Object.keys(ringReasons(res)).sort(), ["a", "b"]);
  assert.match(ringReasons(res).a, /loop/);
});

test("no code ever reaches the sentence", () => {
  const res = summarizeCheck(
    { ok: false, errors: [{ code: "cycle", message: "m", node_ids: [] }], warnings: [], tasks: [], estimated_waves: 0 },
    graph,
  );
  assert.doesNotMatch(res.items.map((i) => `${i.sentence} ${i.fix}`).join(" "), /cycle|_/);
});

test("an empty workflow is answered locally", () => {
  const res = emptyCheck();
  assert.equal(res.ok, false);
  assert.match(res.items[0].sentence, /no steps/);
  assert.equal(res.items[0].where, "");
});

test("an unknown code still gives a readable item", () => {
  const res = summarizeCheck(
    { ok: false, errors: [{ code: "brand_new", message: "m", node_ids: [] }], warnings: [], tasks: [], estimated_waves: 0 },
    graph,
  );
  assert.ok(res.items[0].sentence.length > 10);
});
