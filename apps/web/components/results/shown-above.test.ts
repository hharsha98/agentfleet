import assert from "node:assert/strict";
import test from "node:test";

import { blocksShownAbove } from "./shown-above";

const ANSWER = ["LATAM leads.", "", "```sql", "SELECT 1", "```", "", "```vega-lite", "{}", "```", "", "```mermaid", "graph TD", "```"].join("\n");

test("nothing is left out when no lens shows it", () => {
  assert.equal(blocksShownAbove(ANSWER).size, 0);
  assert.equal(blocksShownAbove(ANSWER, {}).size, 0);
});

test("a chart and its query leave one line together", () => {
  const map = blocksShownAbove(ANSWER, { charts: true, queries: true });
  assert.deepEqual([...map], [[3, "The chart and its query are"], [7, ""]]);
});

test("only the parts the lens shows are left out", () => {
  assert.deepEqual([...blocksShownAbove(ANSWER, { queries: true })], [[3, "The query is"]]);
  assert.deepEqual([...blocksShownAbove(ANSWER, { diagrams: 1 })], [[11, "The drawing is"]]);
});

test("a third drawing stays when the lens draws two", () => {
  const three = Array(3).fill("```mermaid\ngraph TD\n```").join("\n");
  assert.deepEqual([...blocksShownAbove(three, { diagrams: 2 }).keys()], [1, 4]);
});

test("a fence inside another block is not a block of its own", () => {
  const nested = ["~~~", "```sql", "SELECT 1", "```", "~~~"].join("\n");
  assert.equal(blocksShownAbove(nested, { queries: true }).size, 0);
});

test("a drawing that never closed is not shown above, so its code stays", () => {
  const stopped = "Here:\n```mermaid\ngraph TD\nA-->";
  assert.equal(blocksShownAbove(stopped, { diagrams: 1 }).size, 0);
});

test("a tilde drawing is seen the same way as the drawing above", () => {
  const tilde = "~~~mermaid\ngraph TD\nA-->B\n~~~";
  assert.deepEqual([...blocksShownAbove(tilde, { diagrams: 1 })], [[1, "The drawing is"]]);
});

test("a list that stands complete in a card above is left out as well", () => {
  const text = "Risks:\n1. one\n2. two\n\n```mermaid\ngraph TD\nA-->B\n```";
  assert.deepEqual([...blocksShownAbove(text, { diagrams: 1, lists: new Map([[2, "The list is"]]) })].sort(), [
    [2, "The list is"],
    [5, "The drawing is"],
  ]);
});
