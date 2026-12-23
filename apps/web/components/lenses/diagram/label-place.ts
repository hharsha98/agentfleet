// Keeps the words on the links of a diagram from running into each other.
// A label starts in the middle of its link. When it would cover another label
// or a box, it slides along its own link in small steps (never more than about
// a third of the link away from the middle). When no free place exists, the
// longer label is cut with an ellipsis; the drawing keeps the full text in a title.

import { anchorPoint, curveBetween, LANE_GAP, shiftAlongSide, type Curve, type Pt, type Rect, type Side } from "./edge-geometry";

export type LabelItem = {
  id: string;
  text: string;
  /** Where the label sits at t (0 = start of the link, 1 = end, 0.5 = middle). */
  at: (t: number) => Pt;
};

export type PlacedLabel = { id: string; x: number; y: number; w: number; h: number; text: string; cut: boolean; full: string };

export const LABEL_H = 26;
const STEP = 0.025;
const MAX_SHIFT = 1 / 3;
const GAP = 3;
/** Share of the characters kept in each cut attempt. */
const KEEP = [0.75, 0.55, 0.35];

/** Box size of a label on the screen. */
export function labelWidth(text: string): number {
  return text ? Math.max(26, text.length * 7.6 + 16) : 0;
}

/** The text cut to `keep` of its characters, with an ellipsis. */
function shorten(text: string, keep: number): string {
  const n = Math.max(2, Math.floor(text.length * keep));
  return `${text.slice(0, n).trimEnd()}…`;
}

function hits(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
}

/** Offsets from the middle, nearest first: 0, +step, -step, +2 steps, -2 steps, up to a third of the link. */
function offsets(): number[] {
  const out = [0];
  for (let k = 1; k * STEP <= MAX_SHIFT + 1e-9; k++) out.push(k * STEP, -k * STEP);
  return out;
}
const OFFSETS = offsets();

/** Where every label goes. Short labels pick first, so the longer one is the one that gives way. */
export function placeLabels(items: LabelItem[], boxes: Rect[]): Map<string, PlacedLabel> {
  const out = new Map<string, PlacedLabel>();
  const taken: Rect[] = [];
  const order = items.map((item, i) => ({ item, i })).sort((a, b) => a.item.text.length - b.item.text.length || a.i - b.i);

  for (const { item } of order) {
    const variants = [item.text, ...KEEP.map((k) => shorten(item.text, k)).filter((t) => t.length < item.text.length)];
    let chosen: PlacedLabel | null = null;
    for (let v = 0; v < variants.length && !chosen; v++) {
      const text = variants[v];
      const w = labelWidth(text);
      for (const off of OFFSETS) {
        const p = item.at(0.5 + off);
        const rect = { x: p.x - w / 2, y: p.y - LABEL_H / 2, w, h: LABEL_H };
        if (taken.some((t) => hits(rect, t)) || boxes.some((b) => hits(rect, b))) continue;
        chosen = { id: item.id, x: p.x, y: p.y, w, h: LABEL_H, text, cut: v > 0, full: item.text };
        break;
      }
    }
    if (!chosen) {
      // Nothing is free: stay in the middle with the shortest text.
      const text = variants[variants.length - 1];
      const p = item.at(0.5);
      chosen = { id: item.id, x: p.x, y: p.y, w: labelWidth(text), h: LABEL_H, text, cut: text !== item.text, full: item.text };
    }
    out.set(item.id, chosen);
    taken.push({ x: chosen.x - chosen.w / 2, y: chosen.y - chosen.h / 2, w: chosen.w, h: chosen.h });
  }
  return out;
}

/** A point on the curve (a cubic Bezier) at t. */
export function pointOnCurve(c: Curve, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return {
    x: a * c.start.x + b * c.c1.x + d * c.c2.x + e * c.end.x,
    y: a * c.start.y + b * c.c1.y + d * c.c2.y + e * c.end.y,
  };
}

export type LabelledEdge = { id: string; from: string; to: string; label?: string; sourceSide: Side; targetSide: Side; lane: number };

/** Places the labels of all links of a drawing (the boxes are the obstacles). */
export function edgeLabels(edges: LabelledEdge[], nodes: (Rect & { id: string })[]): Map<string, PlacedLabel> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const items: LabelItem[] = [];
  for (const e of edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!e.label || !a || !b) continue;
    const shift = e.lane * LANE_GAP;
    const curve = curveBetween(
      shiftAlongSide(anchorPoint(a, e.sourceSide), e.sourceSide, shift),
      e.sourceSide,
      shiftAlongSide(anchorPoint(b, e.targetSide), e.targetSide, shift),
      e.targetSide,
    );
    items.push({ id: e.id, text: e.label, at: (t) => pointOnCurve(curve, t) });
  }
  return placeLabels(items, nodes);
}
