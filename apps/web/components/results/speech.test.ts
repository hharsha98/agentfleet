import assert from "node:assert/strict";
import test from "node:test";

import { plainForSpeech, splitForSpeech } from "./speech";

test("markdown becomes something a person would say", () => {
  const out = plainForSpeech("## Plan\n\n- **Fast** [docs](https://a.example/x)\n- Second\n\n```js\nlet x = 1;\n```\nDone");
  assert.ok(out.includes("Plan."));
  assert.ok(out.includes("Fast docs"));
  assert.ok(!out.includes("https"));
  assert.ok(!out.includes("let x"));
  assert.ok(out.includes("Code block skipped"));
  assert.ok(!/[*#`]/.test(out));
});

test("table pipes and rulers do not get read out", () => {
  const out = plainForSpeech("| a | b |\n|---|---|\n| 1 | 2 |");
  assert.ok(!out.includes("---"));
  assert.ok(!out.includes("|"));
});

test("long text is cut at sentence ends into short pieces", () => {
  const sentence = "This is a fairly ordinary sentence about charging stations. ";
  const pieces = splitForSpeech(sentence.repeat(12), 200);
  assert.ok(pieces.length > 2);
  assert.ok(pieces.every((p) => p.length <= 200));
  assert.ok(pieces.slice(0, -1).every((p) => p.endsWith(".")));
});

test("an unbreakable word is still cut", () => {
  const pieces = splitForSpeech("x".repeat(500), 200);
  assert.deepEqual(pieces.map((p) => p.length), [200, 200, 100]);
});
