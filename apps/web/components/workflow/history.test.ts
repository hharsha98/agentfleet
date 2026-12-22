import assert from "node:assert/strict";
import { test } from "node:test";

import { COALESCE_MS, HISTORY_LIMIT, canRedo, canUndo, commit, createHistory, redo, undo } from "./history";

test("undo and redo walk back and forth", () => {
  let h = createHistory(0);
  h = commit(h, 1);
  h = commit(h, 2);
  assert.equal(h.present, 2);
  h = undo(h);
  assert.equal(h.present, 1);
  h = undo(h);
  assert.equal(h.present, 0);
  assert.equal(canUndo(h), false);
  assert.equal(undo(h), h);
  h = redo(h);
  h = redo(h);
  assert.equal(h.present, 2);
  assert.equal(canRedo(h), false);
  assert.equal(redo(h), h);
});

test("a new change after an undo throws away the redo branch", () => {
  let h = createHistory("a");
  h = commit(h, "b");
  h = undo(h);
  assert.equal(canRedo(h), true);
  h = commit(h, "c");
  assert.equal(canRedo(h), false);
  assert.equal(undo(h).present, "a");
});

test("committing the same object is ignored", () => {
  const obj = {};
  const h = createHistory(obj);
  assert.equal(commit(h, obj), h);
});

test("quick edits with the same key merge into one undo step", () => {
  let h = createHistory("");
  h = commit(h, "h", { key: "text", now: 1000 });
  h = commit(h, "he", { key: "text", now: 1200 });
  h = commit(h, "hel", { key: "text", now: 1400 });
  assert.equal(h.past.length, 1);
  assert.equal(undo(h).present, "");
});

test("a pause, or another key, starts a new undo step", () => {
  let h = createHistory("");
  h = commit(h, "a", { key: "text", now: 1000 });
  h = commit(h, "ab", { key: "text", now: 1000 + COALESCE_MS + 1 });
  assert.equal(h.past.length, 2);
  h = commit(h, "abc", { key: "other", now: 1000 + COALESCE_MS + 2 });
  assert.equal(h.past.length, 3);
});

test("the first keyed edit is never merged into the starting state", () => {
  let h = createHistory("start");
  h = commit(h, "s", { key: "text", now: 5 });
  assert.equal(undo(h).present, "start");
});

test("history is capped", () => {
  let h = createHistory(0);
  for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = commit(h, i);
  assert.equal(h.past.length, HISTORY_LIMIT);
});
