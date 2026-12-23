import assert from "node:assert/strict";
import { test } from "node:test";

import { parseTrail, withItem, withoutItem, withRoom, type Trail } from "./trail";

const EMPTY: Trail = { items: [], rooms: [] };
const mission = (id: string, title = `Goal ${id}`) => ({ kind: "mission" as const, id, title, href: `/missions?run=${id}` });

test("the newest thing is first and nothing is listed twice", () => {
  let t = withItem(EMPTY, mission("a"), 1);
  t = withItem(t, mission("b"), 2);
  t = withItem(t, mission("a", "Goal a, again"), 3);
  assert.deepEqual(
    t.items.map((i) => [i.id, i.title, i.at]),
    [
      ["a", "Goal a, again", 3],
      ["b", "Goal b", 2],
    ],
  );
});

test("a chat keeps its first question as its name", () => {
  const chat = (title: string) => ({ kind: "chat" as const, id: "c", title, href: "/chat?conversation=c" });
  const t = withItem(withItem(EMPTY, chat("What is a kettle?"), 1), chat("And a teapot?"), 2);
  assert.equal(t.items[0].title, "What is a kettle?");
  assert.equal(t.items[0].at, 2);
});

test("the list stays short", () => {
  let t = EMPTY;
  for (let i = 0; i < 30; i++) t = withItem(t, mission(String(i)), i);
  assert.equal(t.items.length, 12);
  assert.equal(t.items[0].id, "29");
});

test("a deleted thing disappears", () => {
  const t = withItem(withItem(EMPTY, mission("a"), 1), mission("b"), 2);
  assert.deepEqual(withoutItem(t, "mission", "a").items.map((i) => i.id), ["b"]);
  assert.equal(withoutItem(t, "chat", "a").items.length, 2);
});

test("a room counts once, and an unchanged trail stays the same object", () => {
  const t = withRoom(EMPTY, "lab");
  assert.deepEqual(t.rooms, ["lab"]);
  assert.equal(withRoom(t, "lab"), t);
});

test("what the browser stored is checked before it is used", () => {
  assert.deepEqual(parseTrail(null), EMPTY);
  assert.deepEqual(parseTrail("not json"), EMPTY);
  assert.deepEqual(parseTrail("[]"), EMPTY);
  const good = { ...mission("a"), at: 5 };
  const raw = JSON.stringify({
    items: [good, { ...good, href: "https://example.com" }, { ...good, href: "//example.com" }, { ...good, kind: "bank" }, null, 7],
    rooms: ["lab", "cellar", "chat"],
  });
  assert.deepEqual(parseTrail(raw), { items: [good], rooms: ["chat", "lab"] });
});
