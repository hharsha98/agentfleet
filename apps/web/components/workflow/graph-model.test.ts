import assert from "node:assert/strict";
import { test } from "node:test";

import {
  COL,
  EMPTY_GRAPH,
  MAX_EDGES,
  MAX_NODES,
  ROW,
  STEP_H,
  addStep,
  canConnect,
  connect,
  descendantsOf,
  disconnect,
  firstLine,
  inputsOf,
  moveSteps,
  orderSteps,
  patchStep,
  placeStep,
  readGraph,
  removeSteps,
  setInput,
  openBlanks,
  structureKey,
  swapStepContent,
  tidy,
  toApiGraph,
  wouldLoop,
  type WorkflowGraph,
} from "./graph-model";

function chain(): WorkflowGraph {
  let g = EMPTY_GRAPH;
  g = addStep(g, { agent_slug: "deep-research", title: "Research" }, { id: "a" }).graph;
  g = addStep(g, { agent_slug: "fact-checker", title: "Check" }, { id: "b", afterId: "a", edgeId: "ab" }).graph;
  g = addStep(g, { agent_slug: "creative-writer", title: "Write" }, { id: "c", afterId: "b", edgeId: "bc" }).graph;
  return g;
}

test("adding a step after another one places it to the right and links it", () => {
  const g = chain();
  assert.equal(g.nodes.length, 3);
  assert.deepEqual(g.nodes[1].position, { x: COL, y: 0 });
  assert.deepEqual(g.nodes[2].position, { x: COL * 2, y: 0 });
  assert.deepEqual(
    g.edges.map((e) => [e.source, e.target]),
    [
      ["a", "b"],
      ["b", "c"],
    ],
  );
});

test("a second step after the same one stands under the first, not on top of it", () => {
  const g = addStep(chain(), { agent_slug: "outreach", title: "Mail" }, { id: "d", afterId: "a", edgeId: "ad" }).graph;
  const d = g.nodes.find((n) => n.id === "d");
  assert.deepEqual(d?.position, { x: COL, y: ROW });
  assert.deepEqual(inputsOf(g, "d"), ["a"]);
});

test("with nothing selected a new step starts a new line in the left column", () => {
  const g = addStep(chain(), { agent_slug: "outreach", title: "Mail" }, { id: "d" }).graph;
  assert.deepEqual(g.nodes[3].position, { x: 0, y: ROW });
  assert.equal(g.edges.length, 2);
});

test("a drop point puts the step exactly there, centred on the pointer's height", () => {
  assert.deepEqual(placeStep(chain(), "a", { x: 500, y: 400 }), { x: 500, y: 400 - STEP_H / 2 });
});

test("an unknown 'after' step adds an unlinked step", () => {
  const { graph } = addStep(EMPTY_GRAPH, { agent_slug: "x", title: "X" }, { afterId: "nope", id: "n1" });
  assert.equal(graph.edges.length, 0);
});

test("the step limit stops further adds and reports no id", () => {
  let g = EMPTY_GRAPH;
  for (let i = 0; i < MAX_NODES; i++) g = addStep(g, { agent_slug: "x", title: "X" }, { id: `n${i}` }).graph;
  const res = addStep(g, { agent_slug: "x", title: "X" });
  assert.equal(res.id, null);
  assert.equal(res.graph, g);
});

test("links refuse self, duplicates, unknown steps and anything over the limit", () => {
  const g = chain();
  assert.equal(canConnect(g, "a", "a"), false);
  assert.equal(canConnect(g, "a", "b"), false);
  assert.equal(canConnect(g, "a", "zzz"), false);
  assert.equal(canConnect(g, "a", "c"), true);
  assert.equal(connect(g, "a", "b"), g);
  const crowded: WorkflowGraph = {
    ...g,
    edges: Array.from({ length: MAX_EDGES }, (_, i) => ({ id: `e${i}`, source: "a", target: "c" })),
  };
  assert.equal(canConnect(crowded, "b", "a"), false);
});

test("removing a step also removes every link that touched it", () => {
  const g = removeSteps(chain(), ["b"]);
  assert.deepEqual(
    g.nodes.map((n) => n.id),
    ["a", "c"],
  );
  assert.equal(g.edges.length, 0);
  const same = chain();
  assert.equal(removeSteps(same, ["nope"]), same);
});

test("turning 'uses results from' on and off adds and removes the link", () => {
  const g = chain();
  const on = setInput(g, "c", "a", true);
  assert.deepEqual(inputsOf(on, "c").sort(), ["a", "b"]);
  const off = setInput(on, "c", "a", false);
  assert.deepEqual(inputsOf(off, "c"), ["b"]);
  assert.equal(setInput(g, "c", "b", true), g);
  assert.equal(disconnect(g, []), g);
});

test("loop detection sees direct and long loops", () => {
  const g = chain();
  assert.equal(wouldLoop(g, "c", "a"), true);
  assert.equal(wouldLoop(g, "b", "a"), true);
  assert.equal(wouldLoop(g, "a", "c"), false);
  assert.equal(wouldLoop(g, "a", "a"), true);
  assert.deepEqual([...descendantsOf(g, "a")].sort(), ["b", "c"]);
});

test("patching to the same values returns the same graph", () => {
  const g = chain();
  assert.equal(patchStep(g, "a", { instruction: "" }), g);
  assert.equal(patchStep(g, "zzz", { instruction: "x" }), g);
  const next = patchStep(g, "a", { instruction: "Find facts" });
  assert.notEqual(next, g);
  assert.equal(next.nodes[0].instruction, "Find facts");
  assert.equal(g.nodes[0].instruction, "");
});

test("moving to the same place is not a change", () => {
  const g = chain();
  assert.equal(moveSteps(g, { a: { x: 0, y: 0 } }), g);
  assert.deepEqual(moveSteps(g, { a: { x: 10.4, y: 5 } }).nodes[0].position, { x: 10, y: 5 });
});

test("swapping content keeps places and links where they were", () => {
  const g = patchStep(chain(), "a", { instruction: "first" });
  const s = swapStepContent(g, "a", "b");
  assert.equal(s.nodes[0].agent_slug, "fact-checker");
  assert.equal(s.nodes[1].agent_slug, "deep-research");
  assert.equal(s.nodes[1].instruction, "first");
  assert.deepEqual(s.nodes[0].position, g.nodes[0].position);
  assert.equal(s.edges, g.edges);
});

test("order: parallel steps share a round and numbers follow the rounds", () => {
  let g = chain();
  g = addStep(g, { agent_slug: "outreach", title: "Mail" }, { id: "d", afterId: "a", edgeId: "ad" }).graph;
  g = connect(g, "d", "c", "dc");
  const order = orderSteps(g);
  assert.equal(order.hasLoop, false);
  assert.deepEqual(
    order.rounds.map((r) => r.map((n) => n.id)),
    [["a"], ["b", "d"], ["c"]],
  );
  assert.deepEqual(order.numberById, { a: 1, b: 2, d: 3, c: 4 });
});

test("order: a loop has no rounds and is reported", () => {
  const g = connect(chain(), "c", "a", "ca");
  const order = orderSteps(g);
  assert.equal(order.hasLoop, true);
  assert.equal(order.rounds.length, 0);
  assert.equal(order.steps.length, 3);
});

test("tidy puts each round in its own column, centred, and never into negative space", () => {
  let g = chain();
  g = addStep(g, { agent_slug: "outreach", title: "Mail" }, { id: "d", afterId: "a", edgeId: "ad" }).graph;
  g = moveSteps(g, { a: { x: 900, y: 700 }, b: { x: 5, y: 5 } });
  const res = tidy(g);
  assert.equal(res.ok, true);
  const pos = Object.fromEntries(res.graph.nodes.map((n) => [n.id, n.position]));
  assert.equal(pos.a.x, 0);
  assert.equal(pos.b.x, COL);
  assert.equal(pos.d.x, COL);
  assert.ok(Math.abs(pos.b.y - pos.d.y) === ROW);
  for (const n of res.graph.nodes) assert.ok(n.position.y >= 0 && n.position.x >= 0);
});

test("tidy leaves a looping graph alone", () => {
  const g = connect(chain(), "c", "a", "ca");
  const res = tidy(g);
  assert.equal(res.ok, false);
  assert.equal(res.graph, g);
});

test("saving fills an empty name with the agent's name and keeps ids and links", () => {
  const g = patchStep(chain(), "a", { title: "   " });
  const api = toApiGraph(g, (slug) => `Agent ${slug}`);
  assert.equal(api.nodes[0].title, "Agent deep-research");
  assert.equal(api.nodes[1].title, "Check");
  assert.deepEqual(api.edges, g.edges);
});

test("the structure key ignores places but sees instructions and links", () => {
  const g = chain();
  assert.equal(structureKey(g), structureKey(moveSteps(g, { a: { x: 50, y: 50 } })));
  assert.notEqual(structureKey(g), structureKey(patchStep(g, "a", { instruction: "x" })));
  assert.notEqual(structureKey(g), structureKey(connect(g, "a", "c", "ac")));
});

test("blanks that still need words are found once, links and sources are left alone", () => {
  let g = patchStep(chain(), "a", { instruction: "Find news about [competitor]. See [the site](https://example.com) and [1]." });
  g = patchStep(g, "b", { instruction: "Compare [competitor] with [your product]." });
  assert.deepEqual(openBlanks(g), [
    { text: "[competitor]", stepId: "a" },
    { text: "[your product]", stepId: "b" },
  ]);
  assert.deepEqual(openBlanks({ nodes: [] }), []);
});

test("first line skips blank lines and trims", () => {
  assert.equal(firstLine("\n  \n  Find the facts  \nthen more"), "Find the facts");
  assert.equal(firstLine(""), "");
});

test("reading a graph from the server survives missing pieces", () => {
  const g = readGraph({ nodes: [{ id: "a" }, { nope: 1 }], edges: [{ id: "e", source: "a" }, { id: "e2", source: "a", target: "a" }] });
  assert.equal(g.nodes.length, 1);
  assert.equal(g.nodes[0].agent_slug, "");
  assert.deepEqual(g.nodes[0].position, { x: 0, y: 0 });
  assert.equal(g.edges.length, 1);
  assert.equal(readGraph(null).nodes.length, 0);
});
