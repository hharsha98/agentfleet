import assert from "node:assert/strict";
import { test } from "node:test";

import { fitViewport, panToReveal } from "./viewport-logic";

test("a small workflow is centred and never zoomed past 100%", () => {
  const v = fitViewport({ x: 0, y: 0, width: 300, height: 130 }, { width: 1000, height: 600 });
  assert.equal(v.zoom, 1);
  assert.equal(v.x, 350);
  assert.equal(v.y, 235);
});

test("a long workflow stops at 80% and starts at the left edge", () => {
  const v = fitViewport({ x: 0, y: 0, width: 4000, height: 130 }, { width: 1000, height: 600 });
  assert.equal(v.zoom, 0.8);
  assert.equal(v.x, 32);
});

test("a workflow that fits only a little smaller than the window zooms to fit", () => {
  const v = fitViewport({ x: 0, y: 0, width: 1100, height: 100 }, { width: 1000, height: 600 });
  assert.ok(v.zoom >= 0.8 && v.zoom < 0.9);
});

test("a tall workflow starts at the top", () => {
  const v = fitViewport({ x: 0, y: 0, width: 300, height: 3000 }, { width: 1000, height: 600 });
  assert.equal(v.zoom, 0.8);
  assert.equal(v.y, 32);
});

test("offsets in the bounds are respected and nothing is NaN for an empty box", () => {
  const v = fitViewport({ x: 500, y: 100, width: 300, height: 130 }, { width: 1000, height: 600 });
  assert.equal(v.x, 350 - 500);
  const empty = fitViewport({ x: 0, y: 0, width: 0, height: 0 }, { width: 1000, height: 600 });
  assert.ok(Number.isFinite(empty.x) && Number.isFinite(empty.zoom));
});

test("revealing a box only moves the camera when the box is hidden or covered", () => {
  const view = { x: 0, y: 0, zoom: 1 };
  const size = { width: 1000, height: 600 };
  const box = { x: 100, y: 100, width: 272, height: 128 };
  assert.deepEqual(panToReveal(box, view, size, 340), { dx: 0, dy: 0 });
  const covered = panToReveal({ ...box, x: 600 }, view, size, 340);
  assert.equal(covered.dx, 1000 - 340 - 24 - 872);
  assert.equal(covered.dy, 0);
});

test("revealing a box that is off the left or bottom edge brings it back", () => {
  const view = { x: -500, y: 0, zoom: 1 };
  const size = { width: 1000, height: 600 };
  assert.deepEqual(panToReveal({ x: 100, y: 100, width: 272, height: 128 }, view, size), { dx: 424, dy: 0 });
  assert.deepEqual(panToReveal({ x: 600, y: 700, width: 272, height: 128 }, { x: 0, y: 0, zoom: 1 }, size), { dx: 0, dy: 600 - 24 - 828 });
});
