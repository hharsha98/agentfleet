import assert from "node:assert/strict";
import { test } from "node:test";

import { tapWords } from "./touch";

test("mouse words become touch words", () => {
  assert.equal(tapWords("Point at one to meet it."), "Tap one to meet it.");
  assert.equal(tapWords("Click a part to see its links."), "Tap a part to see its links.");
  assert.equal(tapWords("You can also click on a dot."), "You can also tap a dot.");
});

test("other words stay", () => {
  assert.equal(tapWords("Three clicks and a clicking sound."), "Three clicks and a clicking sound.");
  assert.equal(tapWords("At this point nothing runs."), "At this point nothing runs.");
});
