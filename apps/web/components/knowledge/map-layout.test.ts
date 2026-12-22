import assert from "node:assert/strict";
import test from "node:test";

import { layoutMap, nearestDot, plotHeight, ringDots, MAX_DOTS } from "./map-layout";

const OPT = { top: 30, label: 24, minCell: 190 };

test("ringDots places each dot on a ring and never more than wanted", () => {
  const dots = ringDots(25, 30, 80);
  assert.equal(dots.length, 25);
  assert.deepEqual(dots.map((d) => d.ordinal), [...Array(25).keys()]);
  for (const d of dots) assert.ok(Math.hypot(d.x, d.y) >= 29.9 && Math.hypot(d.x, d.y) <= 80.1);
  assert.equal(ringDots(500, 30, 60).length < 500, true);
  assert.deepEqual(ringDots(0, 30, 80), []);
});

test("layoutMap keeps every document inside the plot", () => {
  for (const n of [1, 2, 5, 12, 30]) {
    const docs = Array.from({ length: n }, (_, i) => ({ id: String(i), count: 1 + ((i * 7) % 70) }));
    for (const [w, h] of [
      [1200, 330],
      [900, 330],
      [358, 212],
    ]) {
      const opt = { ...OPT, minCell: w < 500 ? 150 : 190 };
      const hh = plotHeight(n, w, h, opt, w < 500 ? 96 : 118);
      const cells = layoutMap(docs, w, hh, opt);
      assert.equal(cells.length, n);
      for (const c of cells) {
        assert.ok(c.cx >= 0 && c.cx <= w, `cx ${c.cx} in ${w}`);
        assert.ok(c.cy >= OPT.top - 1 && c.cy <= hh, `cy ${c.cy} in ${hh}`);
        assert.ok(c.dots.length <= MAX_DOTS);
        for (const d of c.dots) {
          assert.ok(c.cx + d.x >= -1 && c.cx + d.x <= w + 1);
          assert.ok(c.cy + d.y >= OPT.top - 6 && c.cy + d.y <= hh);
        }
      }
    }
  }
});

test("layoutMap reports passages without a dot as 'more'", () => {
  const [cell] = layoutMap([{ id: "a", count: 100 }], 1200, 330, OPT);
  assert.equal(cell.dots.length + cell.more, 100);
  assert.ok(cell.dots.length <= MAX_DOTS);
  assert.ok(cell.more >= 40);
  const [small] = layoutMap([{ id: "b", count: 4 }], 1200, 330, OPT);
  assert.equal(small.more, 0);
  assert.equal(small.dots.length, 4);
});

test("layoutMap returns nothing for no documents or no room", () => {
  assert.deepEqual(layoutMap([], 800, 300, OPT), []);
  assert.deepEqual(layoutMap([{ id: "a", count: 3 }], 0, 300, OPT), []);
});

test("nearestDot finds the closest dot inside reach, or nothing", () => {
  const cells = layoutMap([{ id: "a", count: 12 }, { id: "b", count: 8 }], 800, 330, OPT);
  const target = cells[1];
  const dot = target.dots[3];
  const hit = nearestDot(cells, target.cx + dot.x + 1, target.cy + dot.y, 10);
  assert.equal(hit?.docId, "b");
  assert.equal(hit?.ordinal, 3);
  assert.equal(nearestDot(cells, -500, -500, 10), null);
});
