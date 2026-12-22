import assert from "node:assert/strict";
import { test } from "node:test";

import { column, linkGeometry, linkTooShort, nameRoom, orbit, row, stageScale, waves } from "./stage-layout";

test("orbit starts at 12 o'clock and spreads evenly", () => {
  const pts = orbit(4, { cx: 50, cy: 50, rx: 30, ry: 30 });
  assert.deepEqual(pts[0], { x: 50, y: 20 });
  assert.deepEqual(pts[1], { x: 80, y: 50 });
  assert.deepEqual(pts[2], { x: 50, y: 80 });
  assert.deepEqual(pts[3], { x: 20, y: 50 });
});

test("row and column place a single tile in the middle", () => {
  assert.deepEqual(row(1, { y: 40, from: 10, to: 90 }), [{ x: 50, y: 40 }]);
  assert.deepEqual(column(1, { x: 30, from: 10, to: 90 }), [{ x: 30, y: 50 }]);
});

test("row spreads tiles from the first to the last position", () => {
  const pts = row(3, { y: 50, from: 10, to: 90 });
  assert.deepEqual(
    pts.map((p) => p.x),
    [10, 50, 90],
  );
});

test("waves puts each level in its own column", () => {
  const pos = waves([["a"], ["b", "c"], ["d"]], { from: 10, to: 90, top: 20, bottom: 80 });
  assert.equal(pos.a.x, 10);
  assert.equal(pos.b.x, 50);
  assert.equal(pos.c.x, 50);
  assert.equal(pos.d.x, 90);
  assert.equal(pos.a.y, 50);
  assert.equal(pos.b.y, 20);
  assert.equal(pos.c.y, 80);
});

test("a straight link is trimmed by the tile radii plus a gap", () => {
  const g = linkGeometry({ x: 0, y: 0 }, { x: 100, y: 0 }, 20, 20, 0);
  assert.equal(g.start.x, 24);
  assert.equal(g.end.x, 76);
  assert.equal(g.d, "M 24 0 L 76 0");
});

test("a bent link uses a curve and keeps its ends off the tiles", () => {
  const g = linkGeometry({ x: 0, y: 0 }, { x: 200, y: 0 }, 20, 20, 20);
  assert.ok(g.d.includes(" Q "));
  assert.ok(Math.hypot(g.start.x, g.start.y) >= 24 - 0.01);
  assert.ok(Math.hypot(g.end.x - 200, g.end.y) >= 24 - 0.01);
});

test("tiles that nearly touch have no room for a link", () => {
  assert.equal(linkTooShort({ x: 0, y: 0 }, { x: 30, y: 0 }, 20, 20), true);
  assert.equal(linkTooShort({ x: 0, y: 0 }, { x: 120, y: 0 }, 20, 20), false);
});

test("a name gets less room the closer its tile stands to the edge", () => {
  assert.equal(nameRoom(50, 400), 392);
  assert.equal(nameRoom(90, 358), 63);
  assert.equal(nameRoom(10, 358), nameRoom(90, 358));
  assert.equal(nameRoom(99, 300), 52, "never narrower than a short word");
});

test("a name also stops before its neighbour's place", () => {
  assert.equal(nameRoom(31, 720, 19), 130);
  assert.equal(nameRoom(50, 720, 100), 712);
});

test("the tile size follows the width of the picture", () => {
  assert.equal(stageScale(0), "normal", "not measured yet");
  assert.equal(stageScale(342), "small");
  assert.equal(stageScale(480), "normal");
  assert.equal(stageScale(880), "roomy");
});
