import assert from "node:assert/strict";
import test from "node:test";

import { diagramToSvg } from "./export-svg";
import { layoutDiagram } from "./layout-diagram";
import { parseMermaid } from "./parse-mermaid";

test("the SVG holds every label, link and box, and escapes text", () => {
  const r = parseMermaid(
    ['flowchart TD', 'subgraph g [Back end]', 'A["Tom & Jerry"]', "end", "A -->|go| B[(Store)]", "B -.-> A"].join("\n"),
  );
  assert.ok(r.ok);
  const svg = diagramToSvg(layoutDiagram(r.diagram), "Test <diagram>");
  assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
  assert.match(svg, /Tom &amp; Jerry/);
  assert.match(svg, /Back end/);
  assert.match(svg, />go</);
  assert.match(svg, /stroke-dasharray="6 5"/);
  assert.equal((svg.match(/marker-end/g) ?? []).length, 2);
  assert.ok(svg.endsWith("</svg>"));
  assert.ok(!svg.includes("Tom & Jerry"));
});
