import assert from "node:assert/strict";
import test from "node:test";

import { chooseSides, curveBetween } from "./edge-geometry";
import { flowWaves, layoutDiagram, nodeSize, wrapLabel, type Layout } from "./layout-diagram";
import { parseMermaid } from "./parse-mermaid";

function laid(src: string): Layout {
  const r = parseMermaid(src);
  assert.ok(r.ok);
  return layoutDiagram(r.diagram);
}

function overlaps(a: Layout["nodes"][number], b: Layout["nodes"][number]): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function noOverlap(l: Layout) {
  for (let i = 0; i < l.nodes.length; i++) {
    for (let j = i + 1; j < l.nodes.length; j++) {
      assert.ok(!overlaps(l.nodes[i], l.nodes[j]), `${l.nodes[i].id} overlaps ${l.nodes[j].id}`);
    }
  }
}

const SYSTEM = `flowchart TD
  U[Driver app] --> G[API gateway]
  G --> A[Auth]
  G --> S[Chat service]
  S --> L[(LLM provider)]
  S --> C[(Cache)]
  S --> D[(Database)]
  A --> D
  S --> Q[Message queue]
  Q --> W[Worker]
  W --> D`;

test("a top-down flow puts parents above children", () => {
  const l = laid(SYSTEM);
  const y = Object.fromEntries(l.nodes.map((n) => [n.id, n.y]));
  for (const e of l.edges) assert.ok(y[e.from] < y[e.to], `${e.from} should be above ${e.to}`);
  noOverlap(l);
});

test("left to right puts parents left of children", () => {
  const l = laid(SYSTEM.replace("flowchart TD", "flowchart LR"));
  const x = Object.fromEntries(l.nodes.map((n) => [n.id, n.x]));
  for (const e of l.edges) assert.ok(x[e.from] < x[e.to]);
  noOverlap(l);
});

test("bottom to top and right to left run the other way", () => {
  const bt = laid("flowchart BT\nA-->B-->C");
  const y = Object.fromEntries(bt.nodes.map((n) => [n.id, n.y]));
  assert.ok(y.A > y.B && y.B > y.C);
  const rl = laid("flowchart RL\nA-->B-->C");
  const x = Object.fromEntries(rl.nodes.map((n) => [n.id, n.x]));
  assert.ok(x.A > x.B && x.B > x.C);
});

test("cycles do not break the layout", () => {
  const l = laid("flowchart TD\nA-->B\nB-->C\nC-->A\nC-->D");
  assert.equal(l.nodes.length, 4);
  noOverlap(l);
  for (const n of l.nodes) assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
});

test("a node linked to itself, and links to unknown nodes, are harmless", () => {
  const l = laid("flowchart TD\nA-->A\nA-->B");
  noOverlap(l);
});

test("long links get room: the nodes in between do not sit on the straight line", () => {
  const l = laid("flowchart TD\nA-->B-->C-->D\nA-->D");
  noOverlap(l);
  const a = l.nodes.find((n) => n.id === "A");
  const d = l.nodes.find((n) => n.id === "D");
  assert.ok(a && d && d.y > a.y);
});

test("siblings stand side by side without overlapping", () => {
  const l = laid("flowchart TD\nR-->A\nR-->B\nR-->C\nR-->D\nR-->E");
  noOverlap(l);
  const ys = new Set(l.nodes.filter((n) => n.id !== "R").map((n) => n.y));
  assert.equal(ys.size, 1);
});

test("subgraph boxes contain their members and stay apart", () => {
  const l = laid(
    [
      "flowchart TB",
      "subgraph one [Front]",
      "A[Web]",
      "B[Phone]",
      "end",
      "subgraph two [Back]",
      "C[API]",
      "D[(DB)]",
      "end",
      "A --> C",
      "B --> C",
      "C --> D",
    ].join("\n"),
  );
  assert.equal(l.groups.length, 2);
  for (const g of l.groups) {
    const members = l.nodes.filter((n) => n.group === g.id);
    assert.ok(members.length > 0);
    for (const m of members) {
      assert.ok(m.x >= g.x && m.y >= g.y && m.x + m.w <= g.x + g.w && m.y + m.h <= g.y + g.h, `${m.id} inside ${g.id}`);
    }
  }
  const [g1, g2] = l.groups;
  const apart = g1.x + g1.w <= g2.x || g2.x + g2.w <= g1.x || g1.y + g1.h <= g2.y || g2.y + g2.h <= g1.y;
  assert.ok(apart, "groups overlap");
});

test("everything sits inside the reported size", () => {
  const l = laid(SYSTEM);
  for (const n of l.nodes) {
    assert.ok(n.x >= 0 && n.y >= 0 && n.x + n.w <= l.width && n.y + n.h <= l.height);
  }
});

test("the same input gives the same picture", () => {
  assert.deepEqual(laid(SYSTEM), laid(SYSTEM));
});

test("nodes disconnected from everything still get a place", () => {
  const l = laid("flowchart TD\nA-->B\nC\nD");
  assert.equal(l.nodes.length, 4);
  noOverlap(l);
});

test("labels wrap at word boundaries and size follows the text", () => {
  assert.deepEqual(wrapLabel("A very long label that needs wrapping", 16), ["A very long", "label that needs", "wrapping"]);
  const small = laid("flowchart TD\nA[Hi]");
  const big = laid("flowchart TD\nA[A rather long name for one box]");
  assert.ok(big.nodes[0].w > small.nodes[0].w);
  assert.ok(big.nodes[0].h > small.nodes[0].h);
});

test("links leave and enter on facing sides", () => {
  const l = laid("flowchart TD\nA-->B");
  assert.deepEqual([l.edges[0].sourceSide, l.edges[0].targetSide], ["bottom", "top"]);
  const h = laid("flowchart LR\nA-->B");
  assert.deepEqual([h.edges[0].sourceSide, h.edges[0].targetSide], ["right", "left"]);
  const a = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepEqual(chooseSides(a, { x: 300, y: 0, w: 100, h: 50 }, "TB"), ["right", "left"]);
  assert.deepEqual(chooseSides(a, { x: 0, y: -200, w: 100, h: 50 }, "TB"), ["top", "bottom"]);
});

test("a curve starts and ends where asked", () => {
  const c = curveBetween({ x: 0, y: 0 }, "bottom", { x: 0, y: 100 }, "top");
  assert.match(c.d, /^M 0,0 C /);
  assert.match(c.d, /0,100$/);
  assert.equal(Math.round(c.mid.y), 50);
});

test("the light walks from the entry nodes, wave by wave, once per link", () => {
  const r = parseMermaid("flowchart TD\nA-->B\nA-->C\nB-->D\nC-->D");
  assert.ok(r.ok);
  const w = flowWaves(r.diagram);
  assert.deepEqual(w.nodeIds[0], ["A"]);
  assert.deepEqual(w.edgeIds[0], ["e1", "e2"]);
  assert.deepEqual(w.edgeIds[1], ["e3", "e4"]);
  assert.equal(w.edgeIds.flat().length, 4);
});

test("the light copes with cycles", () => {
  const r = parseMermaid("flowchart TD\nA-->B\nB-->A");
  assert.ok(r.ok);
  const w = flowWaves(r.diagram);
  assert.deepEqual(w.nodeIds[0], ["A"]);
  assert.equal(new Set(w.edgeIds.flat()).size, 2);
});

test("subgraphs that follow each other sit in separate bands (no overlapping boxes)", () => {
  const src = [
    "flowchart TD",
    "subgraph U [Users]",
    "P[Phone]",
    "W[Web]",
    "end",
    "subgraph F [Door]",
    "L[Login]",
    "G[Gateway]",
    "end",
    "subgraph S [Services]",
    "B[Backend]",
    "A[Assistant]",
    "end",
    "subgraph D [Data]",
    "C[(Cache)]",
    "DB[(Database)]",
    "X[Search]",
    "end",
    "P --> L",
    "W --> L",
    "L --> G",
    "G --> B",
    "B --> A",
    "A --> X",
    "B --> C",
    "C --> DB",
    "B -.-> J[Jobs]",
    "J --> DB",
  ].join("\n");
  const l = laid(src);
  assert.equal(l.groups.length, 4);
  for (let i = 0; i < l.groups.length; i++) {
    for (let j = i + 1; j < l.groups.length; j++) {
      const a = l.groups[i];
      const b = l.groups[j];
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `${a.id} overlaps ${b.id}`);
    }
  }
  noOverlap(l);
});

test("subgraphs that link in a circle still lay out", () => {
  const l = laid("flowchart TD\nsubgraph A\nx\nend\nsubgraph B\ny\nend\nx-->y\ny-->x");
  assert.equal(l.nodes.length, 2);
  noOverlap(l);
});

test("a name fits into its box, with the picture beside it", () => {
  // Widths measured in the browser (15 px, medium). The rest of the box: 14 + 22 + 10 + 14, and the border.
  const real: [string, number][] = [
    ["Web app", 62],
    ["Phone app", 74],
    ["API gateway", 87],
    ["Notifications", 89],
    ["Load balancer", 100],
    ["WWW MMM", 86],
  ];
  for (const [name, width] of real) assert.ok(nodeSize(name, "rect").w >= width + 62, `${name}: ${nodeSize(name, "rect").w}`);
});
