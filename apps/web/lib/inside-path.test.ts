import assert from "node:assert/strict";
import { test } from "node:test";

import { insidePath, isInsidePath } from "./inside-path";

test("paths into the app are kept, with their question mark part", () => {
  assert.equal(insidePath("/missions?demo=1"), "/missions?demo=1");
  assert.equal(insidePath("/agents/system-architect"), "/agents/system-architect");
  assert.equal(insidePath(["/chat", "/home"]), "/chat");
});

test("an address of this same host is cut down to its path", () => {
  assert.equal(insidePath("https://fleet.example/lab?x=1#top", "fleet.example"), "/lab?x=1#top");
  assert.equal(insidePath("https://fleet.example/lab", null), "/home");
});

test("nothing can send a visitor to another site", () => {
  for (const bad of ["https://evil.example/chat", "//evil.example/chat", "/\\evil.example", "/chat://evil", "javascript:alert(1)", "", null, undefined, 7]) {
    assert.equal(insidePath(bad, "fleet.example"), "/home", String(bad));
  }
});

test("public pages are not inside", () => {
  assert.equal(isInsidePath("/changelog"), false);
  assert.equal(isInsidePath("/"), false);
  assert.equal(isInsidePath("/signin"), false);
  assert.equal(isInsidePath("#features"), false);
});
