import assert from "node:assert/strict";
import test from "node:test";

import { capitalFirst } from "./sentence";

test("plain sentences get a capital", () => {
  assert.equal(capitalFirst("it stretches for thousands of kilometres."), "It stretches for thousands of kilometres.");
  assert.equal(capitalFirst("find three similar shops"), "Find three similar shops");
  assert.equal(capitalFirst("a list as default value"), "A list as default value");
  assert.equal(capitalFirst("use None and create the list"), "Use None and create the list");
  assert.equal(capitalFirst("  the assistant may guess"), "  The assistant may guess");
});

test("code, links, names and capitals are left alone", () => {
  for (const s of ["db.execute(q) is safer", "`items` is shared", "https://example.com is down", "iPhone users wait", "eBay lists it", "snake_case_name is odd", "main.py has it", "3 steps", "Already fine", "", "e2e tests fail"]) {
    assert.equal(capitalFirst(s), s);
  }
});
