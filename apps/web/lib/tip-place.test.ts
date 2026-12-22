import assert from "node:assert/strict";
import test from "node:test";

import { placeTip } from "./tip-place";

const phone = { w: 390, h: 844 };
const tip = { w: 256, h: 90 };
const word = (left: number, top: number) => ({ left, top, right: left + 60, bottom: top + 18 });

test("the box opens under its word when there is room", () => {
  assert.deepEqual(placeTip(word(40, 200), tip, phone), { left: 40, top: 224 });
});

test("near the right edge it moves left, near the left edge it moves right", () => {
  assert.equal(placeTip(word(300, 200), tip, phone).left, 390 - 256 - 8);
  assert.equal(placeTip(word(2, 200), tip, phone).left, 8);
});

test("near the bottom it opens above the word", () => {
  assert.equal(placeTip(word(40, 790), tip, phone).top, 790 - 6 - 90);
});

test("with no room on either side it stays on the screen", () => {
  const low = placeTip(word(40, 60), { w: 256, h: 700 }, { w: 390, h: 740 });
  assert.ok(low.top >= 8 && low.top + 700 <= 740);
});
