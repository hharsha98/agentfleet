import assert from "node:assert/strict";
import { test } from "node:test";

import { runFailureMessage } from "./workflow-api";

test("busy, expired and missing workflows each get their own sentence", () => {
  assert.match(runFailureMessage(429), /busy right now/);
  assert.match(runFailureMessage(503), /Try again in a minute/);
  assert.match(runFailureMessage(401), /session has expired/);
  assert.match(runFailureMessage(404), /no longer exists/);
  assert.match(runFailureMessage(null), /Couldn't reach/);
});

test("the API's own message wins for a rejected graph (a loop, for example)", () => {
  assert.equal(
    runFailureMessage(422, "  Cycle detected among steps  "),
    "Cycle detected among steps",
  );
});

test("an unknown failure still says something useful and never contains a dash", () => {
  const message = runFailureMessage(500);
  assert.match(message, /error 500/);
  for (const s of [runFailureMessage(429), runFailureMessage(null), message]) {
    assert.ok(!s.includes("\u2014"));
  }
});

import { findExampleCopy } from "./workflow-api";

const EX = {
  name: "Demo flow",
  graph: {
    nodes: [
      { id: "a", agent_slug: "x" },
      { id: "b", agent_slug: "y" },
    ],
    edges: [{ source: "a", target: "b" }],
  },
};

test("an example with a same-name, same-graph copy reuses it (newest first)", () => {
  const saved = [
    { id: "new", name: "Demo flow" },
    { id: "old", name: "Demo flow" },
  ];
  const graphs = { new: { ...EX.graph, nodes: [...EX.graph.nodes].reverse() }, old: EX.graph };
  assert.equal(findExampleCopy(EX, saved, graphs), "new");
});

test("a same-name workflow with a different graph is not a copy", () => {
  const saved = [{ id: "mine", name: "Demo flow" }];
  const other = { nodes: [{ id: "a", agent_slug: "z" }], edges: [] };
  assert.equal(findExampleCopy(EX, saved, { mine: other }), null);
});

test("an unknown graph matches on name alone, and no name means no copy", () => {
  assert.equal(findExampleCopy(EX, [{ id: "q", name: "Demo flow" }], {}), "q");
  assert.equal(findExampleCopy(EX, [{ id: "q", name: "Other" }], {}), null);
  assert.equal(findExampleCopy(EX, [], {}), null);
});
