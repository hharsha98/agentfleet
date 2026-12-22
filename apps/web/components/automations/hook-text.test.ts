import assert from "node:assert/strict";
import { test } from "node:test";

import { curlExample, hookUrl, insertToken, isJustNow, splitPayload } from "./hook-text";

test("the token goes in at the cursor and replaces a selection", () => {
  assert.deepEqual(insertToken("Handle this: ", 13, 13), { text: "Handle this: {payload}", cursor: 22 });
  assert.deepEqual(insertToken("Handle XX now", 7, 9), { text: "Handle {payload} now", cursor: 16 });
  assert.deepEqual(insertToken("", 5, 2), { text: "{payload}", cursor: 9 });
});

test("the address and the curl example never contain a secret", () => {
  const url = hookUrl("https://example.org", "abc");
  assert.equal(url, "https://example.org/api/v1/hooks/abc");
  assert.match(curlExample(url), /Bearer \$WEBHOOK_SECRET/);
});

test("a ring within a minute, even slightly ahead, is just now", () => {
  const now = new Date(Date.UTC(2026, 11, 22, 10, 0, 0));
  assert.equal(isJustNow(new Date(now.getTime() - 20_000), now), true);
  assert.equal(isJustNow(new Date(now.getTime() + 45_000), now), true);
  assert.equal(isJustNow(new Date(now.getTime() - 5 * 60_000), now), false);
  assert.equal(isJustNow(new Date(now.getTime() + 5 * 60_000), now), false);
});

test("the placeholder is split out so it can be drawn as a pill", () => {
  assert.deepEqual(splitPayload("Handle {payload} now"), [
    { text: "Handle ", token: false },
    { text: "the message", token: true },
    { text: " now", token: false },
  ]);
  assert.deepEqual(splitPayload("plain"), [{ text: "plain", token: false }]);
});
