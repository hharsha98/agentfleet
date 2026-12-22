import assert from "node:assert/strict";
import test from "node:test";

import { buildHandoffPrompt, replyFacts, weeklyHref } from "./format";

test("a reply's facts are plain numbers, and missing ones stay missing", () => {
  const all = replyFacts({ tokens_in: 1215, tokens_out: 310, latency_ms: 3400, cost_usd: 0.00041 });
  assert.equal(all.read, "1,215");
  assert.equal(all.wrote, "310");
  assert.match(all.seconds ?? "", /^3\.4 seconds$/);
  assert.equal(all.cost, "$0.0004");
  assert.deepEqual(replyFacts(undefined), { seconds: null, read: null, wrote: null, cost: null });
});

test("a price that rounds to nothing is not shown as $0.0000", () => {
  assert.equal(replyFacts({ tokens_in: 1, tokens_out: 1, latency_ms: 10, cost_usd: 0 }).cost, null);
  assert.equal(replyFacts({ tokens_in: 1, tokens_out: 1, latency_ms: 10, cost_usd: 0.00001 }).cost, null);
});

test("handing over an answer keeps the request and a bounded piece of the text", () => {
  assert.equal(buildHandoffPrompt("Check this", "  "), "Check this");
  const long = buildHandoffPrompt("Check this", "a".repeat(5000));
  assert.ok(long.startsWith("Check this\n\nHere is the result to work from:\n"));
  assert.ok(long.length < 1300);
});

test("the piece of an answer that is handed over never ends in half an emoji", () => {
  const out = buildHandoffPrompt("Check", `${"a".repeat(1199)}😀`);
  assert.doesNotThrow(() => encodeURIComponent(out));
});

test("the weekly link keeps a typed question safe", () => {
  assert.doesNotThrow(() => weeklyHref("research", `${"a".repeat(599)}😀`));
  assert.equal(weeklyHref("research", "hi there"), "/automations?agent=research&prompt=hi%20there");
});
