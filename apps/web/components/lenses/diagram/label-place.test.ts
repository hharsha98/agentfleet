import assert from "node:assert/strict";
import test from "node:test";

import { LABEL_H, edgeLabels, labelWidth, placeLabels, pointOnCurve, type PlacedLabel } from "./label-place";
import { curveBetween } from "./edge-geometry";

const box = (p: PlacedLabel) => ({ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h });
const overlap = (a: PlacedLabel, b: PlacedLabel) => {
  const r = box(a);
  const s = box(b);
  return r.x < s.x + s.w && r.x + r.w > s.x && r.y < s.y + s.h && r.y + r.h > s.y;
};

// The case from the System Architect picture: two long links drop from one box
// to two others, and their middles land side by side on the same height.
const line = (x1: number, y1: number, x2: number, y2: number) => (t: number) => ({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });

test("two labels that meet in the middle are moved apart along their own links", () => {
  const items = [
    { id: "rw", text: "read and write", at: line(985, 410, 955, 650) },
    { id: "hot", text: "hot reads", at: line(985, 410, 1090, 650) },
  ];
  const placed = placeLabels(items, []);
  const [rw, hot] = [placed.get("rw")!, placed.get("hot")!];
  assert.equal(overlap(rw, hot), false);
  assert.equal(rw.cut || hot.cut, false);
  // Still on their own link, and within a third of it from the middle.
  for (const [p, it] of [[rw, items[0]], [hot, items[1]]] as const) {
    const t = (p.y - 410) / (650 - 410);
    assert.ok(Math.abs(t - 0.5) <= 1 / 3 + 1e-9);
    const on = it.at(t);
    assert.ok(Math.abs(on.x - p.x) < 1e-6 && Math.abs(on.y - p.y) < 1e-6);
  }
});

test("a label that does not collide stays in the middle", () => {
  const placed = placeLabels([{ id: "a", text: "HTTPS", at: line(0, 0, 0, 100) }], []);
  assert.deepEqual([placed.get("a")!.x, placed.get("a")!.y], [0, 50]);
});

test("a label does not sit on a box", () => {
  const placed = placeLabels([{ id: "a", text: "store files", at: line(0, 0, 0, 200) }], [{ x: -60, y: 85, w: 120, h: 30 }]);
  const p = placed.get("a")!;
  assert.ok(p.y + LABEL_H / 2 + 3 <= 85 || p.y - LABEL_H / 2 - 3 >= 115);
});

test("with no free place the longer label is cut and keeps its full text", () => {
  // A link so short that nothing can move, next to a short label on a link at the same spot.
  const here = () => ({ x: 100, y: 100 });
  const placed = placeLabels(
    [
      { id: "short", text: "ok", at: here },
      { id: "long", text: "a very long label text", at: here },
    ],
    [],
  );
  const long = placed.get("long")!;
  assert.equal(long.cut, true);
  assert.ok(long.text.endsWith("…") && long.text.length < long.full.length);
  assert.equal(long.full, "a very long label text");
  assert.equal(placed.get("short")!.cut, false);
  assert.ok(labelWidth(long.text) < labelWidth(long.full));
});

test("edgeLabels uses the real curves and keeps labels off each other", () => {
  const nodes = [
    { id: "core", x: 900, y: 360, w: 120, h: 50 },
    { id: "pg", x: 900, y: 650, w: 120, h: 50 },
    { id: "redis", x: 1030, y: 650, w: 120, h: 50 },
  ];
  const edge = (id: string, to: string, label: string) => ({ id, from: "core", to, label, sourceSide: "bottom" as const, targetSide: "top" as const, lane: 0 });
  const placed = edgeLabels([edge("e1", "pg", "read and write"), edge("e2", "redis", "hot reads")], nodes);
  assert.equal(overlap(placed.get("e1")!, placed.get("e2")!), false);
  const c = curveBetween({ x: 0, y: 0 }, "bottom", { x: 0, y: 100 }, "top");
  assert.deepEqual(pointOnCurve(c, 0.5), c.mid);
});
