import assert from "node:assert/strict";
import { test } from "node:test";

import { withoutSourceList } from "./source-list";

const A = "https://example.org/a";
const B = "https://www.example.org/b/";
const text = (end: string) => `## Findings\n\nShort and clear [1](${A}).\n\n${end}`;

test("a closing list of known sources is left out", () => {
  for (const head of ["## Sources", "**Sources**", "Sources:", "### References", "**Sources:**"]) {
    const got = withoutSourceList(text(`${head}\n\n1. [One](${A}) overview\n2. [Two](${B})\n`), [A, B]);
    assert.equal(got, `## Findings\n\nShort and clear [1](${A}).`, head);
  }
});

test("a line in front of the list goes with it", () => {
  assert.equal(withoutSourceList(`Text.\n\n---\n\n## Sources\n- ${A}`, [A]), "Text.");
});

test("nothing is cut when a link is not shown above, or a line is not a link", () => {
  const unknown = text(`## Sources\n1. ${A}\n2. https://other.example/x`);
  assert.equal(withoutSourceList(unknown, [A]), unknown);
  const more = text(`## Sources\n1. ${A}\n\nI have not sent anything.`);
  assert.equal(withoutSourceList(more, [A]), more);
});

test("a list in the middle, an empty list and answers without a list stay", () => {
  const middle = `## Sources\n1. ${A}\n\n## What I would do\nStart small.`;
  assert.equal(withoutSourceList(middle, [A]), middle);
  assert.equal(withoutSourceList("## Sources\n", [A]), "## Sources\n");
  assert.equal(withoutSourceList("Just text.", [A]), "Just text.");
});
