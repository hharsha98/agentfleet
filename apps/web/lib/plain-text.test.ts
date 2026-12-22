import assert from "node:assert/strict";
import { test } from "node:test";

import { plainText } from "./plain-text";

test("formatting marks go, words and lists stay", () => {
  assert.equal(plainText("## Plan\n1. **Happy birthday, Sam!** Have a `great` day."), "Plan\n1. Happy birthday, Sam! Have a great day.");
  assert.equal(plainText("*Each wave arrives with a silver sigh,*\n*then folds itself back.*"), "Each wave arrives with a silver sigh,\nthen folds itself back.");
  assert.equal(plainText("* one\n* two"), "* one\n* two");
  assert.equal(plainText("2 * 3 * 4 = 24"), "2 * 3 * 4 = 24");
  assert.equal(plainText("a\n\n\n\nb"), "a\n\nb");
});
