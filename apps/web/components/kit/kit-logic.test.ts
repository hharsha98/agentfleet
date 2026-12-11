import assert from "node:assert/strict";
import test from "node:test";

import {
  addChip,
  elapsedMs,
  formatElapsed,
  nextRadioIndex,
  normalizeChip,
  removeChip,
  sliderFraction,
  stepSummary,
  toggleChip,
  trapTarget,
} from "./kit-logic";

test("formatElapsed: seconds, minutes, hours", () => {
  assert.equal(formatElapsed(0), "0 s");
  assert.equal(formatElapsed(8_400), "8 s");
  assert.equal(formatElapsed(59_999), "59 s");
  assert.equal(formatElapsed(65_000), "1 min 05 s");
  assert.equal(formatElapsed(600_000), "10 min 00 s");
  assert.equal(formatElapsed(3_720_000), "1 h 02 min");
});

test("formatElapsed: negative and broken input become 0 s", () => {
  assert.equal(formatElapsed(-5), "0 s");
  assert.equal(formatElapsed(Number.NaN), "0 s");
});

test("elapsedMs stops at endedAt and never goes negative", () => {
  assert.equal(elapsedMs(1000, undefined, 9000), 8000);
  assert.equal(elapsedMs(1000, 4000, 99999), 3000);
  assert.equal(elapsedMs(5000, undefined, 1000), 0);
});

test("normalizeChip trims and collapses spaces", () => {
  assert.equal(normalizeChip("  a   b \n c "), "a b c");
});

test("addChip: adds, rejects empty, duplicates (any case) and over max", () => {
  const a = addChip([], "  Sales ", 3);
  assert.deepEqual(a, { list: ["Sales"], added: true });
  assert.equal(addChip(a.list, "   ", 3).reason, "empty");
  assert.equal(addChip(a.list, "sales", 3).reason, "duplicate");
  const full = addChip(addChip(a.list, "Ops", 3).list, "Legal", 3).list;
  assert.equal(full.length, 3);
  const over = addChip(full, "Extra", 3);
  assert.equal(over.added, false);
  assert.equal(over.reason, "max");
  assert.deepEqual(over.list, full);
});

test("removeChip and toggleChip", () => {
  assert.deepEqual(removeChip(["a", "b"], "a"), ["b"]);
  assert.deepEqual(toggleChip([], "a", true), ["a"]);
  assert.deepEqual(toggleChip(["a"], "b", true), ["a", "b"]);
  assert.deepEqual(toggleChip(["a", "b"], "a", true), ["b"]);
  assert.deepEqual(toggleChip(["a"], "b", false), ["b"]);
  assert.deepEqual(toggleChip(["a"], "a", false), []);
});

test("nextRadioIndex: arrows wrap, skip disabled, Home/End work", () => {
  const d = [false, true, false, false];
  assert.equal(nextRadioIndex("ArrowRight", 0, d), 2);
  assert.equal(nextRadioIndex("ArrowDown", 3, d), 0);
  assert.equal(nextRadioIndex("ArrowLeft", 0, d), 3);
  assert.equal(nextRadioIndex("ArrowUp", 2, d), 0);
  assert.equal(nextRadioIndex("Home", 3, d), 0);
  assert.equal(nextRadioIndex("End", 0, d), 3);
  assert.equal(nextRadioIndex("a", 0, d), null);
  assert.equal(nextRadioIndex("ArrowRight", 0, [true, true]), null);
  assert.equal(nextRadioIndex("Home", 0, [true, false]), 1);
});

test("stepSummary", () => {
  assert.equal(stepSummary(1, ["Pick", "Customize", "Run", "Review"]), "Step 2 of 4: Customize");
  assert.equal(stepSummary(9, ["A", "B"]), "Step 2 of 2: B");
});

test("sliderFraction clamps", () => {
  assert.equal(sliderFraction(5, 0, 10), 0.5);
  assert.equal(sliderFraction(-1, 0, 10), 0);
  assert.equal(sliderFraction(50, 0, 10), 1);
  assert.equal(sliderFraction(1, 3, 3), 0);
});

test("trapTarget wraps focus at both ends", () => {
  assert.equal(trapTarget(3, 2, false), 0);
  assert.equal(trapTarget(3, 0, true), 2);
  assert.equal(trapTarget(3, -1, true), 2);
  assert.equal(trapTarget(3, 1, false), null);
  assert.equal(trapTarget(0, 0, false), null);
});
