import assert from "node:assert/strict";
import { test } from "node:test";

import { AGENT_VISUALS } from "@/components/agent-visual";
import { STEP_H, STEP_W, orderSteps, readGraph } from "@/components/workflow/graph-model";

import { WORKFLOW_EXAMPLES } from "./workflow-examples";

const ID = /^[A-Za-z0-9_-]{1,64}$/;

test("every example only uses built-in agents, valid ids, real instructions and known links", () => {
  for (const ex of WORKFLOW_EXAMPLES) {
    const ids = new Set(ex.graph.nodes.map((n) => n.id));
    assert.equal(ids.size, ex.graph.nodes.length, ex.id);
    for (const n of ex.graph.nodes) {
      assert.ok(AGENT_VISUALS[n.agent_slug], `${ex.id}: ${n.agent_slug}`);
      assert.match(n.id, ID);
      assert.ok(n.instruction.trim().length > 20, `${ex.id}: ${n.id}`);
    }
    const pairs = new Set<string>();
    for (const e of ex.graph.edges) {
      assert.match(e.id, ID);
      assert.ok(ids.has(e.source) && ids.has(e.target), `${ex.id}: ${e.id}`);
      const key = `${e.source}>${e.target}`;
      assert.ok(!pairs.has(key), `${ex.id}: duplicate ${key}`);
      pairs.add(key);
    }
    assert.equal(orderSteps(readGraph(ex.graph)).hasLoop, false, ex.id);
  }
});

test("every step has a short plain job, and no step sits on top of another", () => {
  for (const ex of WORKFLOW_EXAMPLES) {
    for (const n of ex.graph.nodes) {
      assert.ok(ex.jobs[n.id] && ex.jobs[n.id].length < 40, `${ex.id}: ${n.id}`);
    }
    assert.equal(Object.keys(ex.jobs).length, ex.graph.nodes.length, ex.id);
    for (const a of ex.graph.nodes) {
      for (const b of ex.graph.nodes) {
        if (a === b) continue;
        const apart = Math.abs(a.position.x - b.position.x) >= STEP_W || Math.abs(a.position.y - b.position.y) >= STEP_H;
        assert.ok(apart, `${ex.id}: ${a.id} overlaps ${b.id}`);
      }
    }
  }
});

test("promises read as plain sentences", () => {
  for (const ex of WORKFLOW_EXAMPLES) {
    assert.ok(ex.promise.endsWith("."), ex.id);
    assert.doesNotMatch(ex.promise, /wave|agent_slug|—|→/i, ex.id);
  }
});
