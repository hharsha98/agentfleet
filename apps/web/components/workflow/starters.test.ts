import assert from "node:assert/strict";
import { test } from "node:test";

import { orderSteps } from "./graph-model";
import { buildStarter, STARTERS } from "./starters";

const all = ["deep-research", "fact-checker", "creative-writer", "competitor-monitor", "market-intelligence"];

test("research, check, write is a straight line of three", () => {
  const g = buildStarter(STARTERS[0], all);
  assert.equal(g.nodes.length, 3);
  assert.equal(g.edges.length, 2);
  assert.deepEqual(
    orderSteps(g).rounds.map((r) => r.length),
    [1, 1, 1],
  );
});

test("watch a competitor starts with two steps side by side", () => {
  const g = buildStarter(STARTERS[1], all);
  assert.deepEqual(
    orderSteps(g).rounds.map((r) => r.length),
    [2, 1],
  );
  assert.equal(g.edges.length, 2);
});

test("a missing agent drops its step and the links that would have touched it", () => {
  const g = buildStarter(STARTERS[0], ["deep-research", "creative-writer"]);
  assert.equal(g.nodes.length, 2);
  assert.equal(g.edges.length, 0);
});

test("the one-step starter is empty and ids are valid for the server", () => {
  assert.equal(buildStarter(STARTERS[2], all).nodes.length, 0);
  for (const s of STARTERS) {
    const g = buildStarter(s, all);
    for (const n of g.nodes) assert.match(n.id, /^[A-Za-z0-9_-]{1,64}$/);
    for (const e of g.edges) assert.match(e.id, /^[A-Za-z0-9_-]{1,64}$/);
  }
});
