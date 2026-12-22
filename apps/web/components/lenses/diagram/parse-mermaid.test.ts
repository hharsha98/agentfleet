import assert from "node:assert/strict";
import test from "node:test";

import { cleanLabel, extractMermaidBlocks, parseMermaid, type ParsedDiagram } from "./parse-mermaid";

function ok(src: string): ParsedDiagram {
  const r = parseMermaid(src);
  assert.ok(r.ok, `expected a diagram for: ${src}`);
  return r.diagram;
}

const edgePairs = (d: ParsedDiagram) => d.edges.map((e) => `${e.from}>${e.to}`);

test("reads direction, nodes and a simple link", () => {
  const d = ok("flowchart LR\n  A[Web app] --> B[API]");
  assert.equal(d.direction, "LR");
  assert.deepEqual(
    d.nodes.map((n) => [n.id, n.label]),
    [
      ["A", "Web app"],
      ["B", "API"],
    ],
  );
  assert.deepEqual(edgePairs(d), ["A>B"]);
});

test("graph TD means top to bottom, and TB is the default", () => {
  assert.equal(ok("graph TD\nA-->B").direction, "TB");
  assert.equal(ok("flowchart\nA-->B").direction, "TB");
  assert.equal(ok("flowchart RL\nA-->B").direction, "RL");
  assert.equal(ok("flowchart BT\nA-->B").direction, "BT");
});

test("understands every node shape", () => {
  const d = ok(
    [
      "flowchart TD",
      "a[Rect]",
      "b(Round)",
      "c([Stadium])",
      "d[(Database)]",
      "e((Circle))",
      "f{Decide}",
      "g[[Sub]]",
      "h>Flag]",
      "i{{Hex}}",
    ].join("\n"),
  );
  const shape = Object.fromEntries(d.nodes.map((n) => [n.id, n.shape]));
  assert.deepEqual(shape, {
    a: "rect",
    b: "round",
    c: "stadium",
    d: "cylinder",
    e: "circle",
    f: "diamond",
    g: "subroutine",
    h: "flag",
    i: "hexagon",
  });
  assert.equal(d.nodes.find((n) => n.id === "d")?.label, "Database");
});

test("quoted labels keep brackets and turn br into line breaks", () => {
  const d = ok('flowchart TD\nA["Load (balancer)<br/>v2"] --> B["Say &quot;hi&quot;"]');
  assert.equal(d.nodes[0].label, "Load (balancer)\nv2");
  assert.equal(d.nodes[1].label, 'Say "hi"');
});

test("link styles", () => {
  const d = ok("flowchart TD\nA --> B\nB --- C\nC -.-> D\nD ==> E\nE -.- F\nF === G");
  assert.deepEqual(
    d.edges.map((e) => [e.style, e.arrow]),
    [
      ["solid", true],
      ["solid", false],
      ["dotted", true],
      ["thick", true],
      ["dotted", false],
      ["thick", false],
    ],
  );
});

test("link text in both spellings", () => {
  const d = ok("flowchart TD\nA -- yes --> B\nA -->|no| C\nB -. maybe .-> C\nC == strong ==> D\nD --> |spaced| E");
  assert.deepEqual(
    d.edges.map((e) => e.label),
    ["yes", "no", "maybe", "strong", "spaced"],
  );
  assert.equal(d.edges[2].style, "dotted");
  assert.equal(d.edges[3].style, "thick");
});

test("chains and & lists make every pair", () => {
  const d = ok("flowchart TD\nA --> B --> C\nX & Y --> Z\nP --> Q & R");
  assert.deepEqual(edgePairs(d), ["A>B", "B>C", "X>Z", "Y>Z", "P>Q", "P>R"]);
});

test("ids with hyphens do not swallow the arrow", () => {
  const d = ok("flowchart TD\napi-gateway --> user-db\nA-->B");
  assert.deepEqual(edgePairs(d), ["api-gateway>user-db", "A>B"]);
});

test("subgraphs hold nodes, nest, and can be linked to", () => {
  const d = ok(
    [
      "flowchart TB",
      'subgraph front["Front end"]',
      "  W[Web]",
      "  M[Mobile]",
      "end",
      "subgraph back [Back end]",
      "  subgraph inner [Services]",
      "    S1[Billing]",
      "  end",
      "  DB[(Data)]",
      "end",
      "W --> S1",
      "front --> DB",
    ].join("\n"),
  );
  assert.deepEqual(d.groups.map((g) => [g.id, g.label, g.parent]), [
    ["front", "Front end", undefined],
    ["back", "Back end", undefined],
    ["inner", "Services", "back"],
  ]);
  const g = Object.fromEntries(d.nodes.map((n) => [n.id, n.group]));
  assert.deepEqual(g, { W: "front", M: "front", S1: "inner", DB: "back" });
  assert.ok(!d.nodes.some((n) => n.id === "front"));
  assert.deepEqual(edgePairs(d), ["W>S1", "W>DB"]);
});

test("a subgraph with only a title gets an id", () => {
  const d = ok("flowchart TD\nsubgraph One thing\nA-->B\nend");
  assert.equal(d.groups[0].label, "One thing");
});

test("comments, styling and click lines are ignored", () => {
  const d = ok(
    [
      "%%{init: {'theme':'dark'}}%%",
      "flowchart TD",
      "%% a comment",
      "A --> B %% trailing",
      "classDef hot fill:#f00",
      "class A hot",
      "style B fill:#0f0",
      "click A callback",
      "linkStyle 0 stroke:red",
      "B:::hot --> C",
    ].join("\n"),
  );
  assert.deepEqual(edgePairs(d), ["A>B", "B>C"]);
  assert.equal(d.skipped, 0);
});

test("semicolons separate statements", () => {
  const d = ok("graph LR; A-->B; B-->C;");
  assert.deepEqual(edgePairs(d), ["A>B", "B>C"]);
});

test("garbage lines are skipped, not fatal", () => {
  const d = ok("flowchart TD\nA --> B\nthis is not mermaid at all !!\nB --> C");
  assert.deepEqual(edgePairs(d), ["A>B", "B>C"]);
  assert.ok(d.skipped >= 1);
});

test("other diagram types and empty input are reported", () => {
  const seq = parseMermaid("sequenceDiagram\nA->>B: hi");
  assert.deepEqual(seq, { ok: false, reason: "unsupported", kind: "sequenceDiagram" });
  assert.deepEqual(parseMermaid(""), { ok: false, reason: "empty" });
  assert.deepEqual(parseMermaid("flowchart TD\n%% nothing"), { ok: false, reason: "empty" });
});

test("a huge diagram is refused instead of freezing the page", () => {
  const lines = ["flowchart TD", ...Array.from({ length: 200 }, (_, i) => `N${i} --> N${i + 1}`)];
  assert.deepEqual(parseMermaid(lines.join("\n")), { ok: false, reason: "too-big" });
});

test("cleanLabel", () => {
  assert.equal(cleanLabel('"Hello<br>world"'), "Hello\nworld");
  assert.equal(cleanLabel("<b>Bold</b> text"), "Bold text");
});

test("finds closed mermaid blocks in an answer", () => {
  const md = "Intro\n```mermaid\nflowchart TD\nA-->B\n```\nText\n```js\nx\n```\n```mermaid\ngraph LR\nC-->D\n```";
  assert.deepEqual(extractMermaidBlocks(md), ["flowchart TD\nA-->B", "graph LR\nC-->D"]);
  assert.deepEqual(extractMermaidBlocks("```mermaid\nflowchart TD\nA-->B"), []);
});

test("a tilde block is found like a backtick block", () => {
  assert.deepEqual(extractMermaidBlocks("~~~mermaid\nflowchart TD\nA-->B\n~~~"), ["flowchart TD\nA-->B"]);
});
