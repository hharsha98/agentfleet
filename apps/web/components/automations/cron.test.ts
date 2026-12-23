import assert from "node:assert/strict";
import { test } from "node:test";

import { deriveName } from "./cron";

test("deriveName shortens long goals at a word", () => {
  assert.equal(deriveName(""), "Automation");
  assert.equal(deriveName("Short goal"), "Short goal");
  const long = deriveName("Summarize the most important AI news for me every single morning please");
  assert.ok(long.length <= 52);
  assert.ok(long.endsWith("..."));
});
