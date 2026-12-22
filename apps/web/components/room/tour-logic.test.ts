import assert from "node:assert/strict";
import { test } from "node:test";

import { nextPresent, placeCard, stepLabel } from "./tour-logic";

test("missing steps are skipped in both directions", () => {
  const present = [true, false, true, false];
  assert.equal(nextPresent(present, 0, 1), 2);
  assert.equal(nextPresent(present, 2, -1), 0);
  assert.equal(nextPresent(present, 2, 1), null);
  assert.equal(nextPresent(present, 0, -1), null);
});

test("the step label counts only the steps on the page", () => {
  const present = [true, false, true, true];
  assert.equal(stepLabel(present, 0), "1 of 3");
  assert.equal(stepLabel(present, 2), "2 of 3");
  assert.equal(stepLabel(present, 3), "3 of 3");
});

const card = { width: 320, height: 180 };

test("on a phone the card is pinned to the bottom", () => {
  const p = placeCard({ top: 100, left: 20, width: 200, height: 80 }, card, { width: 390, height: 844 });
  assert.equal(p.kind, "sheet");
});

test("the card goes below the target when there is room", () => {
  const p = placeCard({ top: 100, left: 400, width: 200, height: 80 }, card, { width: 1440, height: 900 });
  assert.equal(p.kind, "below");
  if (p.kind === "below") assert.ok(p.top > 180);
});

test("the card goes above the target when there is no room below", () => {
  const p = placeCard({ top: 700, left: 400, width: 200, height: 120 }, card, { width: 1440, height: 900 });
  assert.equal(p.kind, "above");
});

test("the card stays inside the screen sideways", () => {
  const p = placeCard({ top: 100, left: 1380, width: 40, height: 40 }, card, { width: 1440, height: 900 });
  if (p.kind === "below") assert.ok(p.left + card.width <= 1440 - 12);
});

test("a target that fills the screen puts the card in the middle", () => {
  const p = placeCard({ top: 10, left: 10, width: 1400, height: 880 }, card, { width: 1440, height: 900 });
  assert.equal(p.kind, "centre");
});
