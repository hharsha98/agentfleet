import assert from "node:assert/strict";
import { test } from "node:test";

import { cutText, encodeText } from "./text-cut";

test("short text stays as it is", () => {
  assert.equal(cutText("hello", 10), "hello");
  assert.equal(cutText("", 3), "");
});

test("a cut never lands inside an emoji", () => {
  assert.equal(cutText("ab\u{1F680}cd", 3), "ab");
  assert.equal(cutText("ab\u{1F680}cd", 4), "ab\u{1F680}");
});

test("text for an address never throws", () => {
  const long = `${"a".repeat(599)}\u{1F680} and more`;
  assert.throws(() => encodeURIComponent(long.slice(0, 600)));
  assert.equal(encodeText(long, 600), "a".repeat(599));
  assert.equal(encodeText("a\ud83d b"), "a%20b");
  assert.equal(encodeText("\u{1F680}"), encodeURIComponent("\u{1F680}"));
});
