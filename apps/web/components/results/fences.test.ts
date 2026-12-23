import assert from "node:assert/strict";
import test from "node:test";

import { readFences } from "./fences";

test("a closed block has its body and is closed", () => {
  const [f] = readFences("Hi\n```mermaid\ngraph TD\nA-->B\n```\nBye");
  assert.deepEqual(f, { line: 2, lang: "mermaid", body: "graph TD\nA-->B", closed: true, end: 5 });
});

test("an open block at the end is not closed but keeps what arrived", () => {
  const [f] = readFences("```mermaid\ngraph TD\nA-->");
  assert.equal(f.closed, false);
  assert.equal(f.body, "graph TD\nA-->");
});

test("tilde fences count too", () => {
  const [f] = readFences("~~~mermaid\ngraph TD\n~~~");
  assert.equal(f.closed, true);
  assert.equal(f.lang, "mermaid");
});

test("a shorter or different fence does not close a block", () => {
  const [f] = readFences("````sql\nSELECT 1\n```\n~~~\n");
  assert.equal(f.closed, false);
});

test("a fence inside another block is not a block of its own", () => {
  assert.equal(readFences("~~~\n```sql\nSELECT 1\n```\n~~~").length, 1);
});

test("three backticks around one word are inline code, not a block", () => {
  assert.deepEqual(readFences("Use ```npm``` here\n```npm start```\nDone"), []);
  assert.equal(readFences("```c++\nint x;\n```")[0].lang, "c++");
});
