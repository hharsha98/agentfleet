import assert from "node:assert/strict";
import { test } from "node:test";

import { ROOM_GROUPS, ROOMS, roomByHref } from "./rooms";

test("every room has a unique id and href", () => {
  assert.equal(new Set(ROOMS.map((r) => r.id)).size, ROOMS.length);
  assert.equal(new Set(ROOMS.map((r) => r.href)).size, ROOMS.length);
});

test("blurbs are short and plain", () => {
  for (const r of ROOMS) {
    assert.ok(r.blurb.length <= 60, `${r.id} blurb is too long`);
    assert.ok(!/[\u2014\u2192!]/.test(`${r.title}${r.soft ?? ""}${r.blurb}`), `${r.id} has a forbidden character`);
  }
});

test("roomByHref finds a room from a nested path", () => {
  assert.equal(roomByHref("/agents/orchestrator")?.id, "agents");
  assert.equal(roomByHref("/voice/")?.id, "voice");
  assert.equal(roomByHref("/chat?x=1")?.id, "chat");
  assert.equal(roomByHref("/nothing"), undefined);
});

test("the three menu groups hold every room except Home and Changelog", () => {
  const grouped = ROOMS.filter((r) => ROOM_GROUPS.some((g) => g.id === r.group));
  assert.deepEqual(
    ROOMS.filter((r) => !grouped.includes(r)).map((r) => r.id),
    ["home", "changelog"],
  );
});
