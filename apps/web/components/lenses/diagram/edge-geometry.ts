// Where a link leaves one box and enters another, and the curve between them.
// The picture on screen (React Flow) and the downloaded SVG both use these
// functions, so they agree. The curve follows React Flow's own bezier rule.

import type { Direction } from "./parse-mermaid";

export type Side = "top" | "bottom" | "left" | "right";
export type Rect = { x: number; y: number; w: number; h: number };
export type Pt = { x: number; y: number };

export function anchorPoint(r: Rect, side: Side): Pt {
  switch (side) {
    case "top":
      return { x: r.x + r.w / 2, y: r.y };
    case "bottom":
      return { x: r.x + r.w / 2, y: r.y + r.h };
    case "left":
      return { x: r.x, y: r.y + r.h / 2 };
    default:
      return { x: r.x + r.w, y: r.y + r.h / 2 };
  }
}

/** Pick the facing sides of two boxes. Works for forward, sideways and back links. */
export function chooseSides(a: Rect, b: Rect, direction: Direction): [Side, Side] {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const vertical = direction === "TB" || direction === "BT";
  const separatedVertically = Math.abs(dy) >= (a.h + b.h) / 2;
  const separatedHorizontally = Math.abs(dx) >= (a.w + b.w) / 2;
  const useVertical = vertical ? separatedVertically || !separatedHorizontally : separatedVertically && !separatedHorizontally;
  if (useVertical) return dy >= 0 ? ["bottom", "top"] : ["top", "bottom"];
  return dx >= 0 ? ["right", "left"] : ["left", "right"];
}

/** Slide a point along its side, used to separate links that share two boxes. */
export function shiftAlongSide(p: Pt, side: Side, amount: number): Pt {
  return side === "top" || side === "bottom" ? { x: p.x + amount, y: p.y } : { x: p.x, y: p.y + amount };
}

export const LANE_GAP = 10;

const CURVATURE = 0.25;

function controlOffset(distance: number): number {
  return distance >= 0 ? 0.5 * distance : CURVATURE * 25 * Math.sqrt(-distance);
}

function controlPoint(side: Side, from: Pt, to: Pt): Pt {
  switch (side) {
    case "left":
      return { x: from.x - controlOffset(from.x - to.x), y: from.y };
    case "right":
      return { x: from.x + controlOffset(to.x - from.x), y: from.y };
    case "top":
      return { x: from.x, y: from.y - controlOffset(from.y - to.y) };
    default:
      return { x: from.x, y: from.y + controlOffset(to.y - from.y) };
  }
}

export type Curve = { d: string; mid: Pt; c1: Pt; c2: Pt; start: Pt; end: Pt };

export function curveBetween(start: Pt, startSide: Side, end: Pt, endSide: Side): Curve {
  const c1 = controlPoint(startSide, start, end);
  const c2 = controlPoint(endSide, end, start);
  const f = (n: number) => String(Math.round(n * 10) / 10);
  const d = `M ${f(start.x)},${f(start.y)} C ${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(end.x)},${f(end.y)}`;
  const mid = {
    x: 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y,
  };
  return { d, mid, c1, c2, start, end };
}
