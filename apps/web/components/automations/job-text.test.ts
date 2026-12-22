import assert from "node:assert/strict";
import { test } from "node:test";

import { closed, displayName, sameSentence } from "./job-text";

test("the demo prefix becomes a Sample tag", () => {
  assert.deepEqual(displayName("[demo] Monday digest"), { name: "Monday digest", sample: true });
  assert.deepEqual(displayName("Morning news"), { name: "Morning news", sample: false });
  assert.deepEqual(displayName("[demo]"), { name: "[demo]", sample: true });
});

test("a name that repeats the task is shown once", () => {
  assert.equal(sameSentence("Read the AI news and write 5 bullet points", "Read the AI news and write 5 bullet points"), true);
  assert.equal(sameSentence("Read the AI news and write 5...", "Read the AI news and write 5 bullet points"), true);
  assert.equal(sameSentence("Morning news", "Read the AI news"), false);
  assert.equal(sameSentence("Check open support tickets", "Check open support tickets and flag the urgent ones"), true);
});

test("a sentence is closed once", () => {
  assert.equal(closed("Morning news"), "Morning news.");
  assert.equal(closed("Is it raining?"), "Is it raining?");
  assert.equal(closed("Tell me one thing that…"), "Tell me one thing that…");
  assert.equal(closed("What does “A…”"), "What does “A…”");
});
