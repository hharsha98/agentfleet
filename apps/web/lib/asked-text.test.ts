import assert from "node:assert/strict";
import test from "node:test";

import { SPOKEN_NOTE, askedText } from "./asked-text";

test("a spoken question is shown the way it was said", () => {
  assert.equal(askedText(`What can you help me with?${SPOKEN_NOTE}`), "What can you help me with?");
  // The list of past runs only gets the start of a question.
  assert.equal(askedText("Give me three ideas for a weekend project. (I am talking to you out loud, so…"), "Give me three ideas for a weekend project.");
  assert.equal(askedText("Give me three ideas for a weekend project. (I am tal…"), "Give me three ideas for a weekend project.");
  assert.equal(askedText("Give me three ideas for a weekend project. (I…"), "Give me three ideas for a weekend project. (I…");
});

test("the demo marker goes, everything else stays", () => {
  assert.equal(askedText("[demo] Compare the plans"), "Compare the plans");
  assert.equal(askedText("  Two lines\nof text (I am new here) "), "Two lines\nof text (I am new here)");
  assert.equal(askedText(""), "");
});
