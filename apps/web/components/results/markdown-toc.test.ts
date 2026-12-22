import assert from "node:assert/strict";
import test from "node:test";

import { extractHeadings, slugify, tocEntries } from "./markdown-toc";

const doc = [
  "# Title",
  "Intro",
  "## Requirements",
  "```md",
  "## Not a heading",
  "```",
  "## **Risks** and `limits`",
  "### Requirements",
  "#### Deep",
].join("\n");

test("headings come with line numbers and plain text", () => {
  const h = extractHeadings(doc);
  assert.deepEqual(
    h.map((x) => [x.line, x.level, x.text]),
    [
      [1, 1, "Title"],
      [3, 2, "Requirements"],
      [7, 2, "Risks and limits"],
      [8, 3, "Requirements"],
      [9, 4, "Deep"],
    ],
  );
});

test("ids are unique and carry the prefix", () => {
  const ids = extractHeadings(doc, "a-").map((x) => x.id);
  assert.deepEqual(ids, ["a-title", "a-requirements", "a-risks-and-limits", "a-requirements-2", "a-deep"]);
});

test("slugs keep letters from any language and never come out empty", () => {
  assert.equal(slugify("Überblick: Kosten & Nutzen"), "überblick-kosten-nutzen");
  assert.equal(slugify("!!!"), "section");
});

test("the contents skip levels below three", () => {
  assert.equal(tocEntries(extractHeadings(doc)).length, 4);
});
