import assert from "node:assert/strict";
import { test } from "node:test";

import { rankEntry, ROOM_WORDS } from "./palette-search";
import { ROOMS } from "./rooms";

const find = (query: string) =>
  ROOMS.map((r) => ({ id: r.id, rank: rankEntry({ label: r.label, hint: r.blurb, words: ROOM_WORDS[r.id] }, query) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.id);

test("a room is found by the words people really use", () => {
  assert.deepEqual(find("kanban"), ["missions"]);
  assert.deepEqual(find("kanban board"), ["missions"]);
  assert.deepEqual(find("mission board"), ["missions"]);
  assert.equal(find("upload")[0], "documents");
  assert.equal(find("schedule")[0], "automations");
  assert.equal(find("security")[0], "guardrails");
  assert.equal(find("cost")[0], "usage");
  assert.equal(find("self-improving")[0], "lab");
  assert.equal(find("whats new")[0], "changelog");
});

test("the name on the button always wins", () => {
  for (const r of ROOMS) assert.equal(find(r.label)[0], r.id);
  assert.deepEqual(find("voice"), ["voice"]);
});

test("two letters do not match other words, and nonsense matches nothing", () => {
  assert.ok(!find("ra").includes("documents"));
  assert.equal(find("rag")[0], "documents");
  assert.deepEqual(find("xyzzy"), []);
  assert.deepEqual(find("kanban xyzzy"), []);
  assert.equal(find("  ").length, ROOMS.length);
});

test("other words are lower case and never the name of another room", () => {
  const names = new Set(ROOMS.map((r) => r.label.toLowerCase()));
  for (const [id, words] of Object.entries(ROOM_WORDS)) {
    for (const w of words) {
      assert.equal(w, w.toLowerCase(), `${id}: ${w}`);
      assert.ok(!names.has(w), `${id}: ${w} is a room`);
    }
  }
});
