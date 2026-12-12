import assert from "node:assert/strict";
import { test } from "node:test";

import { WORKFLOW_EXAMPLES } from "../../lib/workflow-examples";
import { MINI_NODE_H, MINI_PAD, layoutMiniGraph } from "./mini-graph-logic";

test("a straight line puts one step in each column", () => {
  const g = layoutMiniGraph(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
    ],
  );
  assert.equal(g.waveCount, 3);
  assert.deepEqual(g.nodes.map((n) => n.wave), [0, 1, 2]);
  assert.equal(new Set(g.nodes.map((n) => n.y)).size, 1);
  assert.equal(g.edges.length, 2);
  assert.ok(g.width > 0 && g.height === MINI_NODE_H + MINI_PAD * 2);
});

test("a fan-in stacks parallel steps and centres the join", () => {
  const g = layoutMiniGraph(
    [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "join" }],
    [
      { source: "a", target: "join" },
      { source: "b", target: "join" },
      { source: "c", target: "join" },
    ],
  );
  assert.equal(g.waveCount, 2);
  const join = g.nodes.find((n) => n.id === "join");
  const ys = g.nodes.filter((n) => n.id !== "join").map((n) => n.y);
  assert.ok(join);
  assert.equal(join.y, ys[1], "the join sits level with the middle input");
});

test("a loop is reported and nothing throws", () => {
  const g = layoutMiniGraph(
    [{ id: "a" }, { id: "b" }],
    [
      { source: "a", target: "b" },
      { source: "b", target: "a" },
    ],
  );
  assert.equal(g.hasCycle, true);
  assert.equal(g.waveCount, 0);
  assert.equal(g.nodes.length, 2);
});

test("odd data is skipped, not fatal", () => {
  const g = layoutMiniGraph(
    [{ id: "a" }, { id: "a" }, { id: "b" }, null as unknown as { id: string }],
    [
      { source: "a", target: "missing" },
      { source: "a", target: "b" },
      { source: "a", target: "b" },
      { source: "a", target: "a" },
    ],
  );
  assert.equal(g.nodes.length, 2);
  assert.equal(g.edges.length, 1);
  assert.deepEqual(layoutMiniGraph([], []).nodes, []);
  assert.equal(layoutMiniGraph(undefined as never, undefined as never).width, 0);
});

test("every curated example lays out with all its steps and links", () => {
  for (const ex of WORKFLOW_EXAMPLES) {
    const g = layoutMiniGraph(ex.graph.nodes, ex.graph.edges);
    assert.equal(g.nodes.length, ex.graph.nodes.length, ex.id);
    assert.equal(g.edges.length, ex.graph.edges.length, ex.id);
    assert.equal(g.hasCycle, false, ex.id);
  }
});

test("the approval flag carries through", () => {
  const g = layoutMiniGraph([{ id: "a", needs_approval: true }, { id: "b" }], []);
  assert.deepEqual(g.nodes.map((n) => n.needsApproval), [true, false]);
});
